// Who the user is, and keeping their groups loaded.
// Accounts live on the EquiSplit API. People updating from the 1.x (Swift) app
// are recognised by their old Firebase sign-in (iOS only) and keep the same id
// and groups; everyone else starts as a guest.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { AppError, api, getToken, setToken, setUnauthorizedHandler } from './api';
import { loadRates } from './currency';
import { runRepeats } from './actions';
import { clearCache, pendingEdits, setAfterSync, sync, watchTrips } from './data';
import { currentLanguage } from './i18n';
import { hasDueRepeats } from './repeat';
import { useApp } from './store';
import type { Trip } from './types';

interface ApiUser {
  id: string;
  name: string;
  email: string | null;
  language: string;
  notifications: boolean;
  isGuest: boolean;
  provider?: 'apple' | 'google' | 'email' | null;
}

const USER_KEY = 'session_user_v1';
const PUSH_KEY = 'push_token_v1';
let unsubTrips: (() => void) | null = null;
let started = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Sign-ins in flight (guest requests may 401 while the server moves the guest to the account). */
let switching = 0;
async function whileSwitching<T>(fn: () => Promise<T>): Promise<T> {
  switching++;
  try {
    return await fn();
  } finally {
    // Let requests that left with the old token settle before 401s count again.
    setTimeout(() => switching--, 3000);
  }
}

/** Called once at launch. */
export function startSession() {
  if (started) return;
  started = true;
  loadRates();
  setUnauthorizedHandler(() => {
    // While signing in, the server may already have removed this phone's guest; that 401 is expected.
    if (switching > 0) return;
    console.warn('[auth] session rejected; starting over');
    void resetToFreshAccount();
  });
  setAfterSync(addRepeats);
  void boot();
}

const repeating = new Set<string>();
/** Rent and other repeating expenses: add what became due since anyone last opened the group. */
function addRepeats(trips: Trip[]) {
  for (const t of trips) {
    if (repeating.has(t.id) || !hasDueRepeats(t)) continue;
    repeating.add(t.id);
    runRepeats(t.id)
      .catch((e) => console.warn('[repeat] failed', t.id, e))
      .finally(() => repeating.delete(t.id));
  }
}

async function boot() {
  try {
    const token = await getToken();
    const cached = await readCachedUser();
    if (token && cached) {
      // Signed in before: show the cached groups at once, refresh in the background.
      await applyUser(cached);
      useApp.setState({ ready: true });
      refreshMe().catch((e) => console.warn('[auth] refresh failed', e));
      legacyResync(cached.id).catch((e) => console.warn('[legacy] resync failed', e));
      return;
    }
    await signInFresh();
    useApp.setState({ ready: true, tripsError: null });
  } catch (e) {
    console.warn('[auth] start failed', e);
    useApp.setState({ ready: true, tripsLoaded: true, tripsError: e instanceof AppError ? e.code : 'auth' });
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void boot(), 5000); // e.g. first launch while offline
  }
}

/** New install or after sign-out: a returning 1.x user (Firebase on this phone) or a new guest. */
async function signInFresh() {
  const legacy = await legacyUser();
  const language = currentLanguage();
  const name = useApp.getState().profile?.name || undefined;
  let res: { token: string; user: ApiUser };
  if (legacy) {
    const idToken: string = await legacy.getIdToken();
    res = await api('POST', 'auth/firebase', { idToken, name: name ?? (legacy.displayName || undefined), language }, { auth: false });
  } else {
    res = await api('POST', 'auth/guest', { name, language }, { auth: false });
  }
  await setToken(res.token);
  await applyUser(res.user, true);
  await recoverProfile(res.user, legacy?.displayName);
}

async function applyUser(u: ApiUser, fresh = false) {
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(u)).catch(() => {});
  const { profile, setProfile, uid: prevUid } = useApp.getState();
  useApp.setState({ uid: u.id, isAnonymous: u.isGuest, provider: u.provider ?? (u.email ? 'email' : null) });
  if (u.name && (!profile || fresh || profile.name !== u.name || (profile.email || null) !== u.email)) {
    setProfile({ name: u.name, email: u.email ?? '' });
  } else if (profile && (profile.email || null) !== u.email) {
    setProfile({ ...profile, email: u.email ?? '' });
  }
  if (prevUid !== u.id || !unsubTrips) listenTrips(u.id);
}

