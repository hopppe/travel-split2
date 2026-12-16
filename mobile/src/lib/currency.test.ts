// Run: npx tsx src/lib/currency.test.ts
// Uses the built-in fallback rates (no network), so results are deterministic.
import assert from 'node:assert/strict';

import { balances, baseFactor } from './balances';
import { convert, currencyDecimals, formatRate } from './currency';
import type { Expense, Member, Trip } from './types';

const near = (a: number, b: number, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

// Same currency and zero are untouched
assert.equal(convert(42, 'SAR', 'SAR'), 42);
assert.equal(convert(0, 'USD', 'SAR'), 0);

// USD pegs are exact regardless of the EUR rate
near(convert(100, 'USD', 'SAR'), 375);
near(convert(3.6725, 'AED', 'USD'), 1);
near(convert(375, 'SAR', 'AED'), 367.25);
near(convert(1, 'BHD', 'USD'), 1 / 0.376, 0.0001);

// Round trips
near(convert(convert(250, 'EUR', 'JPY'), 'JPY', 'EUR'), 250);
near(convert(convert(1000, 'TRY', 'GBP'), 'GBP', 'TRY'), 1000);

// Unknown codes fall back to the amount instead of NaN
assert.equal(convert(10, 'XXX', 'USD'), 10);

// Decimals per currency
assert.equal(currencyDecimals('JPY'), 0);
assert.equal(currencyDecimals('KWD'), 3);
assert.equal(currencyDecimals('USD'), 2);

// Rate display
assert.equal(formatRate(3.75), '3.75');
assert.equal(formatRate(0.26666), '0.2667');
assert.equal(formatRate(173.4), '173.40');
assert.equal(formatRate(0), '');

// Locked rate wins over today's rate; balances mix currencies through it
const m = (id: string): Member => ({ id, name: id, email: '', isClaimed: true });
const [a, b] = [m('a'), m('b')];
const exp = (amount: number, cur: string, locked?: number): Expense => ({
  id: Math.random().toString(),
  title: 't',
  description: '',
  amount,
  date: new Date(),
  category: 'Food',
  paidBy: a,
  shares: [
    { user: a, amount: amount / 2, percentage: 50 },
    { user: b, amount: amount / 2, percentage: 50 },
  ],
  currencyCode: cur,
  convertedAmount: locked ?? null,
  convertedCurrencyCode: locked ? 'SAR' : null,
});
const locked = exp(100, 'USD', 380); // user typed 1 USD = 3.80 SAR
assert.equal(baseFactor(locked, 'SAR'), 3.8);
near(baseFactor(exp(100, 'USD'), 'SAR'), 3.75);
const trip: Trip = {
  id: 't', name: 't', description: '', participants: [a, b], inviteCode: 'x', baseCurrencyCode: 'SAR',
  expenses: [locked, exp(200, 'SAR'), exp(4000, 'JPY')],
};
const bal = balances(trip);
near(bal.a + bal.b, 0);
near(bal.a, 190 + 100 + convert(2000, 'JPY', 'SAR'));

console.log('currency ok');
