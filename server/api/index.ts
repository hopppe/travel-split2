// EquiSplit API. One function; vercel.json rewrites /api/<path> here as ?__path=<path>.
import { waitUntil } from '@vercel/functions';

import {
  type User,
  checkPassword,
  createSession,
  getUser,
  hashPassword,
  newUserId,
  optionalUser,
  requireUser,
  revokeSession,
  sha256,
  validEmail,
  validPassword,
} from '../lib/auth.js';
import { sql } from '../lib/db.js';
import { firebasePasswordSignIn, firestoreTripsFor, verifyIdToken } from '../lib/firebase.js';
import { deleteGroup, groupByCode, groupById, importLegacy, listGroups, moveUserGroups, releaseUserGroups, renameInGroups, saveGroup } from '../lib/groups.js';
import { ApiError, body, json, optStr, str } from '../lib/http.js';
import { renderJoinPage } from '../lib/joinPage.js';
import { mailReady, resetEmail, sendMail } from '../lib/mail.js';
import { notifyChange, sendReminder } from '../lib/push.js';
import { userIdOf } from '../lib/rules.js';
import { type Provider, appleRefreshToken, appleRevoke, verifySocial } from '../lib/social.js';
import { randomBytes } from 'node:crypto';

type Handler = (req: Request, params: string[]) => Promise<Response>;

const routes: [string, RegExp, Handler][] = [
  ['POST', /^auth\/guest$/, guest],
  ['POST', /^auth\/firebase$/, firebase],
  ['POST', /^auth\/register$/, register],
  ['POST', /^auth\/login$/, login],
  ['POST', /^auth\/social$/, social],
  ['POST', /^auth\/reset$/, reset],
  ['POST', /^auth\/reset\/confirm$/, resetConfirm],
  ['POST', /^auth\/logout$/, logout],
  ['GET', /^me$/, me],
  ['PATCH', /^me$/, updateMe],
  ['DELETE', /^me$/, deleteMe],
  ['POST', /^push-token$/, savePushToken],
  ['DELETE', /^push-token$/, removePushToken],
  ['GET', /^groups$/, groups],
  ['GET', /^groups\/([\w-]{1,80})$/, group],
  ['PUT', /^groups\/([\w-]{1,80})$/, putGroup],
  ['DELETE', /^groups\/([\w-]{1,80})$/, removeGroup],
  ['POST', /^groups\/([\w-]{1,80})\/remind$/, remind],
  ['GET', /^invites\/([\w-]{1,80})$/, invite],
  ['GET', /^join\/([\w-]{1,80})$/, joinPage],
  ['GET', /^health$/, async () => json({ ok: true })],
];

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = (url.searchParams.get('__path') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/\/+$/, '');
  try {
    for (const [method, re, fn] of routes) {
      const m = path.match(re);
      if (m && method === req.method) return await fn(req, m.slice(1));
    }
    throw new ApiError(404, 'no_route');
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.code, ...e.extra }, e.status);
    console.error('[api] error', req.method, path, e);
    return json({ error: 'server' }, 500);
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

// ---------- auth ----------

const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email, language: u.language, notifications: u.notifications, isGuest: !u.provider, provider: u.provider });

async function session(userId: string, extra: Record<string, unknown> = {}) {
  const token = await createSession(userId);
  const user = (await getUser(userId))!;
  return json({ token, user: publicUser(user), ...extra });
}

async function guest(req: Request) {
  const b = await body(req);
  const id = newUserId();
  await sql`insert into users (id, name, language) values (${id}, ${optStr(b.name, 'name', 60) ?? ''}, ${b.language === 'ar' ? 'ar' : 'en'})`;
  return session(id);
}

/** 1.x users: prove the Firebase identity, keep the same id, and bring their groups over. Also re-syncs. */
async function firebase(req: Request) {
  const b = await body(req);
  const fb = await verifyIdToken(str(b.idToken, 'idToken', 4000));
  const current = await optionalUser(req);
  if (current && current.id !== fb.uid) {
    const row = await sql`select firebase_uid from users where id = ${current.id}`;
    if (row[0]?.firebase_uid !== fb.uid) throw new ApiError(403, 'forbidden');
  }
  const existing = await sql`select id from users where firebase_uid = ${fb.uid} or id = ${fb.uid} limit 1`;
  let id: string = existing[0]?.id;
  if (!id) {
    id = fb.uid;
    const emailFree = fb.email ? !(await sql`select 1 from users where email = ${fb.email}`).length : false;
    await sql`insert into users (id, name, email, firebase_uid, language)
              values (${id}, ${optStr(b.name, 'name', 60) ?? ''}, ${emailFree ? fb.email : null}, ${fb.uid}, ${b.language === 'ar' ? 'ar' : 'en'})`;
  }
  const imported = await importLegacy(await firestoreTripsFor(fb.uid, b.idToken));
  if (current) return json({ imported });
  return session(id, { imported });
}

