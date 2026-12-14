// Receipt parsing without any AI service: OCR (on-device) gives text lines with
// positions; this file rebuilds the printed rows and applies rules to find
// line items, subtotal, tax, tip/service, discounts, total, merchant and date.

export interface OcrLine {
  text: string;
  /** Bounding box in image pixels (any consistent unit). */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ParsedItem {
  name: string;
  price: number; // line total
  qty: number;
}

export interface ParsedReceipt {
  merchant: string | null;
  date: Date | null;
  currency: string | null;
  items: ParsedItem[];
  subtotal: number | null;
  tax: number | null;
  tip: number | null;
  discount: number | null;
  total: number | null;
  /** Items + tax + tip - discount matches the printed total (within a few cents). */
  balanced: boolean;
  rows: string[];
}

// ---------- rows ----------

export function buildRows(lines: OcrLine[]): string[] {
  const ls = lines.filter((l) => l.text.trim()).map((l) => ({ ...l, cy: l.y + l.h / 2 }));
  ls.sort((a, b) => a.cy - b.cy);
  const rows: (typeof ls)[] = [];
  for (const l of ls) {
    const row = rows[rows.length - 1];
    if (row) {
      const ref = row.reduce((a, r) => a + r.cy, 0) / row.length;
      const hh = Math.min(l.h, row.reduce((a, r) => a + r.h, 0) / row.length);
      if (Math.abs(l.cy - ref) < hh * 0.55) {
        row.push(l);
        continue;
      }
    }
    rows.push([l]);
  }
  return rows.map((r) =>
    r
      .sort((a, b) => a.x - b.x)
      .map((l) => l.text.trim())
      .join('   '),
  );
}

// ---------- amounts ----------

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
const normalizeDigits = (s: string) =>
  s
    .replace(ARABIC_DIGITS, (d) => String((d.charCodeAt(0) & 0xf) % 10))
    .replace(/٫/g, '.') // Arabic decimal separator
    .replace(/٬/g, ','); // Arabic thousands separator

// price at end of row: optional minus, optional currency, number with 2 decimals (or 3 for KWD/BHD/JOD/OMR), optional trailing tax flag
const PRICE_END_SRC =
  String.raw`(-|−)?\s*(?:[$€£¥₹₩₺₪]|SAR|AED|QAR|KWD|BHD|OMR|JOD|EGP|USD|EUR|GBP|ر\.?س\.?|د\.?إ\.?|ريال)?\s*(-)?(\d{1,3}(?:[,.' ]\d{3})*|\d+)([.,]\d{DEC})\s*(-)?\s*(?:[A-Z]{1,2}|\*|[$€£]|SAR|AED|ريال|ر\.?س\.?)?\s*$`;
const PRICE2 = new RegExp(PRICE_END_SRC.replace('{DEC}', '{2}'), 'i');
const PRICE3 = new RegExp(PRICE_END_SRC.replace('{DEC}', '{3}'), 'i');
const INT_PRICE_END = /(-|−)?\s*(?:[$€£¥₹₩₺₪]|IDR|Rp|VND|JPY|KRW)?\s*(\d{1,3}(?:[,. ]\d{3})+|\d{2,7})\s*(?:[A-Z]{1,2})?\s*$/i;

function toNumber(intPart: string, dec: string) {
  const i = intPart.replace(/[,.' ]/g, '');
  return parseFloat(`${i}.${dec.slice(1)}`);
}

export function priceAtEnd(row: string, allowInt = false, threeDec = false): { value: number; rest: string } | null {
  const s = normalizeDigits(row);
  const m = (threeDec && s.match(PRICE3)) || s.match(PRICE2);
  if (m) {
    const neg = !!(m[1] || m[2] || m[5]);
    const value = toNumber(m[3], m[4]);
    return { value: neg ? -value : value, rest: s.slice(0, m.index).trim() };
  }
  if (allowInt) {
    const k = s.match(INT_PRICE_END);
    if (k) {
      const value = parseInt(k[2].replace(/[,. ]/g, ''), 10);
      return { value: k[1] ? -value : value, rest: s.slice(0, k.index).trim() };
    }
  }
  return null;
}

// ---------- keywords ----------

const kw = (...words: string[]) => new RegExp(`(^|[^a-z؀-ۿ])(${words.join('|')})([^a-z؀-ۿ]|$)`, 'i');

const K_SUBTOTAL = kw('sub\\s*-?\\s*total', 'subtotal', 'sous[- ]total', 'zwischensumme', 'subtotale', 'المجموع الفرعي', 'الاجمالي الفرعي', 'الإجمالي الفرعي', 'net total', 'total before tax', 'item total', 'food total');
const K_TOTAL = kw('total', 'grand total', 'amount due', 'balance due', 'total due', 'to pay', 'amount', 'montant', 'summe', 'gesamt', 'totale', 'importe', 'الإجمالي', 'الاجمالي', 'المجموع', 'المبلغ', 'الصافي', 'net amount', 'total amount', 'betrag', 'tổng');
const K_TAX = kw('tax', 'taxes', 'vat', 'v\\.a\\.t', 'gst', 'hst', 'pst', 'qst', 'tva', 'iva', 'mwst', 'ust', 'sales tax', 'ضريبة', 'الضريبة', 'ضريبة القيمة المضافة', 'القيمة المضافة', 'vat amount', 'service tax');
const K_TIP = kw('tip', 'tips', 'gratuity', 'service charge', 'service', 'svc', 'svc chg', 'serv', 'pourboire', 'trinkgeld', 'propina', 'خدمة', 'رسوم الخدمة', 'بقشيش');
const K_DISCOUNT = kw('discount', 'disc', 'coupon', 'promo', 'savings', 'you saved', 'off', 'rabatt', 'remise', 'descuento', 'خصم', 'تخفيض');
const K_SKIP = kw(
  'change', 'cash', 'card', 'visa', 'mastercard', 'master card', 'amex', 'american express', 'debit', 'credit', 'tender', 'tendered',
  'payment', 'paid', 'auth', 'approval', 'approved', 'ref', 'reference', 'invoice', 'receipt', 'order', 'table', 'guest', 'guests', 'server', 'cashier',
  'tel', 'phone', 'fax', 'www', 'http', 'thank', 'thanks', 'welcome', 'visit', 'items', 'item count', 'no\\.', 'trans', 'transaction', 'terminal', 'merchant',
  'balance', 'points', 'loyalty', 'rounding', 'mada', 'apple pay', 'وصل', 'نقدا', 'نقدي', 'بطاقة', 'مدى', 'الباقي', 'شكرا', 'رقم', 'هاتف', 'فاتورة', 'الرقم الضريبي', 'vat no', 'vat reg', 'tax id', 'trn', 'cr no',
  'contactless', 'chip', 'pin', 'signature', 'customer copy', 'merchant copy', 'tip guide', 'suggested', 'qty', 'quantity', 'subtotal before',
);
// rows that state a percentage are tax/tip guide lines, e.g. "18% = 12.40"
const PERCENT_GUIDE = /^\s*(tip\s*)?\d{1,2}\s*%\s*(=|:|-|tip)?\s*[$€£]?\d/i;

const DATE_RE = [
  /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/, // 2026-12-15
  /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/, // 12/15/2026 or 15/12/26
  /(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{2,4})/i,
  /(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})/i,
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function findDate(rows: string[]): Date | null {
  const now = new Date();
  for (const raw of rows) {
    const r = normalizeDigits(raw);
    for (let k = 0; k < DATE_RE.length; k++) {
      const m = r.match(DATE_RE[k]);
      if (!m) continue;
      let y: number, mo: number, d: number;
      if (k === 0) [y, mo, d] = [+m[1], +m[2], +m[3]];
      else if (k === 1) {
        const a = +m[1];
        const b = +m[2];
        y = +m[3];
        // US style unless the first number can't be a month
        if (a > 12) [d, mo] = [a, b];
        else [mo, d] = [a, b];
      } else if (k === 2) [d, mo, y] = [+m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[3]];
      else [mo, d, y] = [MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2], +m[3]];
      if (y < 100) y += 2000;
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > now.getFullYear() + 1) continue;
      const date = new Date(y, mo - 1, d, 12);
      if (date.getTime() - now.getTime() > 3 * 86400e3) continue;
      return date;
    }
  }
  return null;
}

const CURRENCY_HINTS: [RegExp, string][] = [
  [/ر\.?\s?س|ريال|\bSAR\b|\bSR\b/i, 'SAR'],
  [/د\.?\s?إ|\bAED\b|dirham/i, 'AED'],
  [/\bQAR\b|ر\.?\s?ق/i, 'QAR'],
  [/\bKWD\b|د\.?\s?ك/i, 'KWD'],
  [/\bBHD\b|د\.?\s?ب/i, 'BHD'],
  [/\bOMR\b|ر\.?\s?ع/i, 'OMR'],
  [/\bJOD\b|\bJD\b|دينار/i, 'JOD'],
  [/\bEGP\b|ج\.?\s?م/i, 'EGP'],
  [/€|\bEUR\b/i, 'EUR'],
  [/£|\bGBP\b/i, 'GBP'],
  [/₹|\bINR\b|\bRs\.?\b/i, 'INR'],
  [/₺|\bTRY\b|\bTL\b/i, 'TRY'],
  [/¥|\bJPY\b|円/i, 'JPY'],
  [/₩|\bKRW\b/i, 'KRW'],
  [/\bCHF\b/i, 'CHF'],
  [/\bCAD\b|C\$/i, 'CAD'],
  [/\bAUD\b|A\$/i, 'AUD'],
  [/\bMXN\b/i, 'MXN'],
  [/\bUSD\b|\$/i, 'USD'],
];

export function findCurrency(rows: string[]): string | null {
  const text = rows.join('\n');
  for (const [re, code] of CURRENCY_HINTS) if (re.test(text)) return code;
  return null;
}

const letters = (s: string) => (s.match(/[A-Za-zÀ-ɏ؀-ۿ]/g) ?? []).length;

function cleanName(s: string) {
  return s
    .replace(/^[#*\-•·.:\s]+/, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[.\s:]+$/, '')
    .trim();
}

function splitQty(name: string): { name: string; qty: number; unit?: number } {
  let m = name.match(/^(\d{1,3})\s*[xX×@]\s*(.+)$/) || name.match(/^(\d{1,2})\s+(?=[A-Za-z؀-ۿ])(.+)$/);
  if (m) return { qty: parseInt(m[1], 10), name: m[2] };
  m = name.match(/^(.+?)\s+[xX×]\s*(\d{1,3})$/);
  if (m) return { qty: parseInt(m[2], 10), name: m[1] };
  // "Latte 2 @ 4.50" -> unit price present before the line total
  m = name.match(/^(.+?)\s+(\d{1,3})\s*[@xX×]\s*\$?(\d+[.,]\d{2})$/);
  if (m) return { name: m[1], qty: parseInt(m[2], 10), unit: parseFloat(m[3].replace(',', '.')) };
  return { name, qty: 1 };
}

const near = (a: number, b: number, tol = 0.051) => Math.abs(a - b) <= tol;

export function parseReceipt(rows: string[]): ParsedReceipt {
  const cur = findCurrency(rows);
  const threeDec = !!cur && ['KWD', 'BHD', 'OMR', 'JOD', 'TND'].includes(cur);
  const decimalPrices = rows.filter((r) => priceAtEnd(r, false, threeDec)).length;
  const allowInt = decimalPrices < 2; // e.g. JPY, IDR, KRW receipts
  const items: ParsedItem[] = [];
  let subtotal: number | null = null;
  let total: number | null = null;
  let tax = 0;
  let taxSeen = false;
  let tip = 0;
  let tipSeen = false;
  let discount = 0;
  let merchant: string | null = null;
  let pendingName: string | null = null;
  let totalIndex = -1;

  rows.forEach((row, idx) => {
    const p = priceAtEnd(row, allowInt, threeDec);
    const rest = p ? p.rest : normalizeDigits(row);
    const label = rest.toLowerCase();

    if (!merchant && idx < 6 && letters(rest) >= 3 && !p && !K_SKIP.test(label) && !/\d{3,}/.test(rest) && !findDate([row])) {
      merchant = cleanName(rest);
      return;
    }
    if (!p) {
      // possible first half of a two-line item ("CHICKEN SANDWICH" / "1 @ 9.99   9.99")
      if (letters(rest) >= 3 && !K_SKIP.test(label) && totalIndex < 0 && merchant) pendingName = cleanName(rest);
      else pendingName = null;
      return;
    }
    if (PERCENT_GUIDE.test(row) && !K_TAX.test(label)) return;

    const isTax = K_TAX.test(label);
    const isTotal = K_TOTAL.test(label);
    if (K_SUBTOTAL.test(label) || (isTotal && /excl|before|without|pre-?tax|قبل|بدون/i.test(label))) {
      subtotal = p.value;
      pendingName = null;
      return;
    }
    if (isTax && !(isTotal && /incl|including|with|after|شامل|بعد|مع/i.test(label))) {
      if (!/incl|included|شامل/i.test(label)) {
        tax += p.value;
        taxSeen = true;
      }
      pendingName = null;
      return;
    }
    if (K_TIP.test(label)) {
      tip += p.value;
      tipSeen = true;
      pendingName = null;
      return;
    }
    if (K_TOTAL.test(label) && !K_SKIP.test(label)) {
      // keep the largest "total" (grand total usually follows item/tax totals)
      if (total === null || p.value >= total) {
        total = p.value;
        totalIndex = idx;
      }
      pendingName = null;
      return;
    }
    if (K_DISCOUNT.test(label) || p.value < 0) {
      if (totalIndex < 0) {
        discount += Math.abs(p.value);
        // attach to last item if it reads like an item-level discount
      }
      pendingName = null;
      return;
    }
    if (K_SKIP.test(label) || totalIndex >= 0 || findDate([row]) || /\d{1,2}:\d{2}/.test(rest)) {
      pendingName = null;
      return;
    }
    let name = cleanName(rest);
    const measureLine = /^[\d.,]+\s*(lb|lbs|kg|g|oz|ea|pc|pcs|x|@)\b|@/i.test(name);
    if (pendingName && (letters(name) < 2 || measureLine)) name = pendingName;
    pendingName = null;
    if (letters(name) < 2) return;
    const q = splitQty(name);
    if (p.value <= 0 || p.value > 100000) return;
    items.push({ name: cleanName(q.name), qty: q.qty, price: p.value });
  });

  const itemsSum = round2(items.reduce((a, i) => a + i.price, 0));
  // If no explicit subtotal, use item sum; if total exists but no tax line, infer tax/fees from the gap later in UI
  const t: number | null = total;
  const balanced =
    t !== null && items.length > 0 && near(itemsSum + tax + tip - discount, t, Math.max(0.051, items.length * 0.011));

  return {
    merchant,
    date: findDate(rows),
    currency: cur,
    items,
    subtotal,
    tax: taxSeen ? round2(tax) : null,
    tip: tipSeen ? round2(tip) : null,
    discount: discount ? round2(discount) : null,
    total,
    balanced,
    rows,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function parseFromLines(lines: OcrLine[]): ParsedReceipt {
  return parseReceipt(buildRows(lines));
}
