import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { sql } from './db.js';
import { ApiError } from './http.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newUserId = () => randomUUID();

export interface User {
  id: string;
  name: string;
  email: string | null;
  language: string;
  notifications: boolean;
  has_password: boolean;
  provider: 'apple' | 'google' | 'email' | null;
}

/** Issue a session token for a user. Only the hash is stored. */
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await sql`insert into sessions (token_hash, user_id) values (${sha256(token)}, ${userId})`;
  return token;
}

export async function revokeSession(req: Request) {
  const token = bearer(req);
  if (token) await sql`delete from sessions where token_hash = ${sha256(token)}`;
}

const bearer = (req: Request) => {
  const h = req.headers.get('authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
};

/** The signed-in user, or null. */
export async function optionalUser(req: Request): Promise<User | null> {
  const token = bearer(req);
  if (!token) return null;
  const rows = await sql`
    update sessions set last_used_at = now()
    where token_hash = ${sha256(token)}
    returning user_id`;
  if (!rows.length) return null;
  return getUser(rows[0].user_id);
}

export async function requireUser(req: Request): Promise<User> {
  const u = await optionalUser(req);
  if (!u) throw new ApiError(401, 'auth');
  return u;
}

export async function getUser(id: string): Promise<User | null> {
  const rows = await sql`
    select id, name, email, language, notifications, password_hash is not null as has_password,
      case when apple_sub is not null then 'apple' when google_sub is not null then 'google' when email is not null then 'email' end as provider
    from users where id = ${id}`;
  return (rows[0] as User) ?? null;
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, s, k] = stored.split('$');
  if (alg !== 'scrypt' || !s || !k) return false;
  const want = Buffer.from(k, 'base64');
  const got = await scrypt(pw, Buffer.from(s, 'base64'), want.length);
  return timingSafeEqual(want, got);
}

export function validPassword(pw: unknown): string {
  if (typeof pw !== 'string' || pw.length < 6 || pw.length > 200) throw new ApiError(400, 'weak_password');
  return pw;
}

export function validEmail(v: unknown): string {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new ApiError(400, 'invalid_email');
  return e;
}
