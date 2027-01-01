/**
 * Où chacun en est de son année sur l'accueil : tier list terminée, affiches
 * partagées. Gardé sur l'appareil, par compte.
 */
import { useCallback, useEffect, useState } from 'react';
import type { YearHomeMemo } from '../utils/homeHero';

const CHANGED = 'bitter:year-home';
const keyOf = (userId: string | undefined, year: number) => `bitter_year_home_${year}_${userId ?? 'local'}`;

const read = (userId: string | undefined, year: number): YearHomeMemo => {
  try {
    return JSON.parse(localStorage.getItem(keyOf(userId, year)) || '{}') as YearHomeMemo;
  } catch {
    return {};
  }
};

/** Retient une étape, et prévient l'accueil. Sans argument, le prévient seulement. */
export function markYearHome(userId: string | undefined, year: number, patch: YearHomeMemo = {}) {
  try {
    localStorage.setItem(keyOf(userId, year), JSON.stringify({ ...read(userId, year), ...patch }));
  } catch {
    // Sans stockage, l'étape vaut pour cette visite.
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: patch }));
}

/** `tick` change à chaque étape et à chaque fermeture de l'écran des listes. */
export function useYearHome(userId: string | undefined, year: number): { memo: YearHomeMemo; tick: number } {
  const [state, setState] = useState(() => ({ memo: read(userId, year), tick: 0 }));
  const refresh = useCallback(
    (event?: Event) =>
      setState((s) => ({ memo: { ...(event ? s.memo : {}), ...read(userId, year), ...((event as CustomEvent<YearHomeMemo>)?.detail ?? {}) }, tick: s.tick + 1 })),
    [userId, year]
  );
  useEffect(() => {
    refresh();
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);
  return state;
}
