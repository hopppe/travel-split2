// Group data: a local cache kept in sync with the EquiSplit API (Neon).
// - Reads come from the cache first (works offline), then a poll brings changes.
// - Writes are versioned. On a conflict the edit is re-applied to the latest copy,
//   like the Firestore transactions this replaces. Offline edits are queued and
//   merged (three-way, by member/expense id) when the connection is back.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

import { AppError, api } from './api';
import { merge3 } from './merge';
import { tripFrom, tripTo } from './model';
import type { Trip } from './types';

export { AppError } from './api';

type Raw = Record<string, any>;
interface Pending {
  id: string;
  base: Raw | null;
  next: Raw | null; // null = delete
  baseVersion: number;
}
interface Cache {
  owner: string | null;
  docs: Record<string, Raw>;
  versions: Record<string, number>;
  serverTime: string | null;
  pending: Pending[];
}

const KEY = 'groups_cache_v1';
const POLL_MS = 8000;
/** Tells the server this version knows about payers and repeats; for older ones it keeps those fields. */
const SCHEMA = 2;
const empty = (owner: string | null = null): Cache => ({ owner, docs: {}, versions: {}, serverTime: null, pending: [] });

let cache: Cache = empty();
let listener: ((trips: Trip[]) => void) | null = null;
let afterSync: ((trips: Trip[]) => void) | null = null;
let lastSyncFailed = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const toRaw = (t: Trip): Raw => clone(tripTo(t));
const strip = ({ _version, _updatedAt, ...rest }: Raw): Raw => rest;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function load(owner: string) {
  if (cache.owner === owner) return;
  try {
    const s = await AsyncStorage.getItem(KEY);
    const c: Cache | null = s ? JSON.parse(s) : null;
    cache = c && c.owner === owner ? { ...empty(owner), ...c } : empty(owner);
  } catch (e) {
    console.warn('[data] cache load failed', e);
    cache = empty(owner);
  }
}

function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch((e) => console.warn('[data] cache save failed', e));
  }, 250);
}

function emit() {
  persist();
  listener?.(Object.entries(cache.docs).map(([id, r]) => tripFrom(id, clone(r))));
}

/** Runs with the up-to-date groups after each successful sync (set by session.ts). */
export const setAfterSync = (fn: (trips: Trip[]) => void) => (afterSync = fn);

/** Groups with offline edits still waiting to be sent. */
export const pendingEdits = () => new Set(cache.pending.map((p) => p.id)).size;

/** Store a server copy; drop it when the user is no longer in it (left / removed). */
function store(id: string, g: Raw) {
  const ids: string[] = g.participantIds ?? [];
  if (cache.owner && !ids.includes(cache.owner)) return forget(id);
  cache.docs[id] = strip(g);
  cache.versions[id] = g._version;
}

function forget(id: string) {
  delete cache.docs[id];
  delete cache.versions[id];
}

export async function clearCache() {
  cache = empty();
  await AsyncStorage.removeItem(KEY).catch(() => {});
}

// ---------- reading ----------

/** Live list of the user's groups. Returns an unsubscribe function. */
export function watchTrips(uid: string, onData: (trips: Trip[]) => void, onError: (e: Error) => void) {
  let active = true;
  const report = (e: unknown) => {
    if (active) onError(e as Error);
  };
  void (async () => {
    await load(uid);
    if (!active) return;
    listener = onData;
    if (cache.serverTime) emit(); // synced before: show the cache right away
    try {
      await sync();
    } catch (e) {
      emit();
      report(e);
    }
  })();
  const tick = () => {
    if (AppState.currentState === 'active') sync().catch((e) => (e instanceof AppError && e.code === 'offline' ? undefined : report(e)));
  };
  const timer = setInterval(tick, POLL_MS);
  const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
  return () => {
    active = false;
    clearInterval(timer);
    sub.remove();
    if (listener === onData) listener = null;
  };
}

let syncing: Promise<void> | null = null;
/** Send queued edits, then fetch what changed. Safe to call often. */
export function sync(): Promise<void> {
  return (syncing ??= doSync()
    .catch((e) => {
      lastSyncFailed = true;
      throw e;
    })
    .finally(() => (syncing = null)));
}

async function doSync() {
  if (!cache.owner) return;
  await flush();
  // Overlap the window a little: a write that started just before our last read commits after it.
  const since = cache.serverTime ? new Date(Date.parse(cache.serverTime) - 10_000).toISOString() : '';
  const res = await api<{ groups: Raw[]; ids: string[]; serverTime: string }>('GET', `groups${since ? `?since=${encodeURIComponent(since)}` : ''}`);
  const pendingIds = new Set(cache.pending.map((p) => p.id));
  // Redraw only when something is new; this runs every few seconds.
  let changed = !cache.serverTime || lastSyncFailed;
  lastSyncFailed = false;
  for (const g of res.groups) {
    if (pendingIds.has(g.id) || (cache.docs[g.id] && (cache.versions[g.id] ?? 0) >= g._version)) continue;
    store(g.id, g);
    changed = true;
  }
  const keep = new Set(res.ids);
  for (const id of Object.keys(cache.docs))
    if (!keep.has(id) && !pendingIds.has(id) && !creating.has(id)) {
      forget(id);
      changed = true;
    }
  cache.serverTime = res.serverTime;
  if (changed) emit();
  else persist();
  afterSync?.(Object.entries(cache.docs).map(([id, r]) => tripFrom(id, clone(r))));
}