async function register(req: Request) {
  const user = await requireUser(req);
  const b = await body(req);
  const email = validEmail(b.email);
  const hash = await hashPassword(validPassword(b.password));
  const taken = await sql`select id from users where email = ${email} and id <> ${user.id}`;
  if (taken.length) throw new ApiError(409, 'email_in_use');
  await sql`update users set email = ${email}, password_hash = ${hash}, updated_at = now() where id = ${user.id}`;
  return json({ user: publicUser((await getUser(user.id))!) });
}

async function login(req: Request) {
  const b = await body(req);
  const email = validEmail(b.email);
  const password = validPassword(b.password);
  const current = await optionalUser(req);
  const rows = await sql`select id, password_hash, firebase_uid from users where email = ${email}`;
  let targetId: string | null = null;
  if (rows[0]?.password_hash && (await checkPassword(password, rows[0].password_hash))) targetId = rows[0].id;
  if (!targetId && (!rows.length || rows[0].firebase_uid)) {
    // Account from the 1.x app (or password reset there): Firebase still holds the password.
    const fb = await firebasePasswordSignIn(email, password);
    if (fb) {
      const byUid = await sql`select id from users where firebase_uid = ${fb.uid} or id = ${fb.uid} limit 1`;
      targetId = byUid[0]?.id ?? rows[0]?.id ?? null;
      const hash = await hashPassword(password);
      if (!targetId) {
        targetId = fb.uid;
        await sql`insert into users (id, email, password_hash, firebase_uid) values (${targetId}, ${email}, ${hash}, ${fb.uid})`;
      } else {
        await sql`update users set email = coalesce(email, ${email}), password_hash = ${hash}, firebase_uid = coalesce(firebase_uid, ${fb.uid}) where id = ${targetId}`;
      }
      await importLegacy(await firestoreTripsFor(fb.uid, fb.idToken));
    }
  }
  if (!targetId) throw new ApiError(401, 'wrong_password');
  // Groups made as a guest on this phone move to the account.
  if (current && current.id !== targetId && !current.provider) {
    await moveUserGroups(current.id, targetId);
    await sql`delete from users where id = ${current.id}`;
  }
  return session(targetId);
}

/**
 * Sign in with Apple or Google. Finds the account by provider id, else by verified email
 * (links it), else upgrades the current guest, else creates an account. Guest groups on
 * this phone move to the account, as with email sign-in.
 */
async function social(req: Request) {
  const b = await body(req);
  const provider: Provider = b.provider === 'apple' ? 'apple' : b.provider === 'google' ? 'google' : (() => { throw new ApiError(400, 'invalid_field', { field: 'provider' }); })();
  const id = await verifySocial(provider, str(b.token, 'token', 8000));
  const name = optStr(b.name, 'name', 60) ?? id.name ?? undefined;
  const current = await optionalUser(req);
  const apple = provider === 'apple' ? id.sub : null;
  const google = provider === 'google' ? id.sub : null;
  const emailFree = async () => (id.email ? !(await sql`select 1 from users where email = ${id.email}`).length : false);

  let targetId: string | null = (await sql`select id from users where apple_sub = ${apple} or google_sub = ${google}`)[0]?.id ?? null;
  let linkedByEmail = false;
  if (!targetId && id.email) {
    targetId = (await sql`select id from users where email = ${id.email}`)[0]?.id ?? null;
    linkedByEmail = !!targetId;
  }
  if (!targetId && current && !current.provider) targetId = current.id; // guest on this phone becomes the account
  if (targetId) {
    if (linkedByEmail) {
      // The address on an email + password account was never confirmed, so someone else may have set it up.
      // The provider has now confirmed who owns it: drop that password and its sign-ins.
      // (Accounts from the 1.x app keep theirs in Firebase and are left alone.)
      const dropped = await sql`update users set password_hash = null where id = ${targetId} and password_hash is not null and firebase_uid is null returning id`;
      if (dropped.length && targetId !== current?.id) await sql`delete from sessions where user_id = ${targetId}`;
    }
    const email = (await emailFree()) ? id.email : null;
    await sql`update users set
        apple_sub = coalesce(apple_sub, ${apple}), google_sub = coalesce(google_sub, ${google}),
        email = coalesce(email, ${email}), updated_at = now()
      where id = ${targetId}`;
  } else {
    targetId = newUserId();
    const email = (await emailFree()) ? id.email : null;
    await sql`insert into users (id, name, email, apple_sub, google_sub, language)
              values (${targetId}, ${name ?? ''}, ${email}, ${apple}, ${google}, ${b.language === 'ar' ? 'ar' : 'en'})`;
  }
  if (provider === 'apple' && typeof b.code === 'string' && b.code.length < 2000) {
    const refresh = await appleRefreshToken(b.code);
    if (refresh) await sql`update users set apple_refresh_token = ${refresh} where id = ${targetId}`;
  }
  const u = (await getUser(targetId))!;
  if (name && !u.name) {
    await sql`update users set name = ${name} where id = ${targetId}`;
    await renameInGroups(targetId, name);
  }
  // Groups made as a guest on this phone move to the account.
  if (current && current.id !== targetId && !current.provider) {
    await moveUserGroups(current.id, targetId);
    await sql`delete from users where id = ${current.id}`;
  }
  return session(targetId);
}

