import { useMemo, useSyncExternalStore } from 'react';
import { store } from './store.js';
import { PALETTE } from '../lib/colors.js';

export const DEFAULT_SETTINGS = {
  id: 'main',
  categories: [
    { name: 'Academics', color: PALETTE[0], weeklyMinutes: 600 },
    { name: 'Hobbies', color: PALETTE[2], weeklyMinutes: 240 },
    { name: 'Relationships', color: PALETTE[4], weeklyMinutes: 120 },
    { name: 'Health', color: PALETTE[5], weeklyMinutes: 180 },
    { name: 'Miscellaneous', color: PALETTE[3], weeklyMinutes: 180 },
  ],
  expenseCategories: [
    { name: 'Food', color: PALETTE[1], cap: 0 },
    { name: 'Transport', color: PALETTE[0], cap: 0 },
    { name: 'Entertainment', color: PALETTE[4], cap: 0 },
    { name: 'Stationery', color: PALETTE[2], cap: 0 },
    { name: 'Subscriptions', color: PALETTE[6], cap: 0 },
    { name: 'Other', color: PALETTE[3], cap: 0 },
  ],
  monthlyBudget: 15000,
  currencySymbol: '₹',
  fitnessGoalMinutes: 150,
  sleepGoalHours: 8,
  dayStartHour: 7,
  dayEndHour: 23,
  gradeScale: 'iitb',
  attendanceThreshold: 80,
  focus: { focus: 25, short: 5, long: 15, longEvery: 4 },
  longestStreak: 0,
  onboarded: false,
};

const kindCache = new Map();
export function useKind(kind) {
  const ver = useSyncExternalStore(store.subscribe, () => store.version(kind));
  return useMemo(() => {
    const hit = kindCache.get(kind);
    if (hit && hit.ver === ver) return hit.list;
    const list = store.all(kind);
    kindCache.set(kind, { ver, list });
    return list;
  }, [kind, ver]);
}

export function useSettings() {
  const list = useKind('settings');
  return useMemo(() => {
    const s = list.find((x) => x.id === 'main') || {};
    const merged = { ...DEFAULT_SETTINGS, ...s };
    // Built-in Google OAuth client (public identifier) unless the user set their own.
    if (!merged.googleClientId) merged.googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
    return merged;
  }, [list]);
}
export const saveSettings = (patch) => {
  const cur = { ...DEFAULT_SETTINGS, ...(store.get('settings', 'main') || {}) };
  store.put('settings', { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), id: 'main' });
};

export function useSyncStatus() {
  return useSyncExternalStore(store.subscribe, () => store.status);
}

// Upsert/remove helpers used throughout the views.
export const save = (kind, data) => store.put(kind, data);
export const patch = (kind, id, fn) => store.update(kind, id, fn);
