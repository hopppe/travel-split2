// Sign in with Apple and Google: verify the identity token the app got from the
// platform's own sign-in sheet (public keys, no shared secret needed).
// Apple token revocation on account deletion (App Store guideline 5.1.1(v)) runs
// when the Sign in with Apple key is configured (APPLE_SIWA_KEY_ID, APPLE_SIWA_PRIVATE_KEY).
import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify } from 'jose';

import { ApiError } from './http.js';

export type Provider = 'apple' | 'google';

export interface SocialIdentity {
  provider: Provider;
  sub: string;
  email: string | null; // only when the provider says it is verified
  name: string | null;
}

const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

const list = (v: string | undefined, fallback: string[]) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : fallback);
const appleAudiences = () => list(process.env.APPLE_AUDIENCES, ['com.ingenuitylabsllc.freesplitapp']);
const googleAudiences = () => list(process.env.GOOGLE_CLIENT_IDS, []);

const verified = (v: unknown) => v === true || v === 'true';

export async function verifySocial(provider: Provider, token: string): Promise<SocialIdentity> {
  try {
    if (provider === 'apple') {
      const { payload } = await jwtVerify(token, APPLE_JWKS, { issuer: 'https://appleid.apple.com', audience: appleAudiences() });
      const sub = String(payload.sub ?? '');
      if (!sub) throw new Error('no sub');
      const email = typeof payload.email === 'string' && verified(payload.email_verified) ? payload.email.toLowerCase() : null;
      return { provider, sub, email, name: null };
    }
    const aud = googleAudiences();
    if (!aud.length) throw new Error('GOOGLE_CLIENT_IDS not set');
    const { payload } = await jwtVerify(token, GOOGLE_JWKS, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: aud });
    const sub = String(payload.sub ?? '');
    if (!sub) throw new Error('no sub');
    const email = typeof payload.email === 'string' && verified(payload.email_verified) ? payload.email.toLowerCase() : null;
    const name = typeof payload.given_name === 'string' ? payload.given_name : typeof payload.name === 'string' ? payload.name : null;
    return { provider, sub, email, name };
  } catch (e) {
    console.warn(`[${provider}] token rejected`, (e as Error).message);
    throw new ApiError(401, 'social_token');
  }
}

// ---------- Apple token revocation ----------

const TEAM_ID = process.env.APPLE_TEAM_ID ?? 'AJ4TDM8U35';
const CLIENT_ID = process.env.APPLE_CLIENT_ID ?? 'com.ingenuitylabsllc.freesplitapp';

const appleRevokeReady = () => !!(process.env.APPLE_SIWA_KEY_ID && process.env.APPLE_SIWA_PRIVATE_KEY);

async function appleClientSecret(): Promise<string> {
  const key = await importPKCS8(process.env.APPLE_SIWA_PRIVATE_KEY!.replace(/\\n/g, '\n'), 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: process.env.APPLE_SIWA_KEY_ID! })
    .setIssuer(TEAM_ID)
    .setIssuedAt()
    .setExpirationTime('5m')
    .setAudience('https://appleid.apple.com')
    .setSubject(CLIENT_ID)
    .sign(key);
}

/** Trade the one-time authorization code for a refresh token we can revoke later. */
export async function appleRefreshToken(code: string): Promise<string | null> {
  if (!appleRevokeReady()) return null;
  try {
    const r = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: await appleClientSecret(), code, grant_type: 'authorization_code' }),
    });
    if (!r.ok) {
      console.warn('[apple] code exchange failed', r.status, await r.text());
      return null;
    }
    const j = (await r.json()) as { refresh_token?: string };
    return j.refresh_token ?? null;
  } catch (e) {
    console.warn('[apple] code exchange error', e);
    return null;
  }
}

export async function appleRevoke(refreshToken: string) {
  if (!appleRevokeReady()) return;
  try {
    const r = await fetch('https://appleid.apple.com/auth/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: await appleClientSecret(), token: refreshToken, token_type_hint: 'refresh_token' }),
    });
    if (!r.ok) console.warn('[apple] revoke failed', r.status, await r.text());
  } catch (e) {
    console.warn('[apple] revoke error', e);
  }
}
