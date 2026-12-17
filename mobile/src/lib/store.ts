import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import type { Trip } from './types';

export interface Settings {
  language: 'system' | 'en' | 'ar';
  theme: 'system' | 'light' | 'dark';
  /** App accent color (see ACCENTS in theme.ts). */
  accent: 'orange' | 'green' | 'blue' | 'purple' | 'pink' | 'teal';
  defaultCurrency: string;
  notifications: boolean;
}

export interface Profile {
  name: string;
  email: string;
}

interface AppState {
  ready: boolean;
  uid: string | null;
  isAnonymous: boolean;
  /** How the account signs in (null for guests). */
  provider: 'apple' | 'google' | 'email' | null;
  profile: Profile | null;
  trips: Record<string, Trip>;
  tripsLoaded: boolean;
  tripsError: string | null;
  settings: Settings;
  /** Invite code opened from a link before the user finished onboarding. */
  pendingInvite: string | null;
  set: (p: Partial<AppState>) => void;
  setSettings: (p: Partial<Settings>) => void;
  setProfile: (p: Profile | null) => void;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'system',
  theme: 'system',
  accent: 'orange',
  defaultCurrency: 'USD',
  notifications: true,
};

const SETTINGS_KEY = 'settings_v1';
const PROFILE_KEY = 'profile_v1';

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  uid: null,
  isAnonymous: true,
  provider: null,
  profile: null,
  trips: {},
  tripsLoaded: false,
  tripsError: null,
  settings: DEFAULT_SETTINGS,
  pendingInvite: null,
  set: (p) => set(p),
  setSettings: (p) => {
    const settings = { ...get().settings, ...p };
    set({ settings });
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)).catch((e) => console.warn('[settings] save', e));
  },
  setProfile: (profile) => {
    set({ profile });
    if (profile) AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile)).catch((e) => console.warn('[profile] save', e));
    else AsyncStorage.removeItem(PROFILE_KEY).catch(() => {});
  },
}));

export async function loadLocal() {
  try {
    const [s, p] = await Promise.all([AsyncStorage.getItem(SETTINGS_KEY), AsyncStorage.getItem(PROFILE_KEY)]);
    useApp.setState({
      settings: s ? { ...DEFAULT_SETTINGS, ...JSON.parse(s) } : DEFAULT_SETTINGS,
      profile: p ? JSON.parse(p) : null,
    });
  } catch (e) {
    console.warn('[store] load failed', e);
  }
}

export const useTrip = (id: string | undefined) => useApp((s) => (id ? s.trips[id] : undefined));