async function readCachedUser(): Promise<ApiUser | null> {
  try {
    const s = await AsyncStorage.getItem(USER_KEY);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

async function refreshMe() {
  const { user } = await api<{ user: ApiUser }>('GET', 'me');
  await applyUser(user);
  const local = useApp.getState().profile?.name;
  if (local && !user.name) await api('PATCH', 'me', { name: local, language: currentLanguage() });
  if (useApp.getState().profile && Object.keys(useApp.getState().trips).length) await registerPush();
}

function listenTrips(uid: string) {
  unsubTrips?.();
  unsubTrips = watchTrips(
    uid,
    (list) => {
      const trips: Record<string, Trip> = {};
      for (const t of list) trips[t.id] = t;
      useApp.setState({ trips, tripsLoaded: true, tripsError: null, unsynced: pendingEdits() });
    },
    (e) => {
      console.warn('[trips] sync error', e);
      useApp.setState({ tripsLoaded: true, tripsError: String((e as any)?.code ?? e.message) });
    },
  );
}

/** Pull-to-refresh and after joining. */
export const refreshGroups = () => sync();

/** 1.x users keep their name: from the account, the old Firebase profile, or their entry in a group. */
async function recoverProfile(u: ApiUser, legacyName?: string | null) {
  const { profile, setProfile } = useApp.getState();
  if (profile?.name) return;
  let name = u.name || (legacyName && legacyName !== 'user' ? legacyName : '');
  if (!name) {
    await sync().catch(() => {});
    for (const t of Object.values(useApp.getState().trips)) {
      const me = t.participants.find((p) => p.id === u.id || p.claimedByUserId === u.id);
      if (me?.name) {
        name = me.name;
        break;
      }
    }
  }
  if (name) {
    setProfile({ name, email: u.email ?? '' });
    if (!u.name) api('PATCH', 'me', { name }).catch((e) => console.warn('[user] name save failed', e));
  }
}

export async function saveName(name: string) {
  const { uid, profile, setProfile } = useApp.getState();
  const clean = name.trim();
  if (!clean) return;
  setProfile({ name: clean, email: profile?.email ?? '' });
  if (!uid) return; // first launch offline: the name goes along when the account is made
  // The server renames me in every group.
  await api('PATCH', 'me', { name: clean, language: currentLanguage() })
    .then(() => sync())
    .catch((e) => console.warn('[user] save failed', e));
}

export const syncLanguage = () => api('PATCH', 'me', { language: currentLanguage() }).catch((e) => console.warn('[user] language save failed', e));

// ---------- accounts ----------

/** Add an email + password to the current (guest) account. Same id, nothing moves. */
export async function createAccount(email: string, password: string) {
  const { user } = await api<{ user: ApiUser }>('POST', 'auth/register', { email: email.trim(), password });
  await applyUser(user);
}

/** Sign in to an existing account. Groups made as a guest on this phone move over. */
export async function signInWithEmail(email: string, password: string) {
  await whileSwitching(async () => {
    const res = await api<{ token: string; user: ApiUser }>('POST', 'auth/login', { email: email.trim(), password });
    await switchTo(res);
  });
}

/**
 * Sign in with Apple or Google (token from the platform's sheet). A guest keeps their id and
 * groups; signing in to an existing account moves this phone's guest groups to it.
 */
export async function signInWithProvider(provider: 'apple' | 'google', token: string, extra: { name?: string; code?: string } = {}) {
  await whileSwitching(async () => {
    const res = await api<{ token: string; user: ApiUser }>('POST', 'auth/social', { provider, token, language: currentLanguage(), ...extra });
    if (res.user.id === useApp.getState().uid) {
      await setToken(res.token);
      await applyUser(res.user);
      return;
    }
    await switchTo(res);
  });
}

async function switchTo(res: { token: string; user: ApiUser }) {
  unsubTrips?.();
  unsubTrips = null;
  await setToken(res.token);
  await clearCache();
  useApp.setState({ trips: {}, tripsLoaded: false });
  useApp.getState().setProfile(null);
  await applyUser(res.user, true);
  await recoverProfile(res.user);
}

export async function resetPassword(email: string) {
  await api('POST', 'auth/reset', { email: email.trim() }, { auth: false });
}

export async function logOut() {
  // Stop this phone getting the account's notifications (while the session still works).
  const pushToken = await AsyncStorage.getItem(PUSH_KEY).catch(() => null);
  if (pushToken) await api('DELETE', 'push-token', { token: pushToken }).catch((e) => console.warn('[push] unregister failed', e));
  await AsyncStorage.removeItem(PUSH_KEY).catch(() => {});
  await api('POST', 'auth/logout').catch((e) => console.warn('[auth] logout call failed', e));
  await legacySignOut();
  await resetToFreshAccount();
}

/** Deletes the account. In each group the user becomes a placeholder so balances stay intact. */
export async function deleteAccount() {
  await api('DELETE', 'me');
  const legacy = await legacyUser();
  if (legacy) await legacy.delete().catch((e: Error) => console.warn('[legacy] delete failed', e));
  await legacySignOut();
  await resetToFreshAccount();
}

let resetting = false;
async function resetToFreshAccount() {
  if (resetting) return;
  resetting = true;
  try {
    unsubTrips?.();
    unsubTrips = null;
    pushFor = null;
    await setToken(null);
    await AsyncStorage.removeItem(USER_KEY).catch(() => {});
    await clearCache();
    useApp.getState().setProfile(null);
    useApp.setState({ uid: null, isAnonymous: true, provider: null, trips: {}, tripsLoaded: false });
    await signInFresh();
  } catch (e) {
    console.warn('[auth] new guest failed', e);
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void boot(), 5000);
  } finally {
    resetting = false;
  }
}

// ---------- 1.x (Firebase) bridge, iOS only ----------

function legacyAuth(): any | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return require('@react-native-firebase/auth');
  } catch {
    return null;
  }
}

