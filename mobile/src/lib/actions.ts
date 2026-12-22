import { balances, meIn, reviveFormerMembers } from './balances';
import { convert, currencyDecimals, isSettled } from './currency';
import { AppError, createTrip as createTripDoc, findTripByCode, mutateTrip } from './data';
import { newInviteCode, unclaimedId, uuid } from './model';
import { registerPush } from './session';
import { useApp } from './store';
import { addDueRepeats, nextRepeat } from './repeat';
import { payersOf, type Expense, type Member, type Trip } from './types';

const state = () => useApp.getState();

function meMember(): Member {
  const { uid, profile } = state();
  if (!uid) throw new AppError('offline'); // no account yet: first launch without a connection
  return { id: uid, name: profile?.name || 'Me', email: profile?.email ?? '', isClaimed: true, claimedByUserId: null };
}

const cached = (id: string) => state().trips[id];

export async function createGroup(input: { name: string; emoji: string; currency: string; others: string[] }) {
  const me = meMember();
  const uid = me.id;
  const others: Member[] = input.others
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => ({ id: unclaimedId(uid, name), name, email: '', isClaimed: false, claimedByUserId: null }));
  const trip: Trip = {
    id: uuid(),
    name: input.name.trim(),
    description: '',
    participants: [me, ...others],
    expenses: [],
    inviteCode: newInviteCode(),
    baseCurrencyCode: input.currency,
    emoji: input.emoji,
    createdAt: new Date(),
    createdBy: uid,
  };
  // optimistic so the new group shows instantly
  useApp.setState((s) => ({ trips: { ...s.trips, [trip.id]: trip } }));
  await createTripDoc(trip);
  registerPush().catch((e) => console.warn('[push] register failed', e));
  return trip.id;
}

export async function updateGroup(id: string, patch: Partial<Pick<Trip, 'name' | 'emoji' | 'baseCurrencyCode' | 'description'>>) {
  await mutateTrip(id, cached(id), (t) => {
    if (patch.baseCurrencyCode && patch.baseCurrencyCode !== t.baseCurrencyCode) {
      // Re-lock converted amounts to the new base so balances stay consistent.
      for (const e of t.expenses) {
        const cur = e.currencyCode || t.baseCurrencyCode;
        if (!e.currencyCode) e.currencyCode = t.baseCurrencyCode;
        if (cur === patch.baseCurrencyCode) {
          e.convertedAmount = null;
          e.convertedCurrencyCode = null;
        } else {
          e.convertedAmount = convert(e.amount, cur, patch.baseCurrencyCode);
          e.convertedCurrencyCode = patch.baseCurrencyCode;
        }
      }
    }
    return { ...t, ...patch };
  });
}

export async function deleteGroup(id: string) {
  await mutateTrip(id, cached(id), () => null);
}

// ---------- members ----------

export async function addPlaceholder(id: string, name: string) {
  const uid = state().uid;
  if (!uid || !name.trim()) return;
  await mutateTrip(id, cached(id), (t) => {
    t.participants.push({ id: unclaimedId(uid, name.trim()), name: name.trim(), email: '', isClaimed: false, claimedByUserId: null });
    return t;
  });
}

export async function renameMember(id: string, memberId: string, name: string) {
  await mutateTrip(id, cached(id), (t) => {
    const m = t.participants.find((p) => p.id === memberId);
    if (m) m.name = name.trim();
    return t;
  });
}

export function memberBalance(t: Trip, memberId: string) {
  return balances(t)[memberId] ?? 0;
}

export async function removeMember(id: string, memberId: string) {
  await mutateTrip(id, cached(id), (t) => {
    if (!isSettled(memberBalance(t, memberId), t.baseCurrencyCode)) throw new AppError('has_balance');
    t.participants = t.participants.filter((p) => p.id !== memberId);
    return t;
  });
}

export async function leaveGroup(id: string) {
  const uid = state().uid;
  await mutateTrip(id, cached(id), (t) => {
    const me = meIn(t, uid);
    if (!me) return t;
    if (!isSettled(memberBalance(t, me.id), t.baseCurrencyCode)) throw new AppError('has_balance');
    const others = t.participants.filter((p) => p.id !== me.id);
    if (!others.some((p) => p.isClaimed)) return null; // nobody real left
    t.participants = others;
    return t;
  });
  useApp.setState((s) => {
    const trips = { ...s.trips };
    delete trips[id];
    return { trips };
  });
}

// ---------- joining ----------

export interface JoinPreview {
  trip: Trip;
  alreadyMember: boolean;
  claimable: Member[];
}

export async function previewJoin(code: string): Promise<JoinPreview> {
  const trip = await findTripByCode(code);
  if (!trip) throw new AppError('invalid_code');
  const uid = state().uid;
  const email = (state().profile?.email ?? '').toLowerCase();
  const alreadyMember = !!meIn(trip, uid)?.isClaimed;
  const claimable = trip.participants.filter((p) => !p.isClaimed && (!p.email || p.email.toLowerCase() === email));
  return { trip, alreadyMember, claimable };
}

