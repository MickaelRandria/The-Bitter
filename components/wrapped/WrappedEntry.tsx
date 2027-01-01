import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Movie } from '../../types';
import { haptics } from '../../utils/haptics';
import { WRAPPED_YEAR, wrappedEligible } from './wrappedData';

const WrappedViewer = lazy(() => import('./WrappedViewer'));

/**
 * Le point d'entrée du récap de l'année (« Ton 2026 ») dans l'app.
 *
 * - Un toucher sur la notification ouvre l'app sur `/?wrapped=2026` : il démarre
 *   aussitôt.
 * - Jusqu'au 31 janvier, l'accueil s'ouvre dessus en grand (components/home), tant
 *   qu'il n'a pas été regardé depuis le 1er janvier. Il ne se lance plus tout seul.
 * - On le revoit depuis le Profil et les Stats (`openWrapped()`).
 * - « Je ne veux pas le voir » le retire de l'accueil ; il reste dans le Profil.
 *
 * Tout est gardé sur l'appareil, par compte.
 */

/** Regardé en décembre, l'année n'était pas finie : l'accueil le repropose en janvier. */
const YEAR_OVER = new Date(WRAPPED_YEAR + 1, 0, 1).getTime();
const OPEN_EVENT = 'bitter:open-wrapped';

type Memo = { seen?: boolean; seenAt?: number; optOut?: boolean };

const keyOf = (userId: string) => `bitter_wrapped_${WRAPPED_YEAR}_${userId}`;
const read = (userId: string): Memo => {
  try {
    return JSON.parse(localStorage.getItem(keyOf(userId)) || '{}') as Memo;
  } catch {
    return {};
  }
};
const write = (userId: string, patch: Memo) => {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify({ ...read(userId), ...patch }));
  } catch {
    // Sans stockage, le choix vaut pour cette visite.
  }
};

/** Ouvre le Wrapped depuis n'importe quel écran (Profil, Stats). */
export const openWrapped = () => window.dispatchEvent(new Event(OPEN_EVENT));

/**
 * Le lien de la notification (`?wrapped=2026`), lu par l'app au démarrage ou
 * transmis par le service worker quand elle est déjà ouverte. Gardé ici jusqu'à
 * ce que les films soient chargés, puis consommé une fois.
 */
const LINK_EVENT = 'bitter:wrapped-link';
let linkPending = false;
export const requestWrappedFromLink = () => {
  linkPending = true;
  window.dispatchEvent(new Event(LINK_EVENT));
};

interface Options {
  movies: Movie[];
  userId?: string;
  firstName?: string;
  /** L'accueil est affiché et l'app prête : condition de l'ouverture par le lien. */
  ready: boolean;
  onToast?: (message: string) => void;
}

export function useWrapped({ movies, userId, firstName, ready, onToast }: Options) {
  const eligible = useMemo(() => wrappedEligible(movies), [movies]);
  const [open, setOpen] = useState(false);
  const [memo, setMemo] = useState<Memo>({});
  const [linkTick, setLinkTick] = useState(0);

  useEffect(() => setMemo(userId ? read(userId) : {}), [userId]);

  const save = useCallback(
    (patch: Memo) => {
      if (!userId) return;
      write(userId, patch);
      setMemo(read(userId));
    },
    [userId]
  );

  const show = useCallback(() => {
    setOpen(true);
    save({ seen: true, seenAt: Date.now() });
  }, [save]);

  // Le lien de la notification, une seule fois.
  useEffect(() => {
    if (!ready || !eligible || !userId || open || !linkPending) return;
    linkPending = false;
    show();
  }, [ready, eligible, userId, linkTick, open, show]);

  useEffect(() => {
    const onLink = () => setLinkTick((n) => n + 1);
    window.addEventListener(LINK_EVENT, onLink);
    return () => window.removeEventListener(LINK_EVENT, onLink);
  }, []);

  useEffect(() => {
    const onOpen = () => {
      if (!eligible) {
        onToast?.(`Ton ${WRAPPED_YEAR} arrive à partir de cinq films vus dans l’année.`);
        return;
      }
      haptics.medium();
      show();
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [eligible, show, onToast]);

  const viewer = open ? (
    <Suspense fallback={null}>
      <WrappedViewer
        movies={movies}
        firstName={firstName}
        userId={userId}
        onToast={onToast}
        onClose={() => setOpen(false)}
        onOptOut={() => {
          save({ optOut: true });
          setOpen(false);
          onToast?.(`C’est noté. Ton ${WRAPPED_YEAR} reste dans ton profil si tu changes d’avis.`);
        }}
      />
    </Suspense>
  ) : null;

  return {
    /** À montrer en grand sur l'accueil. */
    fresh: eligible && !memo.optOut && !(memo.seenAt && memo.seenAt >= YEAR_OVER),
    open: () => {
      haptics.medium();
      show();
    },
    viewer,
  };
}

/** L'entrée « Mon 2026 » du Profil et des Stats. */
export const WrappedReplayRow: React.FC<{ onOpen?: () => void }> = ({ onOpen }) => (
  <button
    type="button"
    onClick={() => (onOpen ? onOpen() : openWrapped())}
    className="flex w-full items-center gap-3 rounded-[22px] bg-[#102819] px-4 py-3.5 text-left text-[#F1EDE1] active:scale-[0.99]"
  >
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F1EDE1] font-['Anton',Impact,sans-serif] text-[15px] text-[#102819]">
      {String(WRAPPED_YEAR).slice(2)}
    </span>
    <span className="min-w-0 flex-1">
      <b className="block text-[15px] font-black tracking-[-0.02em]">Mon {WRAPPED_YEAR}</b>
      <small className="text-[12px] font-semibold opacity-70">Le récap de ton année de cinéma</small>
    </span>
    <ChevronRight size={18} />
  </button>
);
