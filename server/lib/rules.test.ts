import assert from 'node:assert/strict';

import { isJoinOnly, keepNewFields, mergeLegacy, moveIdentity, normalize, releaseUser } from './rules.js';

const base = () =>
  normalize(
    {
      name: 'Trip',
      inviteCode: 'abc12345',
      baseCurrencyCode: 'USD',
      participants: [
        { id: 'u1', name: 'Ann', isClaimed: true },
        { id: 'unclaimed_u1_x_bo', name: 'Bo', isClaimed: false },
      ],
      expenses: [{ id: 'e1', title: 'Taxi', amount: 10, paidBy: { id: 'u1' }, shares: [{ user: { id: 'u1' }, amount: 5 }, { user: { id: 'unclaimed_u1_x_bo' }, amount: 5 }] }],
    },
    'g1',
  );

// join as new member
{
  const b = base();
  const a = structuredClone(b);
  a.participants.push({ id: 'u2', name: 'Cy', isClaimed: true });
  assert.equal(isJoinOnly(b, a, 'u2'), true);
  assert.equal(isJoinOnly(b, a, 'u3'), false, 'cannot add someone else');
}
// claim a placeholder (dates re-serialized, unknown keys dropped: still fine)
{
  const b = base();
  b.participants[1].profileImage = null;
  const a = structuredClone(b);
  delete a.participants[1].profileImage;
  Object.assign(a.participants[1], { isClaimed: true, claimedByUserId: 'u2', name: 'Bobby' });
  assert.equal(isJoinOnly(b, a, 'u2'), true);
}
// a non-member cannot also change expenses or claim two
{
  const b = base();
  const a = structuredClone(b);
  a.participants.push({ id: 'u2', name: 'Cy', isClaimed: true });
  a.expenses[0].amount = 1;
  assert.equal(isJoinOnly(b, a, 'u2'), false);
  const c = structuredClone(b);
  c.participants.push({ id: 'u2', name: 'Cy', isClaimed: true });
  Object.assign(c.participants[1], { isClaimed: true, claimedByUserId: 'u2' });
  assert.equal(isJoinOnly(b, c, 'u2'), false);
  const d = structuredClone(b);
  d.participants = d.participants.slice(0, 1).concat([{ id: 'u2', name: 'Cy', isClaimed: true }]);
  assert.equal(isJoinOnly(b, d, 'u2'), false, 'cannot drop a member');
}
// legacy merge adds only what is missing
{
  const cur = base();
  const legacy = structuredClone(cur);
  legacy.expenses.push({ id: 'e2', title: 'Food', amount: 20, paidBy: { id: 'u1' }, shares: [] });
  Object.assign(legacy.participants[1], { isClaimed: true, claimedByUserId: 'fb_bo' });
  cur.expenses[0].title = 'Taxi (edited in 2.0)';
  const { doc, changed } = mergeLegacy(cur, legacy);
  assert.equal(changed, true);
  assert.equal(doc.expenses.length, 2);
  assert.equal(doc.expenses[0].title, 'Taxi (edited in 2.0)');
  assert.ok(doc.participantIds.includes('fb_bo'));
  assert.equal(mergeLegacy(doc, legacy).changed, false);
}
// identity move and account release
{
  const moved = moveIdentity(base(), 'u1', 'acct');
  assert.equal(moved.participants[0].id, 'acct');
  assert.equal(moved.expenses[0].paidBy.id, 'acct');
  assert.ok(!moved.participantIds.includes('u1'));
  assert.equal(releaseUser(base(), 'u1'), null, 'nobody real left');
  // Guest signs in to an account that is already in the same group: the guest spot becomes a placeholder.
  const both = base();
  both.participants.push({ id: 'acct', name: 'Ann (account)', isClaimed: true });
  const merged = moveIdentity(both, 'u1', 'acct');
  assert.equal(merged.participants[0].isClaimed, false);
  assert.equal(merged.expenses[0].paidBy.id, 'u1', 'balances untouched');
  assert.ok(merged.participantIds.includes('acct'));
}
// older apps drop fields they don't know: repeats come back, payers only while the money is unchanged
{
  const before = base();
  const payers = [{ user: { id: 'u1' }, amount: 6 }, { user: { id: 'unclaimed_u1_x_bo' }, amount: 4 }];
  Object.assign(before.expenses[0], { payers, repeat: 'month', repeatNext: '2027-01-01T12:00:00.000Z' });
  const old = structuredClone(before);
  for (const k of ['payers', 'repeat', 'repeatNext']) delete old.expenses[0][k];
  const kept = keepNewFields(before, structuredClone(old));
  assert.deepEqual(kept.expenses[0].payers, payers);
  assert.equal(kept.expenses[0].repeat, 'month');
  const edited = structuredClone(old);
  edited.expenses[0].amount = 12;
  const kept2 = keepNewFields(before, edited);
  assert.equal(kept2.expenses[0].payers, undefined);
  assert.equal(kept2.expenses[0].repeatNext, '2027-01-01T12:00:00.000Z');
  assert.equal(moveIdentity(before, 'u1', 'acct').expenses[0].payers[0].user.id, 'acct');
}
console.log('rules tests ok');
