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

// USD pegs (fixed; the Swift app converts these through USD too)
const USD_PEGS: Record<string, number> = { SAR: 3.75, AED: 3.6725, JOD: 0.709, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };

// EUR-based fallbacks used until the first successful fetch
const FALLBACK: Record<string, number> = {
  EUR: 1, USD: 1.08, GBP: 0.84, JPY: 162, CAD: 1.48, AUD: 1.64, CHF: 0.94, INR: 92, RUB: 98, KRW: 1480,
  HKD: 8.4, PHP: 62, TRY: 37, UAH: 44, NGN: 1650, ZAR: 19.8, CNY: 7.8, BRL: 6.1, SEK: 11.4, NOK: 11.7,
  DKK: 7.46, PLN: 4.25, CZK: 25, HUF: 395, RON: 4.97, BGN: 1.9558, ISK: 150, NZD: 1.8, SGD: 1.45, THB: 37,
  MYR: 4.8, IDR: 17500, ILS: 4.0, MXN: 20, EGP: 53, MAD: 10.8, KWD: 0.33, TWD: 35, VND: 27500, PKR: 300,
  LKR: 320, NPR: 147, BDT: 130, ARS: 1100, CLP: 1020, COP: 4500, PEN: 4.05, KES: 140, GHS: 16, GEL: 2.95,
  TND: 3.35, LBP: 96000, IQD: 1415,
};

const CACHE_KEY = 'fx_rates_v2';
let rates: Record<string, number> = { ...FALLBACK };
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const onRatesChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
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