/** Join as a new member, or as an existing placeholder (claim) when `claimId` is given. */
export async function joinGroup(trip: Trip, claimId?: string) {
  const me = meMember();
  await mutateTrip(trip.id, trip, (t) => {
    const mine = meIn(t, me.id);
    if (mine) {
      mine.isClaimed = true; // left earlier and was put back as a name
      return t;
    }
    if (claimId) {
      const p = t.participants.find((x) => x.id === claimId);
      if (!p || p.isClaimed) throw new AppError('already_claimed');
      p.isClaimed = true;
      p.claimedByUserId = me.id;
      p.name = me.name || p.name;
    } else {
      t.participants.push(me);
    }
    return t;
  });
  registerPush().catch((e) => console.warn('[push] register failed', e));
}

// ---------- expenses ----------

export async function saveExpense(tripId: string, e: Expense) {
  const me = meIn(cached(tripId), state().uid);
  await mutateTrip(tripId, cached(tripId), (t) => {
    const base = t.baseCurrencyCode;
    const cur = e.currencyCode || base;
    // A rate the caller chose (the editor's exchange-rate field) wins; otherwise lock today's rate.
    const chosen = cur !== base && e.convertedCurrencyCode === base && e.convertedAmount ? e.convertedAmount : null;
    const next: Expense = {
      ...e,
      currencyCode: cur,
      convertedAmount: cur === base ? null : (chosen ?? convert(e.amount, cur, base)),
      convertedCurrencyCode: cur === base ? null : base,
    };
    const i = t.expenses.findIndex((x) => x.id === e.id);
    const old = i >= 0 ? t.expenses[i] : null;
    // Keep the schedule unless the date or the interval changed.
    const sameSchedule = !!old?.repeatNext && old.repeat === e.repeat && old.date.getTime() === e.date.getTime();
    next.repeatNext = e.repeat ? (sameSchedule ? old!.repeatNext : nextRepeat(e.date, e.repeat, new Date())) : null;
    if (i >= 0) {
      const prev = t.expenses[i];
      // keep the original locked rate unless amount or currency changed
      if (!chosen && prev.currencyCode === cur && prev.amount === e.amount && prev.convertedCurrencyCode === base && prev.convertedAmount) {
        next.convertedAmount = prev.convertedAmount;
      }
      next.addedBy = prev.addedBy ?? me ?? null;
      next.createdAt = prev.createdAt ?? null;
      t.expenses[i] = next;
    } else {
      next.addedBy = me ?? null;
      next.createdAt = new Date();
      t.expenses.push(next);
    }
    return reviveFormerMembers(t);
  });
}

export async function deleteExpense(tripId: string, expenseId: string) {
  await mutateTrip(tripId, cached(tripId), (t) => {
    t.expenses = t.expenses.filter((e) => e.id !== expenseId);
    return reviveFormerMembers(t);
  });
}

/** Add the copies of repeating expenses that are due. Safe to run on several phones at once. */
export const runRepeats = (tripId: string) => mutateTrip(tripId, cached(tripId), (t) => addDueRepeats(t));

export async function recordPayment(tripId: string, from: Member, to: Member, amount: number, currency: string, title: string) {
  const e: Expense = {
    id: uuid(),
    title,
    description: 'Payment',
    amount,
    date: new Date(),
    category: 'Other',
    paidBy: from,
    shares: [{ user: to, amount, percentage: 100 }],
    currencyCode: currency,
  };
  await saveExpense(tripId, e);
}

/** CSV export of a group's expenses. */
export function tripCsv(t: Trip): string {
  const esc = (v: string | number) => {
    // A leading = + - @ would run as a formula in a spreadsheet.
    const s = typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const people = t.participants;
  const nameOf = (m: Member) => people.find((p) => p.id === m.id)?.name ?? m.name;
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fixed = (n: number, e: Expense) => n.toFixed(currencyDecimals(e.currencyCode || t.baseCurrencyCode));
  const header = ['Date', 'Title', 'Category', 'Amount', 'Currency', 'Paid by', ...people.map((p) => p.name)];
  const rows = [...t.expenses]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map((e) => [
      day(e.date),
      e.description === 'Payment' ? `Payment: ${e.title}` : e.title,
      e.category,
      fixed(e.amount, e),
      e.currencyCode || t.baseCurrencyCode,
      payersOf(e).map((p) => (e.payers ? `${nameOf(p.user)} ${fixed(p.amount, e)}` : nameOf(p.user))).join('; '),
      ...people.map((p) =>
        fixed(
          e.shares.filter((s) => s.user.id === p.id).reduce((a, s) => a + s.amount, 0),
          e,
        ),
      ),
    ]);
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
}
