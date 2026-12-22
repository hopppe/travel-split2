import AsyncStorage from '@react-native-async-storage/async-storage';

// Exchange rates: ECB daily reference rates (EUR base), same source as the
// Swift app, with a free no-key CDN feed for currencies the ECB doesn't cover.
// Rates are cached on device so conversions work offline.

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  decimals?: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JD', decimals: 3 },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD', decimals: 3 },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD', decimals: 3 },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', decimals: 3 },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD' },
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'DT', decimals: 3 },
  { code: 'LBP', name: 'Lebanese Pound', symbol: 'L£', decimals: 0 },
  { code: 'IQD', name: 'Iraqi Dinar', symbol: 'IQD', decimals: 0 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'ILS', name: 'Israeli Shekel', symbol: '₪' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: 'CN¥' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'TWD', name: 'Taiwan Dollar', symbol: 'NT$' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', decimals: 0 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', decimals: 0 },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', decimals: 0 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs', decimals: 0 },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs', decimals: 0 },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'Rs' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'ARS', name: 'Argentine Peso', symbol: 'AR$' },
  { code: 'CLP', name: 'Chilean Peso', symbol: 'CL$', decimals: 0 },
  { code: 'COP', name: 'Colombian Peso', symbol: 'CO$', decimals: 0 },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GH₵' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'ISK', name: 'Icelandic Króna', symbol: 'kr', decimals: 0 },
  { code: 'PLN', name: 'Polish Złoty', symbol: 'zł' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', decimals: 0 },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв' },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽' },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴' },
  { code: 'GEL', name: 'Georgian Lari', symbol: '₾' },
];

const byCode = new Map(CURRENCIES.map((c) => [c.code, c]));
export const currencyInfo = (code: string): CurrencyInfo =>
  byCode.get(code) ?? { code, name: code, symbol: code };
export const currencyDecimals = (code: string) => byCode.get(code)?.decimals ?? 2;

/** Balances this small are rounding leftovers, not debts: 0.01 for most currencies, 1 yen, 0.001 dinar. */
export const settleEps = (code: string) => Math.pow(10, -currencyDecimals(code));
export const isSettled = (v: number, code: string) => Math.abs(v) <= settleEps(code) * 1.0001;
export const isSupported = (code: string | null | undefined): code is string => !!code && byCode.has(code);

// USD pegs (fixed; the Swift app converts these through USD too)
const USD_PEGS: Record<string, number> = { SAR: 3.75, AED: 3.6725, JOD: 0.709, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };

// EUR-based fallbacks used until the first successful fetch (snapshot of live rates, 2026-12-16).
const FALLBACK: Record<string, number> = {
  EUR: 1, USD: 1.07, GBP: 0.8388, SAR: 4.038, AED: 3.954, JOD: 0.7634, QAR: 3.919, KWD: 0.3359, BHD: 0.4049,
  OMR: 0.4144, EGP: 58.4, MAD: 11.06, TND: 3.327, LBP: 96650, IQD: 1633, TRY: 54.89, ILS: 3.617, CAD: 1.546,
  AUD: 1.672, NZD: 2.006, CHF: 0.9326, JPY: 173.4, CNY: 7.184, HKD: 8.386, TWD: 35.64, KRW: 1447, SGD: 1.394,
  MYR: 4.475, THB: 36.38, IDR: 19708, PHP: 68.54, VND: 28057, INR: 98.58, PKR: 297.8, LKR: 359.0, NPR: 158.5,
  BDT: 134.6, MXN: 21.26, BRL: 6.159, ARS: 1751, CLP: 1099, COP: 3775, PEN: 3.745, ZAR: 18.92, NGN: 1485, KES: 140.3,
  GHS: 12.85, SEK: 11.37, NOK: 10.84, DKK: 7.476, ISK: 136.6, PLN: 4.468, CZK: 24.52, HUF: 367.5, RON: 5.347,
  BGN: 1.956, RUB: 89.44, UAH: 48.82, GEL: 2.784,
};

const CACHE_KEY = 'fx_rates_v2';
let rates: Record<string, number> = { ...FALLBACK };
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const onRatesChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export async function loadRates() {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      rates = { ...FALLBACK, ...parsed.rates };
      fetchedAt = parsed.at ?? 0;
    }
  } catch (e) {
    console.warn('[fx] cache read failed', e);
  }
  if (Date.now() - fetchedAt > 12 * 3600e3) refreshRates();
}

export function refreshRates(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    const next: Record<string, number> = {};
    try {
      const res = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml');
      const xml = await res.text();
      for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) next[m[1]] = parseFloat(m[2]);
    } catch (e) {
      console.warn('[fx] ECB fetch failed', e);
    }
    try {
      const res = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json');
      const json = await res.json();
      for (const [k, v] of Object.entries<number>(json.eur ?? {})) {
        const code = k.toUpperCase();
        if (code.length === 3 && !(code in next) && byCode.has(code) && v > 0) next[code] = v;
      }
    } catch (e) {
      console.warn('[fx] secondary fetch failed', e);
    }
    if (Object.keys(next).length > 5) {
      next.EUR = 1;
      rates = { ...FALLBACK, ...next };
      fetchedAt = Date.now();
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ rates: next, at: fetchedAt })).catch(() => {});
      listeners.forEach((l) => l());
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export const ratesUpdatedAt = () => fetchedAt;

/** Units of `code` per 1 EUR, honoring USD pegs. */
function perEur(code: string): number | null {
  if (code === 'EUR') return 1;
  if (USD_PEGS[code] && rates.USD) return USD_PEGS[code] * rates.USD;
  return rates[code] ?? null;
}

export function convert(amount: number, from: string, to: string): number {
  if (!amount || from === to) return amount;
  const f = perEur(from);
  const t = perEur(to);
  if (!f || !t) return amount;
  return (amount / f) * t;
}

export const rate = (from: string, to: string) => convert(1, from, to);

/** Rate for display and editing: 4 significant digits below 1, 4 decimals up to 100, 2 above. */
export function formatRate(r: number): string {
  if (!isFinite(r) || r <= 0) return '';
  if (r < 1) return String(Number(r.toPrecision(4)));
  return r < 100 ? r.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : r.toFixed(2);
}
