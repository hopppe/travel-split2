import NetInfo from '@react-native-community/netinfo';
import { getApp } from '@react-native-firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from '@react-native-firebase/firestore';

import { participantIdsOf, tripFrom, tripTo } from './model';
import type { Trip } from './types';

export const db = () => getFirestore(getApp());
const tripRef = (id: string) => doc(db(), 'trips', id);
const userRef = (uid: string) => doc(db(), 'users', uid);

export class AppError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Live list of every trip the user belongs to (directly or via a claimed placeholder). */
export function watchTrips(uid: string, onData: (trips: Trip[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db(), 'trips'), where('participantIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap: any) => onData(snap.docs.map((d: any) => tripFrom(d.id, d.data()))),
    (e: Error) => onError(e),
  );
}

export async function findTripByCode(code: string): Promise<Trip | null> {
  const clean = code.trim();
  if (!clean) return null;
  const variants = [...new Set([clean, clean.toUpperCase(), clean.toLowerCase()])];
  for (const v of variants) {
    const snap: any = await getDocs(query(collection(db(), 'trips'), where('inviteCode', '==', v), limit(1)));
    if (!snap.empty) {
      const d = snap.docs[0];
      return tripFrom(d.id, d.data());
    }
  }
  return null;
}

export async function getTrip(id: string): Promise<Trip | null> {
  const s: any = await getDoc(tripRef(id));
  return s.exists() ? tripFrom(s.id, s.data()) : null;
}

const isOnline = async () => {
  try {
    const s = await NetInfo.fetch();
    return s.isConnected !== false && s.isInternetReachable !== false;
  } catch {
    return true;
  }
};

/**
 * Read-modify-write a trip. Online: in a transaction so concurrent edits from
 * other members are never lost. Offline: applied to the cached copy and queued
 * by Firestore's offline persistence.
 * `fn` may throw AppError to abort; returning null deletes the trip.
 */
export async function mutateTrip(id: string, cached: Trip | undefined, fn: (t: Trip) => Trip | null) {
  if (await isOnline()) {
    try {
      await runTransaction(db(), async (tx: any) => {
        const snap = await tx.get(tripRef(id));
        if (!snap.exists()) throw new AppError('not_found');
        const next = fn(tripFrom(id, snap.data()));
        if (next === null) tx.delete(tripRef(id));
        else tx.set(tripRef(id), tripTo(next));
      });
      return;
    } catch (e: any) {
      if (e instanceof AppError) throw e;
      const code = String(e?.code ?? '');
      if (!/unavailable|deadline|network/i.test(code + e?.message)) throw e;
      console.warn('[trip] transaction failed, writing offline copy', e);
    }
  }
  if (!cached) throw new AppError('offline');
  const next = fn(tripFrom(id, tripTo(cached)));
  if (next === null) void deleteDoc(tripRef(id)).catch((e: Error) => console.warn('[trip] delete failed', e));
  else void setDoc(tripRef(id), tripTo(next)).catch((e: Error) => console.warn('[trip] write failed', e));
}

export async function createTrip(t: Trip) {
  t.participantIds = participantIdsOf(t.participants);
  // Not awaited when offline: the write is queued locally and the listener shows it immediately.
  const p = setDoc(tripRef(t.id), tripTo(t));
  if (await isOnline()) await p;
  else p.catch((e: Error) => console.warn('[trip] create queued write failed', e));
}

// ---------- user profile doc (read by Cloud Functions for push) ----------

export async function readUserDoc(uid: string): Promise<Record<string, any> | null> {
  try {
    const s: any = await getDoc(userRef(uid));
    return s.exists() ? s.data() : null;
  } catch (e) {
    console.warn('[user] read failed', e);
    return null;
  }
}

export async function saveUserDoc(uid: string, data: Record<string, any>, isNew = false) {
  const payload: Record<string, any> = { ...data };
  if (isNew) {
    payload.createdAt = serverTimestamp();
    payload.isClaimed = true;
  }
  await setDoc(userRef(uid), payload, { merge: true });
}

export async function deleteUserDoc(uid: string) {
  await deleteDoc(userRef(uid));
}

export const shareUrl = (code: string) => `https://equisplit.ingenuitylabs.net/join/${code}`;
