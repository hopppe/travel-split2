// Run: npx tsx src/lib/features.test.ts — several payers, repeats, former members, amounts, categories.
import assert from 'node:assert/strict';

import { balances, reviveFormerMembers, simplifyDebts, stats } from './balances';
import { isSettled } from './currency';
import { parseAmount } from './format';
import { expenseFrom, expenseTo } from './model';
import { addDueRepeats, hasDueRepeats, nextRepeat, occurrence } from './repeat';
import { computeSplit, guessCategory } from './split';
import type { Expense, Member, Trip } from './types';

const m = (id: string): Member => ({ id, name: id, email: '', isClaimed: true, claimedByUserId: null });
const [a, b, c] = ['a', 'b', 'c'].map(m);
const ex = (p: Partial<Expense>): Expense => ({ id: 'e', title: 'x', description: '', amount: 90, date: new Date(2026, 0, 31, 12), category: 'Other', paidBy: a, shares: [a, b, c].map((user) => ({ user, amount: 30, percentage: 33.33 })), ...p });
const trip = (expenses: Expense[], participants = [a, b, c], base = 'USD'): Trip => ({ id: 't', name: 'T', description: '', participants, expenses, inviteCode: 'ABCDEFGH', baseCurrencyCode: base });
const close = (x: Record<string, number>, y: Record<string, number>) => {
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) assert.ok(Math.abs((x[k] ?? 0) - (y[k] ?? 0)) < 1e-4, `${k}: ${x[k]} vs ${y[k]}`);
};

// ---- several payers ----
{
  const e = ex({ payers: [{ user: a, amount: 60 }, { user: b, amount: 30 }] });
  const want = { a: 30, b: 0, c: -30 };
  close(balances(trip([e])), want);
  const wire = JSON.parse(JSON.stringify(expenseTo(e)));
  assert.equal(wire.amount, 90);
  assert.ok(Math.abs(wire.shares.reduce((x: number, s: any) => x + s.amount, 0) - 90) < 1e-6, 'wire shares still add up');
  // this version reads it back unchanged
  const back = expenseFrom(wire);
  close(balances(trip([back])), want);
  assert.deepEqual(back.shares.map((s) => s.amount), [30, 30, 30]);
  assert.deepEqual(expenseTo(back), expenseTo(e), 'round trip is stable');
  // an older version ignores `payers` and must get the same balances
  const { payers: _p, ...old } = wire;
  close(balances(trip([expenseFrom(old)])), want);
  assert.equal(stats(trip([back])).byMember.find((x) => x.member.id === 'b')!.paid, 30);
  // a payer who is not part of the split, uneven amounts, payer with a tiny share
  const f = ex({ amount: 100.01, payers: [{ user: b, amount: 70.01 }, { user: c, amount: 30 }], paidBy: b, shares: [{ user: a, amount: 99.01, percentage: 99 }, { user: b, amount: 1, percentage: 1 }] });
  const fw = JSON.parse(JSON.stringify(expenseTo(f)));
  close(balances(trip([expenseFrom(fw)])), { a: -99.01, b: 69.01, c: 30 });
  delete fw.payers;
  close(balances(trip([expenseFrom(fw)])), { a: -99.01, b: 69.01, c: 30 });
}

// ---- repeats ----
{
  const jan31 = new Date(2026, 0, 31, 12);
  assert.equal(occurrence(jan31, 'month', 1).toISOString().slice(0, 10), '2026-02-28');
  assert.equal(occurrence(jan31, 'month', 2).toISOString().slice(0, 10), '2026-03-31');
  assert.equal(nextRepeat(jan31, 'month', new Date(2026, 5, 10)).toISOString().slice(0, 10), '2026-06-30', 'past months are not filled in');
  assert.equal(nextRepeat(jan31, '2weeks', jan31).toISOString().slice(0, 10), '2026-02-14');
  const e = ex({ repeat: 'month', repeatNext: occurrence(jan31, 'month', 1) });
  const now = new Date(Date.UTC(2026, 3, 5));
  const t = trip([e]);
  assert.ok(hasDueRepeats(t, now));
  addDueRepeats(t, now);
  assert.deepEqual(t.expenses.map((x) => x.id), ['e', 'e-2026-02-28', 'e-2026-03-31']);
  assert.equal(t.expenses[0].repeatNext!.toISOString().slice(0, 10), '2026-04-30');
  assert.equal(t.expenses[1].repeat, null);
  assert.ok(!hasDueRepeats(t, now));
  // a second phone doing the same from its own copy adds nothing new
  t.expenses[0].repeatNext = occurrence(jan31, 'month', 1);
  assert.equal(addDueRepeats(t, now).expenses.length, 3);
  // someone left: stop instead of charging them
  const gone = trip([ex({ repeat: 'week', repeatNext: new Date(0) })], [a, b]);
  addDueRepeats(gone, now);
  assert.equal(gone.expenses.length, 1);
  assert.equal(gone.expenses[0].repeat, null);
}

// ---- former members ----
{
  const t = trip([ex({})], [a, b]); // c left while settled; the payment was deleted since
  reviveFormerMembers(t);
  assert.equal(t.participants.find((p) => p.id === 'c')?.isClaimed, false);
  assert.ok(Math.abs(Object.values(balances(t)).reduce((x, y) => x + y, 0)) < 1e-9);
  const settled = trip([ex({}), ex({ id: 'p', description: 'Payment', amount: 30, paidBy: c, shares: [{ user: a, amount: 30, percentage: 100 }] })], [a, b]);
  assert.equal(reviveFormerMembers(settled).participants.length, 2, 'settled people stay gone');
}

// ---- currencies without cents ----
{
  assert.ok(isSettled(0.4, 'JPY') && !isSettled(2, 'JPY') && !isSettled(0.02, 'USD') && !isSettled(0.005, 'KWD'));
  assert.equal(simplifyDebts(trip([ex({ amount: 0.8, shares: [{ user: b, amount: 0.8, percentage: 100 }] })], [a, b], 'JPY')).length, 0);
  assert.equal(computeSplit('exact', 1, ['a', 'b'], { a: 0.5, b: 0.499 }, 3).valid, false);
  assert.equal(computeSplit('exact', 1, ['a', 'b'], { a: 0.5, b: 0.5 }, 3).valid, true);
}

// ---- typed amounts ----
for (const [s, v, d] of [['12.50', 12.5], ['12,5', 12.5], ['1,250', 1250], ['1,250', 1.25, 3], ['0,500', 0.5], ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1.234.567', 1234567], ['1,234,567', 1234567], ['٣٥٫٥', 35.5], ['١٬٢٥٠', 1250], ['', 0]] as [string, number, number?][])
  assert.equal(parseAmount(s, d), v, s);

// ---- category guesses ----
for (const [s, cat] of [['Carrefour', 'Food'], ['Uber to airport', 'Transportation'], ['Haircare', null], ['Business lunch', 'Food'], ['Barber', null], ['Steak dinner', 'Food'], ['Car rental', 'Transportation'], ['Rent', 'Accommodation'], ['Concert tickets', 'Activities'], ['Groceries', 'Food'], ['عشاء في المطعم', 'Food'], ['Parents gift', 'Shopping']] as const)
  assert.equal(guessCategory(s), cat, s);

console.log('feature tests ok');
