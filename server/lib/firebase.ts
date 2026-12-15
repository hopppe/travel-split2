// Read-only bridge to the 1.x Firebase backend, used to bring existing users and
// their groups over. Needs no admin credentials: it acts with the user's own
// Firebase ID token, so Firestore's security rules still apply.
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { ApiError } from './http.js';

const PROJECT = process.env.FIREBASE_PROJECT_ID ?? 'travel-split-b16a0';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
  anonymous: boolean;
}

export async function verifyIdToken(idToken: string): Promise<FirebaseIdentity> {
  try {
    const { payload } = await jwtVerify(idToken, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT}`,
      audience: PROJECT,
    });
    const uid = String(payload.sub ?? '');
    if (!uid) throw new Error('no sub');
    const fb = (payload.firebase ?? {}) as { sign_in_provider?: string };
    return { uid, email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null, anonymous: fb.sign_in_provider === 'anonymous' };
  } catch (e) {
    console.warn('[firebase] token rejected', (e as Error).message);
    throw new ApiError(401, 'firebase_token');
  }
}

/** Email + password check against Firebase Auth (accounts created in 1.x). */
export async function firebasePasswordSignIn(email: string, password: string): Promise<{ uid: string; idToken: string } | null> {
  const key = process.env.FIREBASE_API_KEY;
  if (!key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!r.ok) return null; // wrong password / no such user / disabled
  const j = (await r.json()) as { localId?: string; idToken?: string };
  return j.localId && j.idToken ? { uid: j.localId, idToken: j.idToken } : null;
}

/** Every 1.x group the Firebase user belongs to, as plain JSON docs. */
export async function firestoreTripsFor(uid: string, idToken: string): Promise<Record<string, any>[]> {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'trips' }],
        where: { fieldFilter: { field: { fieldPath: 'participantIds' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } } },
      },
    }),
  });
  if (!r.ok) {
    console.warn('[firebase] firestore query failed', r.status, (await r.text()).slice(0, 300));
    throw new ApiError(502, 'import_failed');
  }
  const rows = (await r.json()) as { document?: { name: string; fields?: Record<string, any> } }[];
  return rows
    .filter((x) => x.document)
    .map((x) => {
      const doc = decodeFields(x.document!.fields ?? {});
      doc.id = doc.id || x.document!.name.split('/').pop();
      return doc;
    });
}

function decodeFields(fields: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

function decodeValue(v: any): any {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue; // ISO string; the apps parse it
  if ('stringValue' in v) return v.stringValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields ?? {});
  return null;
}
