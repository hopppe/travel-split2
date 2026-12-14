import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  linkWithCredential,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from '@react-native-firebase/auth';
import {
  AuthorizationStatus,
  getMessaging,
  getToken,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';

import { loadRates } from './currency';
import { deleteUserDoc, mutateTrip, readUserDoc, saveUserDoc, watchTrips } from './firebase';
import { currentLanguage } from './i18n';
import { useApp } from './store';
import type { Trip } from './types';

let unsubTrips: (() => void) | null = null;
let started = false;

/** Called once at launch: signs in (anonymously if needed) and starts the trip listener. */
export function startSession() {
  if (started) return;
  started = true;
  loadRates();
  onAuthStateChanged(getAuth(), async (user: any) => {
    if (!user) {
      useApp.setState({ uid: null, trips: {}, tripsLoaded: false });
      unsubTrips?.();
      unsubTrips = null;
      try {
        await signInAnonymously(getAuth());
      } catch (e) {
        console.warn('[auth] anonymous sign-in failed', e);
        useApp.setState({ ready: true, tripsError: 'auth' });
      }
      return;
    }
    useApp.setState({ uid: user.uid, isAnonymous: user.isAnonymous });
    listenTrips(user.uid);
    await recoverProfile(user);
    useApp.setState({ ready: true });
    // Ask for push only once the user is set up and in a group, never on first launch.
    if (useApp.getState().profile && Object.keys(useApp.getState().trips).length) registerPush().catch((e) => console.warn('[push] register failed', e));
  });
}

function listenTrips(uid: string) {
  unsubTrips?.();
  unsubTrips = watchTrips(
    uid,
    (list) => {
      const trips: Record<string, Trip> = {};
      for (const t of list) trips[t.id] = t;
      useApp.setState({ trips, tripsLoaded: true, tripsError: null });
    },
    (e) => {
      console.warn('[trips] listener error', e);
      useApp.setState({ tripsLoaded: true, tripsError: String((e as any)?.code ?? e.message) });
    },
  );
}

/** Existing users updating from the Swift app keep their Firebase uid (keychain) but not
 *  their locally stored name, so restore it from users/{uid}, the auth profile or a trip. */
async function recoverProfile(user: any) {
  const { profile, setProfile } = useApp.getState();
  if (profile?.name) return;
  const docData = await readUserDoc(user.uid);
  let name: string = docData?.name && docData.name !== 'User' && docData.name !== 'user' ? docData.name : '';
  if (!name && user.displayName && user.displayName !== 'user') name = user.displayName;
  if (!name) {
    await new Promise((r) => setTimeout(r, 1200)); // give the trip listener a moment
    const trips = Object.values(useApp.getState().trips);
    for (const t of trips) {
      const me = t.participants.find((p) => p.id === user.uid || p.claimedByUserId === user.uid);
      if (me?.name) {
        name = me.name;
        break;
      }
    }
  }
  if (name) setProfile({ name, email: user.email ?? docData?.email ?? '' });
}

export async function saveName(name: string) {
  const { uid, profile, setProfile, trips } = useApp.getState();
  const clean = name.trim();
  if (!uid || !clean) return;
  const isNew = !profile;
  setProfile({ name: clean, email: profile?.email ?? getAuth().currentUser?.email ?? '' });
  saveUserDoc(uid, { name: clean, email: profile?.email ?? '', language: currentLanguage() }, isNew).catch((e) =>
    console.warn('[user] save failed', e),
  );
  updateProfile(getAuth().currentUser!, { displayName: clean }).catch(() => {});
  // Keep my name current in every group
  for (const t of Object.values(trips)) {
    const mine = t.participants.find((p) => p.id === uid || p.claimedByUserId === uid);
    if (mine && mine.name !== clean) {
      mutateTrip(t.id, t, (tr) => {
        for (const p of tr.participants) if (p.id === uid || p.claimedByUserId === uid) p.name = clean;
        return tr;
      }).catch((e) => console.warn('[trip] rename failed', e));
    }
  }
}

// ---------- accounts ----------

/** Turn the anonymous account into an email account (same uid, nothing to migrate). */
export async function createAccount(email: string, password: string) {
  const auth = getAuth();
  const cred = EmailAuthProvider.credential(email.trim(), password);
  if (auth.currentUser?.isAnonymous) await linkWithCredential(auth.currentUser, cred);
  else await createUserWithEmailAndPassword(auth, email.trim(), password);
  const { profile, setProfile, uid } = useApp.getState();
  setProfile({ name: profile?.name ?? '', email: email.trim() });
  useApp.setState({ isAnonymous: false });
  if (uid) await saveUserDoc(uid, { email: email.trim() });
}

/** Sign in to an existing account. Groups from the current anonymous session move over. */
export async function signInWithEmail(email: string, password: string) {
  const auth = getAuth();
  const prev = auth.currentUser;
  const prevUid = prev?.isAnonymous ? prev.uid : null;
  const prevTrips = Object.values(useApp.getState().trips);
  useApp.getState().setProfile(null);
  const res: any = await signInWithEmailAndPassword(auth, email.trim(), password);
  const newUid: string = res.user.uid;
  if (prevUid && prevUid !== newUid) {
    for (const t of prevTrips) {
      try {
        await mutateTrip(t.id, t, (tr) => moveIdentity(tr, prevUid, newUid));
      } catch (e) {
        console.warn('[migrate] trip move failed', t.id, e);
      }
    }
  }
  await recoverProfile(res.user);
}

function moveIdentity(t: Trip, from: string, to: string): Trip {
  const already = t.participants.some((p) => p.id === to || p.claimedByUserId === to);
  for (const p of t.participants) {
    if (p.claimedByUserId === from) p.claimedByUserId = already ? p.claimedByUserId : to;
  }
  if (!already) {
    const swap = (m: { id: string }) => {
      if (m.id === from) m.id = to;
    };
    t.participants.forEach(swap);
    for (const e of t.expenses) {
      swap(e.paidBy);
      if (e.addedBy) swap(e.addedBy);
      e.shares.forEach((s) => swap(s.user));
      e.items?.forEach((i) => (i.assignees = i.assignees.map((a) => (a === from ? to : a))));
      if (e.splitInputs && from in e.splitInputs) {
        e.splitInputs[to] = e.splitInputs[from];
        delete e.splitInputs[from];
      }
    }
  }
  return t;
}

export const resetPassword = (email: string) => sendPasswordResetEmail(getAuth(), email.trim());

export async function logOut() {
  useApp.getState().setProfile(null);
  useApp.setState({ trips: {}, tripsLoaded: false });
  await signOut(getAuth()); // listener signs in anonymously again
}

/** Deletes the account. In each group the user becomes a placeholder so balances stay intact. */
export async function deleteAccount() {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const trips = Object.values(useApp.getState().trips);
  for (const t of trips) {
    await mutateTrip(t.id, t, (tr) => {
      for (const p of tr.participants) {
        if (p.id === uid || p.claimedByUserId === uid) {
          p.isClaimed = false;
          p.claimedByUserId = null;
          p.email = '';
        }
      }
      const stillReal = tr.participants.some((p) => p.isClaimed);
      return stillReal ? tr : null;
    }).catch((e) => console.warn('[delete] trip update failed', t.id, e));
  }
  await deleteUserDoc(uid).catch((e) => console.warn('[delete] user doc', e));
  await deleteUser(auth.currentUser!);
  useApp.getState().setProfile(null);
}

// ---------- push ----------

let pushFor: string | null = null;
let tokenUnsub: (() => void) | null = null;

/** Ask for notification permission and store the FCM token. Runs once per signed-in user unless forced. */
export async function registerPush(force = false) {
  const { uid, settings } = useApp.getState();
  if (!uid || !settings.notifications) return;
  if (pushFor === uid && !force) return;
  pushFor = uid;
  try {
    const m = getMessaging();
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const r = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
      if (r !== PermissionsAndroid.RESULTS.GRANTED) return;
    } else if (Platform.OS === 'ios') {
      const status = await requestPermission(m);
      if (status !== AuthorizationStatus.AUTHORIZED && status !== AuthorizationStatus.PROVISIONAL) return;
    }
    const token = await getToken(m);
    await saveUserDoc(uid, { fcmToken: token, language: currentLanguage(), notificationsEnabled: true });
    tokenUnsub?.();
    tokenUnsub = onTokenRefresh(m, (t: string) => {
      const u = useApp.getState().uid;
      if (u) saveUserDoc(u, { fcmToken: t }).catch((e) => console.warn('[push] token refresh save failed', e));
    });
  } catch (e) {
    // No APNs/FCM (simulator, unsigned build) fails the same way every time: don't retry this
    // session. Other errors may be transient, so allow a retry on the next action.
    if ((e as any)?.code !== 'messaging/unregistered') pushFor = null;
    throw e;
  }
}

export async function setNotifications(on: boolean) {
  const { uid, setSettings } = useApp.getState();
  setSettings({ notifications: on });
  if (!uid) return;
  if (on) await registerPush(true);
  else await saveUserDoc(uid, { notificationsEnabled: false });
}
