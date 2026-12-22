// Pure group-document logic: validation, who may write what, and merging.
// A group doc has the Trip shape the apps use (see mobile/src/lib/types.ts).
import { ApiError } from './http.js';

export type Doc = Record<string, any>;
type Member = { id: string; name?: string; isClaimed?: boolean; claimedByUserId?: string | null; email?: string };

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Check the shape the apps rely on and recompute participantIds (never trusted from the client). */
export function normalize(doc: unknown, id: string): Doc {
  if (!isObj(doc)) throw new ApiError(400, 'invalid_group');
  const d: Doc = { ...doc, id };
  if (typeof d.name !== 'string' || d.name.length > 200) throw new ApiError(400, 'invalid_group', { field: 'name' });
  if (typeof d.inviteCode !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(d.inviteCode)) throw new ApiError(400, 'invalid_group', { field: 'inviteCode' });
  if (!Array.isArray(d.participants) || d.participants.length === 0 || d.participants.length > 200) throw new ApiError(400, 'invalid_group', { field: 'participants' });
  if (!Array.isArray(d.expenses) || d.expenses.length > 5000) throw new ApiError(400, 'invalid_group', { field: 'expenses' });
  const seen = new Set<string>();
  for (const p of d.participants) {
    if (!isObj(p) || typeof p.id !== 'string' || !p.id || seen.has(p.id)) throw new ApiError(400, 'invalid_group', { field: 'participants' });
    seen.add(p.id);
  }
  const ids = new Set<string>();
  for (const e of d.expenses) {
    if (!isObj(e) || typeof e.id !== 'string' || !e.id || ids.has(e.id) || typeof e.amount !== 'number' || !isFinite(e.amount)) {
      throw new ApiError(400, 'invalid_group', { field: 'expenses' });
    }
    ids.add(e.id);
  }
  d.participantIds = participantIds(d.participants);
  return d;
}

export function participantIds(members: Member[]): string[] {
  const ids = new Set<string>();
  for (const m of members ?? []) {
    if (m?.id) ids.add(m.id);
    if (m?.claimedByUserId) ids.add(m.claimedByUserId);
  }
  return [...ids];
}

export const isMember = (doc: Doc, userId: string) => participantIds(doc.participants).includes(userId);

/**
 * A non-member may change a group only to join it: add themselves, or claim one
 * placeholder. Nothing else may differ. (Stricter than the 1.x Firestore rules.)
 */
export function isJoinOnly(before: Doc, after: Doc, userId: string): boolean {
  if (after.inviteCode !== before.inviteCode) return false;
  // Compare what matters rather than whole docs: apps re-serialize dates and drop
  // keys they don't know, so byte-equal docs can't be expected.
  const gist = (d: Doc) => ({
    name: d.name,
    currency: d.baseCurrencyCode,
    expenses: (d.expenses ?? [])
      .map((e: Doc) => `${e.id}|${e.amount}|${e.currencyCode ?? ''}|${e.paidBy?.id ?? ''}|${(e.shares ?? []).map((s: Doc) => `${s.user?.id}:${s.amount}`).join(',')}`)
      .sort(),
  });
  if (!deepEqual(gist(before), gist(after))) return false;
  const prev: Member[] = before.participants;
  const next: Member[] = after.participants;
  const prevById = new Map(prev.map((p) => [p.id, p]));
  let changes = 0;
  for (const p of next) {
    const old = prevById.get(p.id);
    if (!old) {
      if (p.id !== userId || p.isClaimed === false) return false;
      changes++;
    } else {
      const same = old.name === p.name && (old.isClaimed !== false) === (p.isClaimed !== false) && (old.claimedByUserId ?? null) === (p.claimedByUserId ?? null);
      if (same) continue;
      const claim = old.isClaimed === false && p.isClaimed !== false && p.claimedByUserId === userId;
      if (!claim) return false;
      changes++;
    }
  }
  return changes === 1 && next.length >= prev.length && prev.every((p) => next.some((n) => n.id === p.id));
}

export function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == b; // null and undefined are the same "absent" value in JSON docs
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (typeof a === 'object') {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined && a[k] !== null);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined && b[k] !== null);
    return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}

/**
 * Bring a 1.x Firestore copy into the Neon copy without losing anything:
 * expenses and members only the Firestore copy has are added, and placeholders
 * claimed there are claimed here. Edits made only in Neon win.
 */
