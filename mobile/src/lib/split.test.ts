// Run: npx tsx src/lib/split.test.ts
import assert from 'node:assert/strict';

import { allocate } from './balances';
import { computeSplit, itemizedSplit } from './split';

assert.deepEqual(allocate(10, [1, 1, 1]), [3.34, 3.33, 3.33]);
assert.equal(allocate(100, [1, 1, 1], 2).reduce((a, b) => a + b, 0), 100);
assert.deepEqual(allocate(1000, [1, 1, 1], 0), [334, 333, 333]);

let r = computeSplit('equal', 10, ['a', 'b', 'c'], {});
assert.equal(Object.values(r.amounts).reduce((a, b) => a + b, 0), 10);
r = computeSplit('exact', 10, ['a', 'b'], { a: 4, b: 6 });
assert.equal(r.valid, true);
r = computeSplit('exact', 10, ['a', 'b'], { a: 4, b: 5 });
assert.equal(r.valid, false);
assert.equal(r.remainder, 1);
r = computeSplit('percent', 50, ['a', 'b', 'c'], { a: 33.34, b: 33.33, c: 33.33 });
assert.equal(r.valid, true);
assert.equal(Math.round(Object.values(r.amounts).reduce((a, b) => a + b, 0) * 100) / 100, 50);
r = computeSplit('shares', 90, ['a', 'b'], { a: 2, b: 1 });
assert.deepEqual(r.amounts, { a: 60, b: 30 });

// itemized: A had pizza 20, B salad 10, shared drinks 6, tax 3.6, tip 7.2
const it = itemizedSplit(
  [
    { id: '1', name: 'Pizza', price: 20, qty: 1, assignees: ['A'] },
    { id: '2', name: 'Salad', price: 10, qty: 1, assignees: ['B'] },
    { id: '3', name: 'Drinks', price: 6, qty: 1, assignees: [] },
  ],
  ['A', 'B'],
  { tax: 3.6, tip: 7.2, discount: 0 },
);
assert.equal(it.total, 46.8);
assert.equal(Math.round((it.amounts.A + it.amounts.B) * 100) / 100, 46.8);
assert.ok(it.amounts.A > it.amounts.B);
assert.equal(it.amounts.A, 29.9); // 23/36 * 46.8
console.log('split tests ok', it.amounts);
