import { CATEGORIES, type Category, type Expense, type Member, type Payer, type ReceiptItem, type RepeatEvery, type Share, type Trip } from './types';

// Firestore <-> app mapping. Reading is lenient (old docs, Swift docs); writing
// always emits every key the Swift app requires and omits empty optionals.

type Raw = Record<string, any>;

const toDate = (v: any): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000 + Math.round((v.nanoseconds ?? 0) / 1e6));
  if (typeof v === 'number') return new Date(v > 1e12 ? v : (v + 978307200) * 1000); // Swift reference date fallback
  if (typeof v === 'string') {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
};

const num = (v: any) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0);
const str = (v: any) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function memberFrom(raw: Raw | undefined | null): Member {
  const r = raw ?? {};
  return {
    id: str(r.id),
    name: str(r.name),
    email: str(r.email),
    profileImage: r.profileImage ?? null,
    isClaimed: r.isClaimed !== false,
    claimedByUserId: r.claimedByUserId ?? null,
  };
}

function itemFrom(r: Raw): ReceiptItem {
  return {
    id: str(r.id),
    name: str(r.name),
    price: num(r.price),
    qty: num(r.qty) || 1,
    assignees: Array.isArray(r.assignees) ? r.assignees.map(str) : [],
  };
}

const REPEATS: RepeatEvery[] = ['week', '2weeks', 'month'];

// Several payers, in a form older app versions still get right. They only know one payer (`paidBy`,
// credited with the whole amount) and shares. So on the wire each other payer's share is reduced by
// what they paid, and the main payer's share is raised by what the others paid. Everyone's balance
// comes out the same, and `payers` lets this version recover the real shares.
const credit = (e: { amount: number; paidBy: Member }, payers: Payer[], id: string) =>
  payers.filter((p) => p.user.id === id).reduce((a, p) => a + p.amount, 0) - (e.paidBy.id === id ? e.amount : 0);

function sharesToWire(e: Expense, payers: Payer[]): Share[] {
  const people = new Map([...payers.map((p) => p.user), ...e.shares.map((s) => s.user)].map((u) => [u.id, u]));
  return [...people.values()].map((user) => {
    const own = e.shares.filter((s) => s.user.id === user.id);
    return { user, amount: own.reduce((a, s) => a + s.amount, 0) - credit(e, payers, user.id), percentage: own.reduce((a, s) => a + s.percentage, 0) };
  });
}

const sharesFromWire = (e: Expense, payers: Payer[]): Share[] =>
  e.shares.map((s) => ({ ...s, amount: round(s.amount + credit(e, payers, s.user.id)) })).filter((s) => s.amount > 0);

export function expenseFrom(r: Raw): Expense {
  const e = baseExpenseFrom(r);
  const payers: Payer[] = Array.isArray(r.payers) ? r.payers.map((p: Raw) => ({ user: memberFrom(p.user), amount: num(p.amount) })) : [];
  const sum = payers.reduce((a, p) => a + p.amount, 0);
  if (payers.length < 2 || Math.abs(sum - e.amount) > 0.001) return e;
  return { ...e, payers, shares: sharesFromWire(e, payers) };
}

function baseExpenseFrom(r: Raw): Expense {
  const cat = CATEGORIES.includes(r.category) ? (r.category as Category) : 'Other';
  return {
    id: str(r.id),
    title: str(r.title),
    description: str(r.description),
    amount: num(r.amount),
    date: toDate(r.date) ?? new Date(),
    category: cat,
    paidBy: memberFrom(r.paidBy),
    shares: Array.isArray(r.shares)
      ? r.shares.map((s: Raw) => ({ user: memberFrom(s.user), amount: num(s.amount), percentage: num(s.percentage) }))
      : [],
    currencyCode: r.currencyCode ?? null,
    addedBy: r.addedBy ? memberFrom(r.addedBy) : null,
    convertedAmount: r.convertedAmount ?? null,
    convertedCurrencyCode: r.convertedCurrencyCode ?? null,
    splitMode: r.splitMode ?? null,
    splitInputs: r.splitInputs ?? null,
    items: Array.isArray(r.items) ? r.items.map(itemFrom) : null,
    tax: r.tax ?? null,
    tip: r.tip ?? null,
    note: r.note ?? null,
    createdAt: toDate(r.createdAt),
    payers: null,
    repeat: REPEATS.includes(r.repeat) ? r.repeat : null,
    repeatNext: toDate(r.repeatNext),
  };
}

