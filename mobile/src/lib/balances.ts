import { convert, isSettled } from './currency';
import { isPayment, payersOf, type Category, type Expense, type Member, type Trip } from './types';

export const EPS = 0.005;

/** Factor that turns an amount in the expense's currency into the trip's base currency.
 *  Uses the rate locked when the expense was created, when there is one. */
export function baseFactor(e: Expense, base: string): number {
  const cur = e.currencyCode || base;
  if (cur === base) return 1;
  if (e.convertedAmount && e.convertedCurrencyCode === base && e.amount) return e.convertedAmount / e.amount;
  return convert(1, cur, base);
}

/** The participant entry that represents this signed-in user (direct or claimed). */
export function meIn(trip: Trip | undefined | null, uid: string | null | undefined): Member | undefined {
  if (!trip || !uid) return undefined;
  return trip.participants.find((p) => p.id === uid) ?? trip.participants.find((p) => p.claimedByUserId === uid);
}

export const isMe = (m: Member | undefined | null, uid: string | null | undefined) =>
  !!m && !!uid && (m.id === uid || m.claimedByUserId === uid);

/** Net balance per participant id in base currency (positive = is owed). */
export function balances(trip: Trip): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of trip.participants) out[p.id] = 0;
  for (const e of trip.expenses) {
    const f = baseFactor(e, trip.baseCurrencyCode);
    for (const p of payersOf(e)) if (p.user.id in out) out[p.user.id] += p.amount * f;
    for (const s of e.shares) if (s.user.id in out) out[s.user.id] -= s.amount * f;
  }
  return out;
}

/** People who appear in an expense but are no longer in the group. */
export function formerMembers(trip: Trip, expenses: Expense[] = trip.expenses): Member[] {
  const known = new Set(trip.participants.map((p) => p.id));
  const out: Member[] = [];
  for (const e of expenses)
    for (const u of [...payersOf(e).map((p) => p.user), ...e.shares.map((s) => s.user)])
      if (u.id && !known.has(u.id)) {
        known.add(u.id);
        out.push(u);
      }
  return out;
}

/**
 * Changing or deleting an old expense can give someone who already left a balance again. Put them
 * back as a not-joined name, otherwise the rest of the group would no longer add up to zero.
 */
export function reviveFormerMembers(trip: Trip): Trip {
  const former = formerMembers(trip);
  if (!former.length) return trip;
  const bal = balances({ ...trip, participants: [...trip.participants, ...former] });
  for (const m of former) if (!isSettled(bal[m.id], trip.baseCurrencyCode)) trip.participants.push({ ...m, isClaimed: false, claimedByUserId: null });
  return trip;
}

export interface Debt {
  from: Member;
  to: Member;
  amount: number;
}

/** Greedy simplification: largest debtor pays largest creditor. Same algorithm as the Swift app. */
export function simplifyDebts(trip: Trip, bal = balances(trip)): Debt[] {
  const byId = new Map(trip.participants.map((p) => [p.id, p]));
  const b = { ...bal };
  const debts: Debt[] = [];
  const cur = trip.baseCurrencyCode;
  for (let guard = 0; guard < 500; guard++) {
    let cr: string | null = null;
    let dr: string | null = null;
    for (const [id, v] of Object.entries(b)) {
      if (cr === null || v > b[cr]) cr = id;
      if (dr === null || v < b[dr]) dr = id;
    }
    if (!cr || !dr || b[cr] <= 0 || b[dr] >= 0 || isSettled(b[cr], cur) || isSettled(b[dr], cur)) break;
    const amt = Math.min(-b[dr], b[cr]);
    debts.push({ from: byId.get(dr)!, to: byId.get(cr)!, amount: amt });
    b[cr] -= amt;
    b[dr] += amt;
  }
  return debts;
}

/** What this expense means for one member, in base currency: positive = lent, negative = borrowed. */
export function expenseImpact(e: Expense, memberId: string | undefined, base: string): number {
  if (!memberId) return 0;
  const f = baseFactor(e, base);
  let v = 0;
  for (const p of payersOf(e)) if (p.user.id === memberId) v += p.amount * f;
  for (const s of e.shares) if (s.user.id === memberId) v -= s.amount * f;
  return v;
}

export function shareOf(e: Expense, memberId: string | undefined): number {
  if (!memberId) return 0;
  return e.shares.filter((s) => s.user.id === memberId).reduce((a, s) => a + s.amount, 0);
}

export interface Stats {
  total: number;
  myTotal: number;
  byCategory: { category: Category; amount: number }[];
  byMember: { member: Member; paid: number; share: number }[];
  count: number;
}

export function stats(trip: Trip, myId?: string): Stats {
  const base = trip.baseCurrencyCode;
  let total = 0;
  let myTotal = 0;
  let count = 0;
  const cats: Record<string, number> = {};
  const paid: Record<string, number> = {};
  const share: Record<string, number> = {};
  for (const e of trip.expenses) {
    if (isPayment(e)) continue;
    count++;
    const f = baseFactor(e, base);
    total += e.amount * f;
    cats[e.category] = (cats[e.category] ?? 0) + e.amount * f;
    for (const p of payersOf(e)) paid[p.user.id] = (paid[p.user.id] ?? 0) + p.amount * f;
    for (const s of e.shares) {
      share[s.user.id] = (share[s.user.id] ?? 0) + s.amount * f;
      if (s.user.id === myId) myTotal += s.amount * f;
    }
  }
  return {
    total,
    myTotal,
    count,
    byCategory: Object.entries(cats)
      .map(([category, amount]) => ({ category: category as Category, amount }))
      .sort((a, b) => b.amount - a.amount),
    byMember: trip.participants
      .map((member) => ({ member, paid: paid[member.id] ?? 0, share: share[member.id] ?? 0 }))
      .sort((a, b) => b.share - a.share),
  };
}

// ---------- splitting ----------

/** Split `total` into parts proportional to `weights`, rounded to `decimals`, summing exactly to total. */
export function allocate(total: number, weights: number[], decimals = 2): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || !weights.length) return weights.map(() => 0);
  const unit = Math.pow(10, decimals);
  const cents = Math.round(total * unit);
  const raw = weights.map((w) => (cents * w) / sum);
  const floor = raw.map(Math.floor);
  let rest = cents - floor.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) floor[order[k][1]]++;
  return floor.map((c) => c / unit);
}
