import type { PoolClient } from '@neondatabase/serverless';

import { sql, tx } from './db.js';
import { ApiError } from './http.js';
import { type Doc, isJoinOnly, isMember, keepNewFields, mergeLegacy, moveIdentity, normalize, participantIds, releaseUser } from './rules.js';

export interface Saved {
  before: Doc | null;
  after: Doc | null;
  version: number;
}

const out = (r: any) => ({ ...r.doc, id: r.id, _version: r.version, _updatedAt: new Date(r.updated_at).toISOString() });

/** The user's groups. With `since`, only docs changed after it; `ids` always lists every group so removals show. */
export async function listGroups(userId: string, since?: string) {
  const sinceDate = since && !isNaN(Date.parse(since)) ? new Date(since) : null;
  const rows = sinceDate
    ? await sql`select g.id, g.doc, g.version, g.updated_at from groups g join group_users gu on gu.group_id = g.id
               where gu.user_id = ${userId} and g.updated_at > ${sinceDate}`
    : await sql`select g.id, g.doc, g.version, g.updated_at from groups g join group_users gu on gu.group_id = g.id
               where gu.user_id = ${userId}`;
  const ids = (await sql`select group_id from group_users where user_id = ${userId}`).map((r) => r.group_id as string);
  const [{ now }] = await sql`select now() as now`;
  return { groups: rows.map(out), ids, serverTime: new Date(now).toISOString() };
}

export async function groupByCode(code: string) {
  const rows = await sql`select id, doc, version, updated_at from groups where lower(invite_code) = lower(${code.trim()}) limit 1`;
  return rows.length ? out(rows[0]) : null;
}

export async function groupById(userId: string, id: string) {
  const rows = await sql`select id, doc, version, updated_at from groups where id = ${id}`;
  if (!rows.length) throw new ApiError(404, 'not_found');
  // Reading by id is for members; anyone else needs the invite code.
  if (!isMember(rows[0].doc, userId)) throw new ApiError(403, 'forbidden');
  return out(rows[0]);
}

async function writeMembers(c: PoolClient, id: string, doc: Doc) {
  await c.query('delete from group_users where group_id = $1', [id]);
  await c.query('insert into group_users (group_id, user_id) select $1, unnest($2::text[]) on conflict do nothing', [id, participantIds(doc.participants)]);
}

async function inviteCodeTaken(c: PoolClient, code: string, id: string) {
  const r = await c.query('select 1 from groups where lower(invite_code) = lower($1) and id <> $2', [code, id]);
  return r.rowCount! > 0;
}

/** Create or update a group with optimistic concurrency (`baseVersion` 0 = create). */
export async function saveGroup(userId: string, id: string, rawDoc: unknown, baseVersion: number, schema = 1): Promise<Saved> {
  const incoming = normalize(rawDoc, id);
  return tx(async (c) => {
    const cur = await c.query('select doc, version from groups where id = $1 for update', [id]);
    const doc = cur.rowCount && schema < 2 ? keepNewFields(cur.rows[0].doc, incoming) : incoming;
    if (!cur.rowCount) {
      if (baseVersion !== 0) throw new ApiError(404, 'not_found');
      if (!isMember(doc, userId)) throw new ApiError(403, 'forbidden');
      if (await inviteCodeTaken(c, doc.inviteCode, id)) throw new ApiError(409, 'invite_code_taken');
      await c.query('insert into groups (id, doc, version, invite_code) values ($1, $2, 1, $3)', [id, doc, doc.inviteCode]);
      await writeMembers(c, id, doc);
      return { before: null, after: doc, version: 1 };
    }
    const before: Doc = cur.rows[0].doc;
    const version: number = cur.rows[0].version;
    if (baseVersion !== version) throw new ApiError(409, 'conflict', { group: { ...before, id, _version: version } });
    if (!isMember(before, userId) && !isJoinOnly(before, doc, userId)) throw new ApiError(403, 'forbidden');
    if (doc.inviteCode !== before.inviteCode && (await inviteCodeTaken(c, doc.inviteCode, id))) throw new ApiError(409, 'invite_code_taken');
    await c.query('update groups set doc = $2, version = version + 1, invite_code = $3, updated_at = now() where id = $1', [id, doc, doc.inviteCode]);
    await writeMembers(c, id, doc);
    return { before, after: doc, version: version + 1 };
  });
}

export async function deleteGroup(userId: string, id: string) {
  await tx(async (c) => {
    const cur = await c.query('select doc from groups where id = $1 for update', [id]);
    if (!cur.rowCount) return;
    if (!isMember(cur.rows[0].doc, userId)) throw new ApiError(403, 'forbidden');
    await c.query('delete from groups where id = $1', [id]);
  });
}

/** Apply `fn` to every group the user is in (server-side account operations). */
async function forEachGroup(userId: string, fn: (d: Doc) => Doc | null) {
  const ids = (await sql`select group_id from group_users where user_id = ${userId}`).map((r) => r.group_id as string);
  for (const id of ids) {
    await tx(async (c) => {
      const cur = await c.query('select doc from groups where id = $1 for update', [id]);
      if (!cur.rowCount) return;
      const next = fn(cur.rows[0].doc);
      if (next === null) {
        await c.query('delete from groups where id = $1', [id]);
        return;
      }
      await c.query('update groups set doc = $2, version = version + 1, updated_at = now() where id = $1', [id, next]);
      await writeMembers(c, id, next);
    });
  }
}

export const moveUserGroups = (from: string, to: string) => forEachGroup(from, (d) => moveIdentity(d, from, to));
export const releaseUserGroups = (userId: string) => forEachGroup(userId, (d) => releaseUser(d, userId));
export const renameInGroups = (userId: string, name: string) =>
  forEachGroup(userId, (d) => {
    const t = structuredClone(d);
    for (const p of t.participants) if (p.id === userId || p.claimedByUserId === userId) p.name = name;
    return t;
  });

/** Copy 1.x Firestore groups in, or fold their changes into groups already here. Returns how many changed. */
export async function importLegacy(docs: Doc[]): Promise<number> {
  let n = 0;
  for (const raw of docs) {
    let doc: Doc;
    try {
      doc = normalize(raw, String(raw.id));
    } catch (e) {
      console.warn('[import] skipped invalid group', raw?.id, (e as Error).message);
      continue;
    }
    try {
      await tx(async (c) => {
        const cur = await c.query('select doc from groups where id = $1 for update', [doc.id]);
        if (!cur.rowCount) {
          if (await inviteCodeTaken(c, doc.inviteCode, doc.id)) doc.inviteCode = `${doc.inviteCode}-${doc.id.slice(0, 4)}`;
          await c.query('insert into groups (id, doc, version, invite_code) values ($1, $2, 1, $3)', [doc.id, doc, doc.inviteCode]);
          await writeMembers(c, doc.id, doc);
          n++;
          return;
        }
        const { doc: merged, changed } = mergeLegacy(cur.rows[0].doc, doc);
        if (!changed) return;
        await c.query('update groups set doc = $2, version = version + 1, updated_at = now() where id = $1', [doc.id, merged]);
        await writeMembers(c, doc.id, merged);
        n++;
      });
    } catch (e) {
      console.error('[import] group failed', doc.id, e);
    }
  }
  return n;
}
