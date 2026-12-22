// Group activity notifications via Expo push (replaces the 1.x Cloud Function).
import { sql } from './db.js';
import { messages } from './messages.js';
import { type Doc, userIdOf } from './rules.js';

type Member = { id: string; name?: string; isClaimed?: boolean; claimedByUserId?: string | null };
type Build = (lang: string) => { title: string; body: string };
interface Job {
  to: Member[];
  build: Build;
  data: Record<string, string>;
}

export function render(lang: string, key: string, params: Record<string, string> = {}) {
  let text = (messages[lang] ?? messages.en)[key] ?? messages.en[key] ?? key;
  for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(v);
  return text;
}

const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', KRW: '₩', TRY: '₺', ILS: '₪' };
// Same decimals as the app (mobile/src/lib/currency.ts).
const NO_DECIMALS = new Set(['LBP', 'IQD', 'JPY', 'KRW', 'IDR', 'VND', 'PKR', 'LKR', 'CLP', 'COP', 'ISK', 'HUF']);
const THREE_DECIMALS = new Set(['JOD', 'KWD', 'BHD', 'OMR', 'TND']);
function fmt(amount: unknown, code?: string | null) {
  const c = code || 'USD';
  const n = Number(amount || 0).toFixed(NO_DECIMALS.has(c) ? 0 : THREE_DECIMALS.has(c) ? 3 : 2);
  return SYMBOLS[c] ? `${SYMBOLS[c]}${n}` : `${n} ${c}`;
}

const isPayment = (e: Doc) => e.description === 'Payment';

/** Work out who should hear about a change, then send. `actorId` never hears about their own change. */
export async function notifyChange(before: Doc | null, after: Doc | null, actorId: string) {
  if (!before || !after) return; // creating or deleting a whole group sends nothing (same as 1.x)
  const tripId = String(after.id);
  const tripName = String(after.name ?? '');
  const members: Member[] = after.participants ?? [];
  const current = (m: Member | undefined) => (m && members.find((p) => p.id === m.id)) || m;
  const nameOf = (m: Member | undefined) => current(m)?.name ?? '';
  const involved = (e: Doc) => [e.paidBy, ...(e.payers ?? []).map((p: Doc) => p.user), ...(e.shares ?? []).map((s: Doc) => s.user)].map(current).filter(Boolean) as Member[];
  const jobs: Job[] = [];

  const prevExp = new Map<string, Doc>((before.expenses ?? []).map((e: Doc) => [e.id, e]));
  const nextExp = new Map<string, Doc>((after.expenses ?? []).map((e: Doc) => [e.id, e]));
  for (const [id, e] of nextExp) {
    const prev = prevExp.get(id);
    const amount = fmt(e.amount, e.currencyCode);
    if (!prev) {
      if (isPayment(e)) {
        const to = current(e.shares?.[0]?.user);
        if (to)
          jobs.push({
            to: [to],
            build: (l) => ({ title: render(l, 'notification_payment_received_title'), body: render(l, 'notification_payment_received_body', { name: nameOf(e.paidBy), amount, trip: tripName }) }),
            data: { type: 'payment_received', tripId, expenseId: id },
          });
      } else {
        const who = nameOf(e.addedBy || e.paidBy);
        jobs.push({
          to: involved(e),
          build: (l) => ({ title: render(l, 'notification_expense_added_title'), body: render(l, 'notification_expense_added_body', { name: who, title: e.title ?? '', amount, trip: tripName }) }),
          data: { type: 'expense_added', tripId, expenseId: id },
        });
      }
    } else if (!isPayment(e) && changed(prev, e)) {
      jobs.push({
        to: involved(e),
        build: (l) => ({ title: render(l, 'notification_expense_updated_title'), body: render(l, 'notification_expense_updated_body', { title: e.title ?? '', amount, trip: tripName }) }),
        data: { type: 'expense_updated', tripId, expenseId: id },
      });
    }
  }
  for (const [id, e] of prevExp) {
    if (nextExp.has(id) || isPayment(e)) continue;
    jobs.push({
      to: involved(e),
      build: (l) => ({ title: render(l, 'notification_expense_deleted_title'), body: render(l, 'notification_expense_deleted_body', { title: e.title ?? '', trip: tripName }) }),
      data: { type: 'expense_deleted', tripId },
    });
  }

  const prevMembers = new Map<string, Member>((before.participants ?? []).map((p: Member) => [p.id, p]));
  const nextMembers = new Map<string, Member>(members.map((p) => [p.id, p]));
  for (const [id, p] of nextMembers) {
    const prev = prevMembers.get(id);
    const joined = (!prev && p.isClaimed !== false) || (prev && prev.isClaimed === false && p.isClaimed !== false && p.claimedByUserId);
    if (joined)
      jobs.push({
        to: members,
        build: (l) => ({ title: render(l, 'notification_participant_joined_title'), body: render(l, 'notification_participant_joined_body', { name: p.name ?? '', trip: tripName }) }),
        data: { type: 'participant_joined', tripId },
      });
  }
  for (const [id, p] of prevMembers) {
    if (nextMembers.has(id) || p.isClaimed === false) continue;
    jobs.push({
      to: members,
      build: (l) => ({ title: render(l, 'notification_participant_left_title'), body: render(l, 'notification_participant_left_body', { name: p.name ?? '', trip: tripName }) }),
      data: { type: 'participant_left', tripId },
    });
  }

  for (const job of jobs) {
    try {
      await send(job, actorId);
    } catch (e) {
      console.error('[push] job failed', job.data.type, e);
    }
  }
}

function changed(a: Doc, b: Doc) {
  return a.title !== b.title || a.amount !== b.amount || a.paidBy?.id !== b.paidBy?.id || JSON.stringify(a.shares) !== JSON.stringify(b.shares);
}

async function send(job: Job, actorId: string): Promise<number> {
  const ids = [...new Set(job.to.map(userIdOf).filter((u): u is string => !!u && u !== actorId))];
  if (!ids.length) return 0;
  const rows = await sql`
    select t.token, u.language from push_tokens t join users u on u.id = t.user_id
    where t.user_id = any(${ids}) and u.notifications`;
  if (!rows.length) return 0;
  const msgs = rows.map((r) => {
    const { title, body } = job.build(r.language === 'ar' ? 'ar' : 'en');
    return { to: r.token as string, title, body, data: job.data, sound: 'default', priority: 'high' };
  });
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
  if (process.env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  let sent = 0;
  for (let i = 0; i < msgs.length; i += 100) {
    const batch = msgs.slice(i, i + 100);
    const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers, body: JSON.stringify(batch) });
    if (!r.ok) {
      console.error('[push] expo send failed', r.status, (await r.text()).slice(0, 300));
      continue;
    }
    const res = (await r.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const dead = (res.data ?? []).flatMap((t, j) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? [batch[j].to] : []));
    if (dead.length) await sql`delete from push_tokens where token = any(${dead})`;
    sent += (res.data ?? []).filter((t) => t.status === 'ok').length;
  }
  return sent;
}

/** A nudge from one member to another who owes them money. */
export async function sendReminder(group: Doc, from: { id: string; name: string }, to: Member, amount: number): Promise<number> {
  const trip = String(group.name ?? '');
  const amt = fmt(amount, group.baseCurrencyCode);
  return send(
    {
      to: [to],
      build: (lang) => ({ title: render(lang, 'notification_reminder_title'), body: render(lang, 'notification_reminder_body', { name: from.name, amount: amt, trip }) }),
      data: { type: 'reminder', tripId: String(group.id) },
    },
    from.id,
  );
}