export function mergeLegacy(current: Doc, legacy: Doc): { doc: Doc; changed: boolean } {
  const doc = structuredClone(current);
  let changed = false;
  const members = new Map<string, Member>(doc.participants.map((p: Member) => [p.id, p]));
  for (const p of legacy.participants ?? []) {
    if (!p?.id) continue;
    const m = members.get(p.id);
    if (!m) {
      doc.participants.push(p);
      changed = true;
    } else if (m.isClaimed === false && p.isClaimed !== false && p.claimedByUserId) {
      m.isClaimed = true;
      m.claimedByUserId = p.claimedByUserId;
      if (p.name) m.name = p.name;
      changed = true;
    }
  }
  const have = new Set(doc.expenses.map((e: Doc) => e.id));
  for (const e of legacy.expenses ?? []) {
    if (e?.id && !have.has(e.id)) {
      doc.expenses.push(e);
      changed = true;
    }
  }
  doc.participantIds = participantIds(doc.participants);
  return { doc, changed };
}

const near = (a: unknown, b: unknown) => Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 1e-5;

/**
 * App versions before 2.2 drop expense fields they don't know when they save a group. Put those back:
 * the repeat schedule always, and the payers only while the expense's money is untouched (they no
 * longer fit once someone changed the amount, the payer or the split).
 */
export function keepNewFields(before: Doc, after: Doc): Doc {
  const prev = new Map<string, Doc>((before.expenses ?? []).map((e: Doc) => [e.id, e]));
  for (const e of after.expenses ?? []) {
    const old = prev.get(e.id);
    if (!old) continue;
    if (old.repeat && !e.repeat) {
      e.repeat = old.repeat;
      e.repeatNext = old.repeatNext;
    }
    if (old.payers && !e.payers) {
      const shares = new Map<string, number>((old.shares ?? []).map((s: Doc) => [s.user?.id, s.amount]));
      const same =
        near(old.amount, e.amount) &&
        old.paidBy?.id === e.paidBy?.id &&
        (old.shares ?? []).length === (e.shares ?? []).length &&
        (e.shares ?? []).every((s: Doc) => shares.has(s.user?.id) && near(shares.get(s.user?.id), s.amount));
      if (same) e.payers = old.payers;
    }
  }
  return after;
}

/** Replace a user id everywhere in a group (guest account -> signed-in account). */
export function moveIdentity(doc: Doc, from: string, to: string): Doc {
  const t = structuredClone(doc);
  const already = t.participants.some((p: Member) => p.id === to || p.claimedByUserId === to);
  for (const p of t.participants) if (p.claimedByUserId === from && !already) p.claimedByUserId = to;
  if (!already) {
    const swap = (m: Member | null | undefined) => {
      if (m && m.id === from) m.id = to;
    };
    t.participants.forEach(swap);
    for (const e of t.expenses) {
      swap(e.paidBy);
      swap(e.addedBy);
      (e.shares ?? []).forEach((s: Doc) => swap(s.user));
      (e.payers ?? []).forEach((p: Doc) => swap(p.user));
      (e.items ?? []).forEach((i: Doc) => (i.assignees = (i.assignees ?? []).map((a: string) => (a === from ? to : a))));
      if (isObj(e.splitInputs) && from in e.splitInputs) {
        e.splitInputs[to] = e.splitInputs[from];
        delete e.splitInputs[from];
      }
    }
  } else {
    // The account is already in this group: the guest's own spot stays as a placeholder so balances still add up.
    for (const p of t.participants) {
      if (p.id === from || p.claimedByUserId === from) {
        p.isClaimed = false;
        p.claimedByUserId = null;
      }
    }
  }
  t.participantIds = participantIds(t.participants);
  return t;
}

/** Account deletion: the user becomes a placeholder so balances stay intact. Null when nobody real is left. */
export function releaseUser(doc: Doc, userId: string): Doc | null {
  const t = structuredClone(doc);
  for (const p of t.participants) {
    if (p.id === userId || p.claimedByUserId === userId) {
      p.isClaimed = false;
      p.claimedByUserId = null;
      p.email = '';
    }
  }
  t.participantIds = participantIds(t.participants);
  return t.participants.some((p: Member) => p.isClaimed !== false) ? t : null;
}

/** The user ids behind a doc's members who should hear about it (claimed members only). */
export function userIdOf(m: Member | null | undefined): string | null {
  if (!m) return null;
  if (m.claimedByUserId) return m.claimedByUserId;
  if (typeof m.id === 'string' && !m.id.startsWith('unclaimed_') && m.isClaimed !== false) return m.id;
  return null;
}
