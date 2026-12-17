import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { useApp } from './store';

const light = {
  bg: '#FFF8F1',
  surface: '#FFFFFF',
  surface2: '#FBF0E6',
  line: '#F1E4D6',
  text: '#1E1510',
  text2: '#6F6259',
  text3: '#AA9D93',
  primary: '#F2600C',
  primarySoft: '#FFEBDB',
  onPrimary: '#FFFFFF',
  green: '#12A150',
  greenSoft: '#DDF6E6',
  red: '#E5484D',
  redSoft: '#FDE5E6',
  amber: '#F59E0B',
  amberSoft: '#FEF3C7',
  amberText: '#92400E',
  overlay: 'rgba(30,18,10,0.45)',
  hero1: '#F2600C',
  hero2: '#FFC21A',
};

const dark: typeof light = {
  bg: '#100C09',
  surface: '#1C1612',
  surface2: '#261E18',
  line: '#33291F',
  text: '#F3F4F8',
  text2: '#B5A89E',
  text3: '#7D7067',
  primary: '#FF7F2A',
  primarySoft: '#3A2312',
  onPrimary: '#FFFFFF',
  green: '#3DDC84',
  greenSoft: '#11291F',
  red: '#FF6B6F',
  redSoft: '#331618',
  amber: '#FBBF24',
  amberSoft: '#2E2410',
  amberText: '#FCD34D',
  overlay: 'rgba(0,0,0,0.6)',
  hero1: '#F2600C',
  hero2: '#FFC21A',
};

export type Palette = typeof light;

/** Wrap a screen in <ForceLight.Provider value> to always draw it in the light palette. */
export const ForceLight = createContext(false);

export function useTheme() {
  const sys = useColorScheme();
  const pref = useApp((s) => s.settings.theme);
  const forced = useContext(ForceLight);
  const mode = forced ? 'light' : pref === 'system' ? (sys ?? 'light') : pref;
  return { c: mode === 'dark' ? dark : light, dark: mode === 'dark' };
}

export const radius = { s: 10, m: 14, l: 20, xl: 28 };
export const space = (n: number) => n * 4;

/** Category accent colors and emoji (categories match the Swift app's enum). */
export const CATEGORY_META: Record<string, { emoji: string; color: string }> = {
  Food: { emoji: '🍽️', color: '#F97316' },
  Transportation: { emoji: '🚕', color: '#3B82F6' },
  Accommodation: { emoji: '🏨', color: '#8B5CF6' },
  Activities: { emoji: '🎟️', color: '#EC4899' },
  Shopping: { emoji: '🛍️', color: '#14B8A6' },
  Other: { emoji: '🧾', color: '#64748B' },
};

export const AVATAR_COLORS = ['#F2600C', '#0EA5E9', '#12A150', '#F5A300', '#E5484D', '#EC4899', '#8B5CF6', '#14B8A6', '#FF8A3D', '#2E9E8F'];

export function avatarColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export const GROUP_EMOJI = ['✈️', '🏖️', '🏔️', '🏠', '🍽️', '🍕', '☕', '🎉', '🚗', '⛺', '🎿', '💼', '❤️', '🎓', '🕌', '🌍', '🛒', '⚽'];
