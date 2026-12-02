import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Movie } from '../../types';
import { haptics } from '../../utils/haptics';
import { WRAPPED_YEAR, computeWrapped, wrappedEligible } from './wrappedData';
import { backdropKey, useBackdrops } from '../../services/backdrops';

const WrappedViewer = lazy(() => import('./WrappedViewer'));

/**
 * Le point d'entrée du Wrapped dans l'app.
 *
 * - Un toucher sur la notification ouvre l'app sur `/?wrapped=2026` : le Wrapped
 *   démarre aussitôt.
 * - Sinon il se lance une fois tout seul, à la première ouverture de l'accueil,
 *   quand aucune autre fenêtre n'est ouverte.
 * - Tant qu'il n'a pas été regardé, une carte l'attend sur l'accueil (« Plus tard »
 *   la retire). On le revoit depuis le Profil et les Stats (`openWrapped()`).
 * - « Je ne veux pas le voir » coupe le lancement et la carte ; il reste dans le Profil.
 *
 * Tout est gardé sur l'appareil, par compte.
 */

/** Après le 31 janvier, plus de lancement ni de carte : le Wrapped reste dans le Profil. */
const CAMPAIGN_END = new Date(WRAPPED_YEAR + 1, 1, 1).getTime();
const OPEN_EVENT = 'bitter:open-wrapped';

type Memo = { auto?: boolean; seen?: boolean; later?: boolean; optOut?: boolean };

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
  /** L'accueil est affiché et l'app prête : condition du lancement automatique. */
  ready: boolean;
  onToast?: (message: string) => void;
}

export function useWrapped({ movies, userId, firstName, ready, onToast }: Options) {
  const eligible = useMemo(() => wrappedEligible(movies), [movies]);
  const [open, setOpen] = useState(false);
  const [memo, setMemo] = useState<Memo>({});
  const [linkTick, setLinkTick] = useState(0);
  const inCampaign = Date.now() < CAMPAIGN_END;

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
    save({ seen: true });
  }, [save]);

  // Le lien de la notification, puis le lancement automatique, une seule fois.
  useEffect(() => {
    if (!ready || !eligible || !userId || open) return;
    if (linkPending) {
      linkPending = false;
      show();
      return;
    }
    if (!inCampaign || memo.auto || memo.seen || memo.optOut) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      // On n'interrompt jamais une autre fenêtre : on réessaie un peu plus tard.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        if (tries > 20) window.clearInterval(timer);
        return;
      }
      window.clearInterval(timer);
      save({ auto: true });
      show();
    }, 1500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, eligible, userId, linkTick, memo.auto, memo.seen, memo.optOut]);

  useEffect(() => {
    const onLink = () => setLinkTick((n) => n + 1);
    window.addEventListener(LINK_EVENT, onLink);
    return () => window.removeEventListener(LINK_EVENT, onLink);
  }, []);

  useEffect(() => {
    const onOpen = () => {
      if (!eligible) {
        onToast?.('Ton Wrapped arrive à partir de cinq films vus cette année.');
        return;
      }
      haptics.medium();
      show();
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [eligible, show, onToast]);

  // La carte reste après un premier visionnage, pour le rejouer depuis l'accueil.
  const card = eligible && inCampaign && !!userId && !memo.later && !memo.optOut;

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
          onToast?.('C’est noté. Ton Wrapped reste dans ton profil si tu changes d’avis.');
        }}
      />
    </Suspense>
  ) : null;

  return {
    card,
    seen: !!memo.seen,
    eligible,
    open: () => {
      haptics.medium();
      show();
    },
    dismissCard: () => {
      haptics.soft();
      save({ later: true });
      onToast?.('Ton Wrapped t’attend dans ton profil.');
    },
    viewer,
  };
}

/** La carte de l'accueil, au-dessus du mur : pour le voir, puis pour le rejouer. */
export const WrappedHomeCard: React.FC<{ movies: Movie[]; seen?: boolean; onOpen: () => void; onLater: () => void }> = ({ movies, seen, onOpen, onLater }) => {
  // « 2026 » rempli de l'image du film de l'année, comme sur la maquette.
  const best = useMemo(() => computeWrapped(movies, null)?.best ?? null, [movies]);
  const refs = useMemo(() => (best?.tmdbId ? [{ tmdbId: best.tmdbId, mediaType: 'movie' }] : []), [best?.tmdbId]);
  const backdrops = useBackdrops(refs);
  const image = best?.tmdbId ? backdrops.get(backdropKey({ tmdbId: best.tmdbId, mediaType: 'movie' })) ?? null : null;
  return (
    <div className="grid grid-cols-[auto_1fr] items-end gap-x-3.5 gap-y-1.5 overflow-hidden rounded-[24px] bg-[#102819] px-[18px] pb-4 pt-3.5 animate-[fadeIn_0.4s_ease-out]">
      <div className="col-span-2 flex items-center justify-between">
        <span className="text-[10px] font-bold tracking-[0.2em] text-[#F1EDE1]/70">WRAPPED {WRAPPED_YEAR}</span>
        <button type="button" onClick={onLater} className="-my-2 -mr-1.5 h-8 whitespace-nowrap px-1.5 text-[12px] font-semibold text-[#F1EDE1]/60">
          Plus tard
        </button>
      </div>
      <span
        className="row-span-2 font-['Anton',Impact,sans-serif] text-[52px] leading-[0.95]"
        style={
          image
            ? { backgroundImage: `url(${image})`, backgroundSize: 'cover', backgroundPosition: '40% 45%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }
            : { color: '#F1EDE1' }
        }
      >
        {WRAPPED_YEAR}
      </span>
      <p className="text-[14px] font-medium leading-snug text-[#F1EDE1]">{seen ? 'Ton année ciné, à rejouer.' : 'Ton année ciné est prête.'}</p>
      <div className="mt-1">
        <button type="button" onClick={onOpen} className="h-9 whitespace-nowrap rounded-full bg-[#F1EDE1] px-3.5 text-[13px] font-bold text-[#102819] active:scale-95">
          {seen ? 'Revoir mon Wrapped' : 'Voir mon Wrapped'}
        </button>
      </div>
    </div>
  );
};

/** L'entrée « Revoir mon Wrapped » du Profil et des Stats. */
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
      <b className="block text-[15px] font-black tracking-[-0.02em]">Mon Wrapped {WRAPPED_YEAR}</b>
      <small className="text-[12px] font-semibold opacity-70">Ton année de cinéma, et ton top du cœur</small>
    </span>
    <ChevronRight size={18} />
  </button>
);
