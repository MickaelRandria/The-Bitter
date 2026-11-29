import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useDialog } from '../utils/useDialog';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { btnPrimary, sheetFrame } from '../utils/ui';
import { haptics } from '../utils/haptics';
import type { SharedMovie } from '../services/supabase';

/**
 * L'arrivée dans un espace, étape 1 : « Lesquels as-tu vus ? ».
 *
 * Au lieu d'une pile de demandes « à toi de noter », un seul écran d'affiches.
 * Les films cochés restent à noter, à mon rythme ; les autres sont marqués
 * « pas vu », et plus personne ne me les demande.
 */
const ArrivalSeenSheet: React.FC<{
  films: SharedMovie[];
  /** Prénoms de ceux qui ont déjà noté. */
  names: string;
  step: string;
  busy: boolean;
  onSubmit: (seenIds: string[]) => void;
  onLater: () => void;
}> = ({ films, names, step, busy, onSubmit, onLater }) => {
  const { t } = useLanguage();
  const later = () => {
    if (!busy) onLater();
  };
  const dialog = useDialog(later, t('arrival.title'));
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => {
    haptics.soft();
    setSeen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const n = seen.size;

  return createPortal(
    <div {...dialog.props} className="fixed inset-0 z-[230] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={later}>
      <div
        onClick={(event) => event.stopPropagation()}
        className={`flex max-h-[92dvh] w-full max-w-md flex-col bg-cream text-charcoal dark:bg-[#141414] dark:text-white ${sheetFrame}`}
      >
        <div className="flex shrink-0 items-center justify-between px-5 pt-4">
          <span className="text-[12px] font-extrabold text-stone-500 dark:text-stone-400">{step}</span>
          <button type="button" onClick={later} disabled={busy} className="h-11 px-1 text-[13px] font-extrabold text-stone-500 dark:text-stone-400 outline-none rounded-full px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime">
            {t('arrival.later')}
          </button>
        </div>
        <div className="shrink-0 px-5 pt-3">
          <h2 className="text-[30px] font-black leading-[1.02] tracking-[-0.055em]">{t('arrival.title')}</h2>
          <p className="mt-2 text-[14px] font-semibold leading-snug text-stone-500 dark:text-stone-400">{t('arrival.body', { names })}</p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 no-scrollbar">
          <div className="grid grid-cols-4 gap-2">
            {films.map((f) => {
              const on = seen.has(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => toggle(f.id)}
                  aria-pressed={on}
                  aria-label={f.title}
                  className={`relative aspect-[2/3] overflow-hidden rounded-xl bg-sand transition-shadow dark:bg-white/10 ${on ? 'ring-[2.5px] ring-bitter-lime' : ''}`}
                >
                  {f.poster_url ? (
                    <img
                      src={resizeTmdbImage(f.poster_url, 'w185')}
                      alt=""
                      className={`h-full w-full object-cover transition-opacity ${on ? 'opacity-100' : 'opacity-60'}`}
                      loading="lazy"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center p-1.5 text-center text-[10px] font-bold">{f.title}</span>
                  )}
                  {on && (
                    <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-bitter-lime text-[#111]">
                      <Check size={14} strokeWidth={3.4} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] pt-4">
          <button type="button" disabled={busy} onClick={() => onSubmit([...seen])} className={`${btnPrimary} w-full`}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : n === 0 ? t('arrival.none') : n === 1 ? t('arrival.keepOne') : t('arrival.keepMany', { n: String(n) })}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ArrivalSeenSheet;
