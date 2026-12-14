const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { render } = require('./utils/localization');

admin.initializeApp();

/**
 * Push notifications for group activity. Triggers on every trip update and
 * notifies the people involved, each in their own language.
 */
exports.onTripChanged = functions.firestore
  .document('trips/{tripId}')
  .onUpdate(async (change, context) => {
    const before = change.before.data() || {};
    const after = change.after.data() || {};
    const tripId = context.params.tripId;
    const trip = { name: after.name || '', participants: after.participants || [] };
    const jobs = [];

    const bExp = new Map((before.expenses || []).map((e) => [e.id, e]));
    const aExp = new Map((after.expenses || []).map((e) => [e.id, e]));

    for (const [id, e] of aExp) {
      const prev = bExp.get(id);
      if (!prev) jobs.push(onExpenseAdded(e, trip, tripId));
      else if (changed(prev, e)) jobs.push(onExpenseUpdated(e, trip, tripId));
    }
    for (const [id, e] of bExp) if (!aExp.has(id)) jobs.push(onExpenseDeleted(e, trip, tripId));

    const bPart = new Map((before.participants || []).map((p) => [p.id, p]));
    const aPart = new Map((after.participants || []).map((p) => [p.id, p]));
    for (const [id, p] of aPart) {
      const prev = bPart.get(id);
      const joinedNew = !prev && p.isClaimed !== false;
      const claimed = prev && prev.isClaimed === false && p.isClaimed !== false && p.claimedByUserId;
      if (joinedNew || claimed) {
        const actor = uidOf(p);
        jobs.push(
          notify(trip.participants, actor, (lang) => ({
            title: render(lang, 'notification_participant_joined_title'),
            body: render(lang, 'notification_participant_joined_body', { name: p.name, trip: trip.name }),
          }), { type: 'participant_joined', tripId })
        );
      }
    }
    for (const [id, p] of bPart) {
      if (!aPart.has(id) && p.isClaimed !== false) {
        jobs.push(
          notify(trip.participants, uidOf(p), (lang) => ({
            title: render(lang, 'notification_participant_left_title'),
            body: render(lang, 'notification_participant_left_body', { name: p.name, trip: trip.name }),
          }), { type: 'participant_left', tripId })
        );
      }
    }

    const results = await Promise.allSettled(jobs);
    results.filter((r) => r.status === 'rejected').forEach((r) => console.error('notification failed', r.reason));
  });

// ---------- events ----------

function onExpenseAdded(e, trip, tripId) {
  const actor = uidOf(e.addedBy || e.paidBy);
  if (e.description === 'Payment') {
    const to = e.shares && e.shares[0] && e.shares[0].user;
    if (!to) return null;
    return notify([member(trip, to)], actor, (lang) => ({
      title: render(lang, 'notification_payment_received_title'),
      body: render(lang, 'notification_payment_received_body', { name: nameOf(trip, e.paidBy), amount: fmt(e.amount, e.currencyCode), trip: trip.name }),
    }), { type: 'payment_received', tripId, expenseId: e.id });
  }
  const who = nameOf(trip, e.addedBy || e.paidBy);
  return notify(involved(trip, e), actor, (lang) => ({
    title: render(lang, 'notification_expense_added_title'),
    body: render(lang, 'notification_expense_added_body', { name: who, title: e.title, amount: fmt(e.amount, e.currencyCode), trip: trip.name }),
  }), { type: 'expense_added', tripId, expenseId: e.id });
}

function onExpenseUpdated(e, trip, tripId) {
  if (e.description === 'Payment') return null;
  return notify(involved(trip, e), uidOf(e.addedBy), (lang) => ({
    title: render(lang, 'notification_expense_updated_title'),
    body: render(lang, 'notification_expense_updated_body', { title: e.title, amount: fmt(e.amount, e.currencyCode), trip: trip.name }),
  }), { type: 'expense_updated', tripId, expenseId: e.id });
}

function onExpenseDeleted(e, trip, tripId) {
  if (e.description === 'Payment') return null;
  return notify(involved(trip, e), null, (lang) => ({
    title: render(lang, 'notification_expense_deleted_title'),
    body: render(lang, 'notification_expense_deleted_body', { title: e.title, trip: trip.name }),
  }), { type: 'expense_deleted', tripId });
}

// ---------- helpers ----------

function changed(a, b) {
  return a.title !== b.title || a.amount !== b.amount || (a.paidBy && a.paidBy.id) !== (b.paidBy && b.paidBy.id) || JSON.stringify(a.shares) !== JSON.stringify(b.shares);
}

/** Expenses embed a copy of each member; the trip's participant list has the current claim state. */
function member(trip, m) {
  return (m && trip.participants.find((p) => p.id === m.id)) || m;
}

function nameOf(trip, m) {
  const x = member(trip, m);
  return (x && x.name) || '';
}

/** The Firebase uid behind a participant entry, or null for an unclaimed placeholder. */
function uidOf(m) {
  if (!m) return null;
  if (m.claimedByUserId) return m.claimedByUserId;
  if (typeof m.id === 'string' && !m.id.startsWith('unclaimed_') && m.isClaimed !== false) return m.id;
  return null;
}

function involved(trip, e) {
  const list = [e.paidBy, ...(e.shares || []).map((s) => s.user)].map((m) => member(trip, m));
  return list;
}

const SYMBOLS = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', KRW: '₩', TRY: '₺', ILS: '₪' };
function fmt(amount, code) {
  const c = code || 'USD';
  const n = Number(amount || 0).toFixed(['JPY', 'KRW', 'IDR', 'VND'].includes(c) ? 0 : 2);
  return SYMBOLS[c] ? `${SYMBOLS[c]}${n}` : `${n} ${c}`;
}

/**
 * Send to the uids behind `members` (skipping `actorUid` and placeholders),
 * grouped by language. Stale tokens are removed.
 */
async function notify(members, actorUid, build, data) {
  const uids = [...new Set(members.map(uidOf).filter((u) => u && u !== actorUid))];
  if (!uids.length) return;
  const db = admin.firestore();
  const docs = await db.getAll(...uids.map((u) => db.collection('users').doc(u)));
  const byLang = {};
  for (const d of docs) {
    if (!d.exists) continue;
    const u = d.data();
    if (u.notificationsEnabled === false || !u.fcmToken) continue;
    const lang = u.language === 'ar' ? 'ar' : 'en';
    (byLang[lang] = byLang[lang] || []).push({ uid: d.id, token: u.fcmToken });
  }
  const payloadData = Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, String(v)]));
  for (const [lang, targets] of Object.entries(byLang)) {
    const { title, body } = build(lang);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: targets.map((t) => t.token),
      notification: { title, body },
      data: payloadData,
      apns: { payload: { aps: { sound: 'default' } } },
      android: { priority: 'high', notification: { sound: 'default' } },
    });
    res.responses.forEach((r, i) => {
      if (r.success) return;
      const code = r.error && r.error.code;
      console.warn('send failed', targets[i].uid, code);
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        db.collection('users').doc(targets[i].uid).update({ fcmToken: admin.firestore.FieldValue.delete() }).catch(() => {});
      }
    });
  }
}

// exported for tests
exports._test = { uidOf, fmt, involved };