async function reset(req: Request) {
  const b = await body(req);
  const email = validEmail(b.email);
  const rows = await sql`select id, password_hash, firebase_uid, language from users where email = ${email}`;
  const u = rows[0];
  // Accounts with an EquiSplit password get our own reset link.
  if (u?.password_hash && mailReady()) {
    const recent = await sql`select 1 from password_resets where user_id = ${u.id} and created_at > now() - interval '1 minute'`;
    if (!recent.length) {
      const token = randomBytes(32).toString('base64url');
      await sql`delete from password_resets where user_id = ${u.id} or expires_at < now()`;
      await sql`insert into password_resets (token_hash, user_id, expires_at) values (${sha256(token)}, ${u.id}, now() + interval '1 hour')`;
      const origin = process.env.PUBLIC_URL ?? new URL(req.url).origin;
      const m = resetEmail(`${origin}/reset?t=${token}`, u.language === 'ar' ? 'ar' : 'en');
      await sendMail(email, m.subject, m.html, m.text);
    }
    return json({ ok: true });
  }
  // 1.x accounts (password still only in Firebase) and unknown emails: Firebase's reset email.
  const key = process.env.FIREBASE_API_KEY;
  if ((!u || u.firebase_uid) && key) {
    await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${key}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
    }).catch((e) => console.warn('[reset] firebase failed', e));
    return json({ ok: true });
  }
  if (!u) return json({ ok: true }); // don't reveal which emails have accounts
  throw new ApiError(501, 'reset_unavailable');
}

async function resetConfirm(req: Request) {
  const b = await body(req);
  const token = str(b.token, 'token', 100);
  const password = validPassword(b.password);
  const rows = await sql`delete from password_resets where token_hash = ${sha256(token)} and expires_at > now() returning user_id`;
  if (!rows.length) throw new ApiError(400, 'reset_expired');
  const userId = rows[0].user_id;
  await sql`update users set password_hash = ${await hashPassword(password)} where id = ${userId}`;
  await sql`delete from sessions where user_id = ${userId}`; // sign out other devices
  return json({ ok: true });
}

async function logout(req: Request) {
  await revokeSession(req);
  return json({ ok: true });
}

// ---------- me ----------

async function me(req: Request) {
  return json({ user: publicUser(await requireUser(req)) });
}

async function updateMe(req: Request) {
  const user = await requireUser(req);
  const b = await body(req);
  const name = optStr(b.name, 'name', 60);
  const language = b.language === 'ar' || b.language === 'en' ? b.language : undefined;
  const notifications = typeof b.notifications === 'boolean' ? b.notifications : undefined;
  await sql`update users set
      name = coalesce(${name ?? null}, name),
      language = coalesce(${language ?? null}, language),
      notifications = coalesce(${notifications ?? null}, notifications),
      updated_at = now()
    where id = ${user.id}`;
  if (name && name !== user.name) await renameInGroups(user.id, name);
  return json({ user: publicUser((await getUser(user.id))!) });
}

