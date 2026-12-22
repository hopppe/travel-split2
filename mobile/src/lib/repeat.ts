// Repeating expenses (rent, subscriptions). The original expense holds the schedule; whoever opens
// the app first after it is due adds the copy. Copy ids are derived from the date, so two phones
// doing it at once add the same expense, not two.
import { convert } from './currency';
import { payersOf, type Expense, type RepeatEvery, type Trip } from './types';

/** Noon UTC on the same calendar day, so the day reads the same in nearly every time zone. */
const noon = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12));

/** The `n`th repeat after `start`. Monthly keeps the day of the month, or the last day of a short month. */
export function occurrence(start: Date, every: RepeatEvery, n: number): Date {
  const [y, m, d] = [start.getFullYear(), start.getMonth(), start.getDate()];
  if (every !== 'month') return noon(y, m, d + n * (every === 'week' ? 7 : 14));
  const last = new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate();
  return noon(y, m + n, Math.min(d, last));
}

/** First repeat after both the expense's own date and `after`. Past dates are never filled in. */
export function nextRepeat(start: Date, every: RepeatEvery, after: Date): Date {
  const from = Math.max(start.getTime(), after.getTime());
  let n = 1;
  while (occurrence(start, every, n).getTime() <= from && n < 5000) n++;
  return occurrence(start, every, n);
}

const due = (e: Expense, now: Date) => !!e.repeat && !!e.repeatNext && e.repeatNext.getTime() <= now.getTime();
export const hasDueRepeats = (t: Trip, now = new Date()) => t.expenses.some((e) => due(e, now));

/** Adds every copy that is due and moves the schedule on. Changes and returns `t`. */
export function addDueRepeats(t: Trip, now = new Date()): Trip {
  const here = new Set(t.participants.map((p) => p.id));
  const ids = new Set(t.expenses.map((e) => e.id));
  for (const e of [...t.expenses]) {
    if (!due(e, now)) continue;
    if ([...payersOf(e).map((p) => p.user.id), ...e.shares.map((s) => s.user.id)].some((id) => !here.has(id))) {
      // Someone in the split has left the group: stop rather than charge them.
      e.repeat = null;
      e.repeatNext = null;
      continue;
    }
    for (let guard = 0; e.repeatNext && e.repeatNext <= now && guard < 60; guard++) {
      const date = e.repeatNext;
      const id = `${e.id}-${date.toISOString().slice(0, 10)}`;
      const cur = e.currencyCode || t.baseCurrencyCode;
      const foreign = cur !== t.baseCurrencyCode;
      if (!ids.has(id)) {
        ids.add(id);
        t.expenses.push({
          ...e,
          id,
          date,
          createdAt: now,
          repeat: null,
          repeatNext: null,
          convertedAmount: foreign ? convert(e.amount, cur, t.baseCurrencyCode) : null,
          convertedCurrencyCode: foreign ? t.baseCurrencyCode : null,
        });
      }
      e.repeatNext = nextRepeat(e.date, e.repeat!, date);
    }
  }
  return t;
}
