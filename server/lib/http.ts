/** Error with a stable code the app maps to a translated message. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const MAX_BODY = 1_000_000;

export async function body<T = any>(req: Request): Promise<T> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new ApiError(413, 'too_large');
  if (!text) return {} as T;
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v as T;
  } catch {
    throw new ApiError(400, 'bad_json');
  }
}

export function str(v: unknown, field: string, max = 200): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new ApiError(400, 'invalid_field', { field });
  return v.trim();
}

export function optStr(v: unknown, field: string, max = 200): string | undefined {
  if (v == null || v === '') return undefined;
  return str(v, field, max);
}
