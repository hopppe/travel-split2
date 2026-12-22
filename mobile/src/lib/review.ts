import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';

const KEY = 'review_asked_at';
const GAP_MS = 120 * 24 * 3600e3;

/** Ask for a rating after something went well (a debt settled), at most every four months. */
export async function maybeAskForReview() {
  try {
    const last = Number(await AsyncStorage.getItem(KEY)) || 0;
    if (Date.now() - last < GAP_MS || !(await StoreReview.hasAction())) return;
    await AsyncStorage.setItem(KEY, String(Date.now()));
    setTimeout(() => StoreReview.requestReview().catch((e) => console.warn('[review] prompt failed', e)), 1200);
  } catch (e) {
    console.warn('[review] skipped', e);
  }
}

/** The "Rate" button: the system prompt may silently not appear, so open the store page instead. */
export function openStoreReview() {
  const web = Platform.OS === 'ios' ? 'https://apps.apple.com/app/id6744609929?action=write-review' : 'https://play.google.com/store/apps/details?id=com.ingenuitylabsllc.freesplitapp';
  const native = Platform.OS === 'ios' ? web : 'market://details?id=com.ingenuitylabsllc.freesplitapp';
  Linking.openURL(native).catch(() => Linking.openURL(web).catch((e) => console.warn('[review] store open failed', e)));
}