export async function findTripByCode(code: string): Promise<Trip | null> {
  const clean = code.trim();
  if (!clean) return null;
  try {
    const { group } = await api<{ group: Raw }>('GET', `invites/${encodeURIComponent(clean)}`);
    // Version and copy move together: a newer version on an older copy would overwrite other people's edits.
    if (!cache.pending.some((p) => p.id === group.id)) {
      cache.versions[group.id] = group._version;
      if (cache.docs[group.id]) cache.docs[group.id] = strip(group);
    }
    return tripFrom(group.id, strip(group));
  } catch (e) {
    if (e instanceof AppError && (e.code === 'invalid_code' || e.status === 404)) return null;
    throw e;
  }
}

export async function getTrip(id: string): Promise<Trip | null> {
  try {
    const { group } = await api<{ group: Raw }>('GET', `groups/${encodeURIComponent(id)}`);
    cache.versions[id] = group._version; // callers replace the cached copy too
    return tripFrom(id, strip(group));
  } catch (e) {
    if (e instanceof AppError && e.status === 404) return null;
    throw e;
  }
}

// ---------- writing ----------

/**
 * Read-modify-write a group. `fn` gets a fresh copy, may throw AppError to abort,
 * and returns null to delete the group. Offline, the edit is kept and sent later.
 */
export async function mutateTrip(id: string, cached: Trip | undefined, fn: (t: Trip) => Trip | null) {
  if (cache.pending.some((p) => p.id === id)) await flush().catch(() => {});
  let baseRaw: Raw | null = cache.docs[id] ? clone(cache.docs[id]) : cached ? toRaw(cached) : null;
  if (!baseRaw) throw new AppError('not_found');
  let version = cache.versions[id] ?? 0;
  const wasCached = !!cache.docs[id];
  const restore = (raw: Raw) => {
    if (wasCached) cache.docs[id] = raw;
    else forget(id);
  };
  const queued = cache.pending.some((p) => p.id === id);

  for (let attempt = 0; attempt < 4; attempt++) {
    let nextRaw: Raw | null;
    try {
      const next = fn(tripFrom(id, clone(baseRaw)));
      nextRaw = next ? toRaw(next) : null;
    } catch (e) {
      restore(baseRaw); // show the latest real copy
      emit();
      throw e;
    }
    // optimistic
    if (nextRaw) cache.docs[id] = nextRaw;
    else forget(id);
    emit();

    if (queued) return enqueue({ id, base: baseRaw, next: nextRaw, baseVersion: version });
    try {
      if (nextRaw === null) {
        await api('DELETE', `groups/${encodeURIComponent(id)}`);
      } else {
        const r = await api<{ group: Raw }>('PUT', `groups/${encodeURIComponent(id)}`, { group: nextRaw, baseVersion: version, schema: SCHEMA });
        store(id, r.group);
      }
      emit();
      return;
    } catch (e) {
      if (e instanceof AppError && e.code === 'conflict' && e.data.group) {
        baseRaw = strip(e.data.group);
        version = e.data.group._version;
        continue;
      }
      if (e instanceof AppError && e.code === 'offline') return enqueue({ id, base: baseRaw, next: nextRaw, baseVersion: version });
      // rejected: put the last good copy back
      restore(baseRaw);
      emit();
      throw e;
    }
  }
  throw new AppError('conflict');
}

export async function createTrip(t: Trip) {
  const raw = toRaw(t);
  cache.docs[t.id] = raw;
  cache.versions[t.id] = 0;
  creating.add(t.id);
  emit();
  try {
    const r = await api<{ group: Raw }>('PUT', `groups/${encodeURIComponent(t.id)}`, { group: raw, baseVersion: 0, schema: SCHEMA });
    store(t.id, r.group);
    emit();
  } catch (e) {
    if (e instanceof AppError && e.code === 'offline') return enqueue({ id: t.id, base: null, next: raw, baseVersion: 0 });
    forget(t.id);
    emit();
    throw e;
  } finally {
    creating.delete(t.id);
  }
}

/** Groups being created right now: a sync that started earlier doesn't list them yet. */
const creating = new Set<string>();

function enqueue(p: Pending) {
  cache.pending.push(p);
  emit();
}

/** Send queued offline edits, oldest first. Stops at the first network failure. */
let flushing: Promise<void> | null = null;
const flush = () => (flushing ??= doFlush().finally(() => (flushing = null)));

async function doFlush() {
  while (cache.pending.length) {
    const id = cache.pending[0].id;
    const mine = cache.pending.filter((p) => p.id === id);
    const job: Pending = { id, base: mine[0].base, baseVersion: mine[0].baseVersion, next: mine[mine.length - 1].next };
    try {
      await send(job);
    } catch (e) {
      if (e instanceof AppError && (e.code === 'offline' || e.status >= 500)) throw e;
      console.warn('[data] dropped queued edit', id, e);
      const fresh = await getTrip(id).catch(() => null);
      if (fresh) cache.docs[id] = toRaw(fresh);
      else forget(id);
    }
    // Only what was sent: an edit queued while sending stays for the next round.
    cache.pending = cache.pending.filter((p) => !mine.includes(p));
    emit();
  }
}

async function send(job: Pending) {
  let { base, next: local, baseVersion: version } = job;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      if (local === null) {
        await api('DELETE', `groups/${encodeURIComponent(job.id)}`);
        forget(job.id);
      } else {
        const r = await api<{ group: Raw }>('PUT', `groups/${encodeURIComponent(job.id)}`, { group: local, baseVersion: version, schema: SCHEMA });
        store(job.id, r.group);
      }
      return;
    } catch (e) {
      if (e instanceof AppError && e.code === 'conflict' && e.data.group) {
        const remote = strip(e.data.group);
        if (local) local = merge3(base, local, remote);
        base = remote;
        version = e.data.group._version;
        continue;
      }
      if (e instanceof AppError && e.status === 404 && version > 0) {
        forget(job.id); // deleted by someone else meanwhile
        return;
      }
      throw e;
    }
  }
  throw new AppError('conflict');
}
