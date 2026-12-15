import assert from 'node:assert/strict';

import { merge3 } from './merge';

const m = (id: string, name: string) => ({ id, name, isClaimed: true });
const e = (id: string, amount: number) => ({ id, amount, title: id });
const base = { name: 'Trip', participants: [m('a', 'A'), m('b', 'B')], expenses: [e('x', 1), e('y', 2)] };
// offline here: edited x, deleted y, added z. Meanwhile elsewhere: renamed group, added w, edited y.
const local = { ...base, expenses: [e('x', 10), e('z', 3)] };
const remote = { ...base, name: 'Trip 2', participants: [...base.participants, m('c', 'C')], expenses: [e('x', 1), { ...e('y', 20) }, e('w', 4)] };
const out = merge3(base, local, remote);
assert.equal(out.name, 'Trip 2');
assert.deepEqual(out.participants.map((p: any) => p.id), ['a', 'b', 'c']);
assert.deepEqual(out.expenses.map((x: any) => `${x.id}:${x.amount}`), ['x:10', 'w:4', 'z:3']);
// remote delete of something untouched here wins; local rename wins
const out2 = merge3(base, { ...base, name: 'Mine' }, { ...base, expenses: [e('x', 1)] });
assert.equal(out2.name, 'Mine');
assert.deepEqual(out2.expenses.map((x: any) => x.id), ['x']);
console.log('merge tests ok');