export function tripFrom(id: string, r: Raw): Trip {
  return {
    id: str(r.id) || id,
    name: str(r.name),
    description: str(r.description),
    startDate: toDate(r.startDate),
    endDate: toDate(r.endDate),
    participants: Array.isArray(r.participants) ? r.participants.map(memberFrom) : [],
    expenses: Array.isArray(r.expenses) ? r.expenses.map(expenseFrom) : [],
    inviteCode: str(r.inviteCode),
    baseCurrencyCode: str(r.baseCurrencyCode) || 'USD',
    participantIds: Array.isArray(r.participantIds) ? r.participantIds : undefined,
    emoji: r.emoji ?? null,
    color: r.color ?? null,
    createdAt: toDate(r.createdAt),
    createdBy: r.createdBy ?? null,
  };
}

// ---------- writing ----------

const clean = (o: Raw) => {
  const out: Raw = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null) out[k] = v;
  return out;
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export function memberTo(m: Member): Raw {
  return clean({
    id: m.id,
    name: m.name,
    email: m.email ?? '',
    profileImage: m.profileImage || undefined,
    isClaimed: m.isClaimed !== false,
    claimedByUserId: m.claimedByUserId || undefined,
  });
}

function shareTo(s: Share): Raw {
  return { user: memberTo(s.user), amount: round(s.amount), percentage: round(s.percentage) };
}

export function expenseTo(e: Expense): Raw {
  const payers = e.payers && e.payers.length > 1 ? e.payers : null;
  return clean({
    id: e.id,
    title: e.title,
    description: e.description ?? '',
    amount: round(e.amount),
    date: e.date,
    category: CATEGORIES.includes(e.category) ? e.category : 'Other',
    paidBy: memberTo(e.paidBy),
    shares: (payers ? sharesToWire(e, payers) : e.shares).map(shareTo),
    payers: payers?.map((p) => ({ user: memberTo(p.user), amount: round(p.amount) })),
    repeat: e.repeat || undefined,
    repeatNext: (e.repeat && e.repeatNext) || undefined,
    currencyCode: e.currencyCode || undefined,
    addedBy: e.addedBy ? memberTo(e.addedBy) : undefined,
    convertedAmount: e.convertedAmount ?? undefined,
    convertedCurrencyCode: e.convertedCurrencyCode || undefined,
    splitMode: e.splitMode || undefined,
    splitInputs: e.splitInputs && Object.keys(e.splitInputs).length ? e.splitInputs : undefined,
    items: e.items?.length
      ? e.items.map((i) => ({ id: i.id, name: i.name, price: round(i.price), qty: i.qty, assignees: i.assignees }))
      : undefined,
    tax: e.tax || undefined,
    tip: e.tip || undefined,
    note: e.note || undefined,
    createdAt: e.createdAt || undefined,
  });
}

export function participantIdsOf(members: Member[]): string[] {
  const ids = new Set<string>();
  for (const m of members) {
    ids.add(m.id);
    if (m.claimedByUserId) ids.add(m.claimedByUserId);
  }
  return [...ids];
}

export function tripTo(t: Trip): Raw {
  return clean({
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    startDate: t.startDate || undefined,
    endDate: t.endDate || undefined,
    participants: t.participants.map(memberTo),
    expenses: t.expenses.map(expenseTo),
    inviteCode: t.inviteCode,
    baseCurrencyCode: t.baseCurrencyCode || 'USD',
    participantIds: participantIdsOf(t.participants),
    emoji: t.emoji || undefined,
    color: t.color || undefined,
    createdAt: t.createdAt || undefined,
    createdBy: t.createdBy || undefined,
  });
}

// ---------- ids ----------

export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
    .replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    })
    .toUpperCase();

/** 8-char invite code, same shape as the Swift app (UUID prefix). */
export const newInviteCode = () => uuid().slice(0, 8);

/** Placeholder member id, same format as the Swift app: unclaimed_{uid}_{rand8}_{name}. */
export function unclaimedId(uid: string, name: string) {
  const rand = uuid().slice(0, 8);
  const safe = name
    .toLowerCase()
    .replace(/ /g, '_')
    .replace(/[^a-z0-9_]/g, '');
  return `unclaimed_${uid}_${rand}_${safe}`;
}
