import { allocate } from './balances';
import type { Category, Member, ReceiptItem, Share, SplitMode } from './types';

export interface SplitResult {
  amounts: Record<string, number>;
  valid: boolean;
  /** exact: amount left to assign; percent: percent left. */
  remainder: number;
}

export function computeSplit(
  mode: SplitMode,
  total: number,
  ids: string[],
  inputs: Record<string, number>,
  decimals = 2,
): SplitResult {
  const amounts: Record<string, number> = {};
  if (!ids.length || total <= 0) return { amounts, valid: false, remainder: 0 };
  if (mode === 'equal') {
    allocate(total, ids.map(() => 1), decimals).forEach((a, i) => (amounts[ids[i]] = a));
    return { amounts, valid: true, remainder: 0 };
  }
  if (mode === 'exact') {
    let sum = 0;
    for (const id of ids) {
      amounts[id] = inputs[id] ?? 0;
      sum += amounts[id];
    }
    const remainder = Math.round((total - sum) * 100) / 100;
    return { amounts, valid: Math.abs(remainder) < 0.005, remainder };
  }
  if (mode === 'percent') {
    const pcts = ids.map((id) => inputs[id] ?? 0);
    const sum = pcts.reduce((a, b) => a + b, 0);
    const remainder = Math.round((100 - sum) * 100) / 100;
    const valid = Math.abs(remainder) < 0.05;
    // Valid: allocate so cents add up exactly. Invalid: show each person's raw share.
    if (valid) allocate(total, pcts, decimals).forEach((a, i) => (amounts[ids[i]] = a));
    else ids.forEach((id, i) => (amounts[id] = Math.round((total * pcts[i]) / 100 * 10 ** decimals) / 10 ** decimals));
    return { amounts, valid, remainder };
  }
  // shares
  const w = ids.map((id) => inputs[id] ?? 0);
  const sum = w.reduce((a, b) => a + b, 0);
  allocate(total, w, decimals).forEach((a, i) => (amounts[ids[i]] = a));
  return { amounts, valid: sum > 0, remainder: 0 };
}

/** Itemized split: each item is shared by its assignees (everyone when none);
 *  tax, tip and discount are spread in proportion to each person's items. */
export function itemizedSplit(items: ReceiptItem[], everyone: string[], extras: { tax: number; tip: number; discount: number }, decimals = 2) {
  const sub: Record<string, number> = {};
  for (const id of everyone) sub[id] = 0;
  for (const it of items) {
    const who = it.assignees.filter((a) => everyone.includes(a));
    const list = who.length ? who : everyone;
    for (const id of list) sub[id] = (sub[id] ?? 0) + it.price / list.length;
  }
  const itemsTotal = items.reduce((a, i) => a + i.price, 0);
  const total = Math.max(0, itemsTotal + extras.tax + extras.tip - extras.discount);
  const ids = everyone.filter((id) => sub[id] > 0);
  const parts = allocate(total, ids.map((id) => sub[id]), decimals);
  const amounts: Record<string, number> = {};
  ids.forEach((id, i) => (amounts[id] = parts[i]));
  return { amounts, total: Math.round(total * Math.pow(10, decimals)) / Math.pow(10, decimals), itemsTotal, subtotals: sub };
}

export function toShares(amounts: Record<string, number>, members: Member[], total: number): Share[] {
  return members
    .filter((m) => (amounts[m.id] ?? 0) > 0)
    .map((m) => ({ user: m, amount: amounts[m.id], percentage: total ? (amounts[m.id] / total) * 100 : 0 }));
}

const RULES: [RegExp, Category][] = [
  [/uber|careem|taxi|cab|lyft|bolt|bus|train|metro|flight|airline|fuel|gas|petrol|parking|toll|car|rental|ferry|tram|تاكسي|أوبر|كريم|بنزين|وقود|طيران|موقف|قطار|حافلة/i, 'Transportation'],
  [/hotel|airbnb|hostel|rent|booking|apartment|villa|resort|lodge|room|سكن|فندق|شقة|إيجار|ايجار|منتجع|شاليه/i, 'Accommodation'],
  [/food|dinner|lunch|breakfast|brunch|coffee|cafe|café|restaurant|pizza|burger|sushi|grocer|grocery|market|snack|drinks|bar|pub|starbucks|mcdonald|kfc|bakery|tea|juice|مطعم|غداء|عشاء|فطور|قهوة|كافيه|مقهى|بقالة|سوبرماركت|شاي|عصير|بيتزا|برجر|حلويات|مخبز/i, 'Food'],
  [/ticket|museum|tour|concert|movie|cinema|park|show|game|match|club|spa|activity|safari|diving|ski|تذكرة|تذاكر|متحف|جولة|سينما|حفلة|حديقة|نادي|سفاري|غوص/i, 'Activities'],
  [/shop|mall|clothes|gift|souvenir|amazon|store|pharmacy|ikea|electronics|تسوق|مول|ملابس|هدية|هدايا|صيدلية|متجر/i, 'Shopping'],
];

export function guessCategory(title: string): Category | null {
  for (const [re, cat] of RULES) if (re.test(title)) return cat;
  return null;
}
