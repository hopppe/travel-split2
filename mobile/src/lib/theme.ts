import { useColorScheme } from 'react-native';

import { useApp } from './store';

const light = {
  bg: '#F4F5FA',
  surface: '#FFFFFF',
  surface2: '#EEF0F6',
  line: '#E3E6EF',
  text: '#0E1020',
  text2: '#5B6075',
  text3: '#9AA0B4',
  primary: '#4B52F0',
  primarySoft: '#E8E9FE',
  onPrimary: '#FFFFFF',
  green: '#0E9F6E',
  greenSoft: '#DDF5EC',
  red: '#E5484D',
  redSoft: '#FDE5E6',
  amber: '#F59E0B',
  amberSoft: '#FEF3C7',
  amberText: '#92400E',
  overlay: 'rgba(10,12,25,0.45)',
  hero1: '#4B52F0',
  hero2: '#7A5CFA',
};

const dark: typeof light = {
  bg: '#0B0C10',
  surface: '#16171D',
  surface2: '#1F2028',
  line: '#2A2C36',
  text: '#F3F4F8',
  text2: '#A3A7B8',
  text3: '#6B7084',
  primary: '#7C83FF',
  primarySoft: '#23254A',
  onPrimary: '#FFFFFF',
  green: '#34D399',
  greenSoft: '#11291F',
  red: '#FF6B6F',
  redSoft: '#331618',
  amber: '#FBBF24',
  amberSoft: '#2E2410',
  amberText: '#FCD34D',
  overlay: 'rgba(0,0,0,0.6)',
  hero1: '#4B52F0',
  hero2: '#7A5CFA',
};

export type Palette = typeof light;

export function useTheme() {
  const sys = useColorScheme();
  const pref = useApp((s) => s.settings.theme);
  const mode = pref === 'system' ? (sys ?? 'light') : pref;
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

export const AVATAR_COLORS = ['#4B52F0', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#14B8A6', '#F97316', '#6366F1'];

export function avatarColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export const GROUP_EMOJI = ['✈️', '🏖️', '🏔️', '🏠', '🍽️', '🍕', '☕', '🎉', '🚗', '⛺', '🎿', '💼', '❤️', '🎓', '🕌', '🌍', '🛒', '⚽'];