/** The Firebase user the Swift app left in the keychain, if any. */
async function legacyUser(): Promise<any | null> {
  const m = legacyAuth();
  if (!m) return null;
  try {
    const auth = m.getAuth();
    if (auth.currentUser) return auth.currentUser;
    return await new Promise((resolve) => {
      let unsub = () => {};
      const timer = setTimeout(() => {
        unsub();
        resolve(null);
      }, 4000);
      unsub = m.onAuthStateChanged(auth, (u: any) => {
        clearTimeout(timer);
        unsub();
        resolve(u);
      });
    });
  } catch (e) {
    console.warn('[legacy] firebase unavailable', e);
    return null;
  }
}

async function legacySignOut() {
  const m = legacyAuth();
  if (m) await m.signOut(m.getAuth()).catch(() => {});
}

/** While 1.x and 2.0 run side by side, fold edits made in 1.x into the new backend. */
async function legacyResync(userId: string) {
  const legacy = await legacyUser();
  if (!legacy || legacy.uid !== userId) return;
  const idToken: string = await legacy.getIdToken();
  const r = await api<{ imported: number }>('POST', 'auth/firebase', { idToken });
  if (r.imported) await sync();
}

// ---------- push ----------

let pushFor: string | null = null;

/** Ask for notification permission and register this device. Once per user unless forced. */
export async function registerPush(force = false) {
  const { uid, settings } = useApp.getState();
  if (!uid || !settings.notifications) return;
  if (pushFor === uid && !force) return;
  pushFor = uid;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Group activity', importance: Notifications.AndroidImportance.HIGH });
    }
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted && perm.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return;
    const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api('POST', 'push-token', { token, platform: Platform.OS });
    await AsyncStorage.setItem(PUSH_KEY, token).catch(() => {});
    await api('PATCH', 'me', { notifications: true, language: currentLanguage() });
  } catch (e) {
    // Simulators and builds without push credentials fail the same way every time; don't retry this session.
    console.warn('[push] register failed', (e as Error)?.message ?? e);
  }
}

export async function setNotifications(on: boolean) {
  const { uid, setSettings } = useApp.getState();
  setSettings({ notifications: on });
  if (!uid) return;
  if (on) await registerPush(true);
  else await api('PATCH', 'me', { notifications: false });
}
