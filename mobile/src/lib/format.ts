import { currencyDecimals, currencyInfo } from './currency';

const nfCache = new Map<string, Intl.NumberFormat>();

function nf(decimals: number) {
  const key = String(decimals);
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    nfCache.set(key, f);
  }
  return f;
}

/** "$12.50", "SAR 40.00", "€3.20". Latin digits in both languages. */
export function money(amount: number, code: string, opts?: { sign?: boolean; abs?: boolean }) {
  const info = currencyInfo(code);
  const d = currencyDecimals(code);
  const v = opts?.abs ? Math.abs(amount) : amount;
  const body = nf(d).format(Math.abs(v));
  const sym = info.symbol;
  const prefix = sym.length <= 2 || /[^A-Za-z]/.test(sym) ? sym : `${sym} `;
  const sign = v < 0 ? '-' : opts?.sign && v > 0 ? '+' : '';
  // LTR isolate keeps "$90.50" intact inside Arabic (RTL) sentences.
  return `\u2066${sign}${prefix}${body}\u2069`;
}

export const plain = (amount: number, code: string) => nf(currencyDecimals(code)).format(amount);

/** Keep only characters a number can contain (Latin/Arabic/Persian digits and separators). */
export function cleanAmountInput(input: string): string {
  return input.replace(/[^\d٠-٩۰-۹.,٫٬]/g, '');
}

/**
 * Parse user-entered amounts: Arabic-Indic digits, comma decimals, thousands separators.
 * "1,250" is 1250, except in currencies with 3 decimals (pass `decimals`), where it is 1.250.
 */
export function parseAmount(input: string, decimals = 2): number {
  if (!input) return 0;
  let s = input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[٬\s]/g, '')
    .replace(/[^\d.,-]/g, '');
  const dots = s.split('.').length - 1;
  const commas = s.split(',').length - 1;
  if (dots && commas) {
    // Both used: the last one is the decimal separator.
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (dots > 1) s = s.replace(/\./g, '');
  else if (commas > 1) s = s.replace(/,/g, '');
  else if (commas === 1) {
    const after = s.length - s.indexOf(',') - 1;
    const thousands = after === 3 && decimals !== 3 && !/^-?0?,/.test(s);
    s = s.replace(',', thousands ? '' : '.');
  }
  const v = parseFloat(s);
  return isFinite(v) ? v : 0;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const a = Array.from(parts[0])[0] ?? '';
  const b = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? '') : '';
  return (a + b).toUpperCase();
}

export function shortDate(d: Date, lang: string) {
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { month: 'short', day: 'numeric' });
  } catch {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
}

export function longDate(d: Date, lang: string) {
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', {
      weekday: 'short',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return d.toDateString();
  }
}

export function monthKey(d: Date, lang: string) {
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { month: 'long', year: 'numeric' });
  } catch {
    return `${d.getFullYear()}-${d.getMonth() + 1}`;
  }
}

export function monthShort(d: Date, lang: string) {
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { month: 'short' });
  } catch {
    return String(d.getMonth() + 1);
  }
}
