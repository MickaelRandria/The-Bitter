import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { SharedSpace } from '../services/supabase';
import { SpaceOverview } from '../services/spaceTodo';
import { haptics } from '../utils/haptics';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { tintOf } from '../utils/spaceLook';

interface Props {
  spaces: SharedSpace[];
  overview: Map<string, SpaceOverview>;
  onOpen: () => void;
}

/**
 * Les espaces en avatars empilés, à droite du titre de l'accueil.
 *
 * L'accueil empilait sept étages de commandes avant le premier film : les billets
 * des espaces y prenaient une rangée entière. Ici, trois ronds (la dernière
 * affiche de chaque espace), le nombre d'espaces, et une pastille lime quand
 * quelque chose t'attend. Un toucher ouvre les billets, inchangés.
 */
const SpacesStack: React.FC<Props> = ({ spaces, overview, onOpen }) => {
  const { t } = useLanguage();
  const pendingOf = (space: SharedSpace) => overview.get(space.id)?.pending ?? 0;
  const sorted = [...spaces].sort((a, b) => pendingOf(b) - pendingOf(a));
  const pending = spaces.reduce((sum, space) => sum + pendingOf(space), 0);
  const shown = sorted.slice(0, 3);

  return (
    <button
      type="button"
      onClick={() => {
        haptics.soft();
        onOpen();
      }}
      aria-label={
        pending > 0
          ? t('home.spacesWaiting', { count: String(spaces.length), pending: String(pending) })
          : t('home.spacesOpen', { count: String(spaces.length) })
      }
      className="ml-auto flex h-10 shrink-0 items-center rounded-full pl-1 pr-1.5 transition-transform active:scale-95"
    >
      <span className="flex items-center" aria-hidden="true">
        {shown.map((space, i) => {
          const poster = overview.get(space.id)?.posters?.[0];
          return poster ? (
            <img
              key={space.id}
              src={resizeTmdbImage(poster, 'w92')}
              alt=""
              className={`h-8 w-8 rounded-full border-2 border-cream object-cover dark:border-[#0c0c0c] ${i ? '-ml-2.5' : ''}`}
            />
          ) : (
            <span
              key={space.id}
              className={`block h-8 w-8 rounded-full border-2 border-cream dark:border-[#0c0c0c] ${i ? '-ml-2.5' : ''}`}
              style={{ background: tintOf(space) }}
            />
          );
        })}
      </span>
      <span className="ml-1.5 text-[13px] font-extrabold text-stone-500 dark:text-stone-400" aria-hidden="true">
        {spaces.length}
      </span>
      {pending > 0 && (
        <span
          aria-hidden="true"
          className="ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-bitter-lime px-1.5 text-[11px] font-black text-charcoal"
        >
          {pending}
        </span>
      )}
    </button>
  );
};

export default SpacesStack;