async function deleteMe(req: Request) {
  const user = await requireUser(req);
  const apple = await sql`select apple_refresh_token from users where id = ${user.id}`;
  await releaseUserGroups(user.id);
  await sql`delete from users where id = ${user.id}`;
  if (apple[0]?.apple_refresh_token) waitUntil(appleRevoke(apple[0].apple_refresh_token));
  return json({ ok: true });
}

async function savePushToken(req: Request) {
  const user = await requireUser(req);
  const b = await body(req);
  const token = str(b.token, 'token', 300);
  if (!/^Expo(nent)?PushToken\[.+\]$/.test(token)) throw new ApiError(400, 'invalid_field', { field: 'token' });
  const platform = b.platform === 'android' ? 'android' : 'ios';
  await sql`insert into push_tokens (token, user_id, platform) values (${token}, ${user.id}, ${platform})
            on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now()`;
  return json({ ok: true });
}

async function removePushToken(req: Request) {
  const user = await requireUser(req);
  const b = await body(req);
  await sql`delete from push_tokens where token = ${str(b.token, 'token', 300)} and user_id = ${user.id}`;
  return json({ ok: true });
}

// ---------- groups ----------

async function groups(req: Request) {
  const user = await requireUser(req);
  return json(await listGroups(user.id, new URL(req.url).searchParams.get('since') ?? undefined));
}

async function group(req: Request, [id]: string[]) {
  const user = await requireUser(req);
  return json({ group: await groupById(user.id, id) });
}

async function putGroup(req: Request, [id]: string[]) {
  const user = await requireUser(req);
  const b = await body(req);
  const baseVersion = Number.isInteger(b.baseVersion) ? b.baseVersion : -1;
  const saved = await saveGroup(user.id, id, b.group, baseVersion, Number(b.schema) || 1);
  waitUntil(notifyChange(saved.before, saved.after, user.id).catch((e) => console.error('[push] notify failed', e)));
  return json({ version: saved.version, group: { ...saved.after, _version: saved.version } });
}

async function removeGroup(req: Request, [id]: string[]) {
  const user = await requireUser(req);
  await deleteGroup(user.id, id);
  return json({ ok: true });
}

async function remind(req: Request, [id]: string[]) {
  const user = await requireUser(req);
  const b = await body(req);
  const toId = str(b.to, 'to', 200);
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) throw new ApiError(400, 'invalid_amount');
  const group = await groupById(user.id, id);
  const members: any[] = group.participants ?? [];
  const me = members.find((m) => userIdOf(m) === user.id);
  if (!me) throw new ApiError(403, 'forbidden');
  const target = members.find((m) => m.id === toId);
  const targetUser = userIdOf(target);
  if (!target || !targetUser) throw new ApiError(400, 'not_on_app');
  if (targetUser === user.id) throw new ApiError(400, 'invalid');
  const fresh = await sql`
    insert into reminders (group_id, from_user, to_user) values (${id}, ${user.id}, ${targetUser})
    on conflict (group_id, from_user, to_user) do update set sent_at = now()
      where reminders.sent_at < now() - interval '12 hours'
    returning 1`;
  if (!fresh.length) throw new ApiError(429, 'too_soon');
  const delivered = await sendReminder(group, { id: user.id, name: me.name || user.name }, target, amount);
  if (!delivered) await sql`delete from reminders where group_id = ${id} and from_user = ${user.id} and to_user = ${targetUser}`;
  return json({ ok: true, delivered: delivered > 0 });
}

/** The web page behind an invite link. Shows only the group's name, icon and size: no people, no money. */
async function joinPage(req: Request, [code]: string[]) {
  const g = await groupByCode(code).catch((e) => {
    console.error('[join] lookup failed', e);
    return undefined; // still show the page with the code
  });
  const lang = /^\s*ar\b/i.test(req.headers.get('accept-language') ?? '') ? 'ar' : 'en';
  const html = renderJoinPage({ code, lang, missing: g === null, group: g ? { name: String(g.name ?? ''), emoji: String(g.emoji ?? ''), members: (g.participants ?? []).length } : null });
  return new Response(html, { status: g === null ? 404 : 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', vary: 'accept-language' } });
}

async function invite(req: Request, [code]: string[]) {
  await requireUser(req);
  const g = await groupByCode(code);
  if (!g) throw new ApiError(404, 'invalid_code');
  return json({ group: g });
}
