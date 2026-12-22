import { type Debt, stats } from './balances';
import { money } from './format';
import type { TKey } from './i18n';
import { shareUrl } from './invite';
import type { Trip } from './types';

/** Plain-text "who pays whom" to paste into the group chat. */
export function groupSummary(trip: Trip, debts: Debt[], t: (key: TKey, opts?: Record<string, unknown>) => string): string {
  const base = trip.baseCurrencyCode;
  const lines = [`${trip.emoji ?? ''} ${trip.name}`.trim(), t('summary_total', { amount: money(stats(trip).total, base) }), ''];
  if (debts.length) {
    lines.push(t('summary_to_settle'));
    for (const d of debts) lines.push(`• ${t('summary_line', { from: d.from.name, to: d.to.name, amount: money(d.amount, base) })}`);
  } else lines.push(t('balances_all_settled'));
  lines.push('', t('summary_link', { link: shareUrl(trip.inviteCode) }));
  return lines.join('\n');
}
