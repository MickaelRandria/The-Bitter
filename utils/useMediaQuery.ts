import { useCallback, useSyncExternalStore } from 'react';

/** Vrai tant que l'écran répond à la requête CSS ; suit la rotation et la taille de la fenêtre. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    [query]
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
