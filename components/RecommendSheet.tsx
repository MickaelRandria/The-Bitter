import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Search, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useDialog } from '../utils/useDialog';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { btnClose, btnPrimary, sheetFrame } from '../utils/ui';
import { haptics } from '../utils/haptics';
import { formatRating } from '../supabase/functions/notify/messages.ts';
import { RECOMMEND_MAX, Recommendable } from '../services/recommendations';

/**
 * « Que leur recommandes-tu ? » : choisir jusqu'à cinq films parmi ceux que
 * j'ai vus et notés, du mieux noté au moins bien noté, avec une recherche.
 * Depuis l'espace (bouton « Recommander », + de la barre) ou à l'arrivée, en
 * deuxième étape.
 */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const RecommendSheet: React.FC<{
  films: Recommendable[];
  spaceName: string;
  /** À l'arrivée : « 2 sur 2 » et « Passer » au lieu de la croix. */
  step?: string;
  busy: boolean;
  onSubmit: (films: Recommendable[]) => void;
  onClose: () => void;
}> = ({ films, spaceName, step, busy, onSubmit, onClose }) => {
  const { t } = useLanguage();
  const close = () => {
    if (!busy) onClose();
  };
  const dialog = useDialog(close, t('spaceReco.title'));
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const key = (f: Recommendable) => `${f.mediaType}:${f.tmdbId}`;
  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return q ? films.filter((f) => normalize(f.title).includes(q)) : films;
  }, [films, query]);
  const full = picked.length >= RECOMMEND_MAX;
  const toggle = (f: Recommendable) => {
    const k = key(f);
    haptics.soft();
    setPicked((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : prev.length >= RECOMMEND_MAX ? prev : [...prev, k]));
  };
  const chosen = films.filter((f) => picked.includes(key(f)));

  return createPortal(
    <div {...dialog.props} className="fixed inset-0 z-[230] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={close}>
      <div
        onClick={(event) => event.stopPropagation()}
        className={`flex max-h-[92dvh] w-full max-w-md flex-col bg-cream text-charcoal dark:bg-[#141414] dark:text-white ${sheetFrame}`}
      >
        <div className="flex shrink-0 items-center justify-between px-5 pt-4">
          <span className="text-[12px] font-extrabold text-stone-500 dark:text-stone-400">{step ?? spaceName}</span>
          {step ? (
            <button type="button" onClick={close} disabled={busy} className="h-11 px-1 text-[13px] font-extrabold text-stone-500 dark:text-stone-400 outline-none rounded-full px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime">
              {t('spaceReco.skip')}
            </button>
          ) : (
            <button type="button" onClick={close} aria-label={t('common.close')} className={btnClose}>
              <X size={18} strokeWidth={2.6} />
            </button>
          )}
        </div>

        <div className="shrink-0 px-5 pt-3">
          <h2 className="text-[30px] font-black leading-[1.02] tracking-[-0.055em]">{t('spaceReco.title')}</h2>
          <p className="mt-2 text-[14px] font-semibold leading-snug text-stone-500 dark:text-stone-400">
            {t('spaceReco.body', { n: String(RECOMMEND_MAX) })}
          </p>
          <label className="mt-4 flex h-12 items-center gap-2.5 rounded-2xl border border-stone-200 bg-white px-4 text-stone-500 dark:border-white/10 dark:bg-[#1a1a1a]">
            <Search size={18} strokeWidth={2.4} aria-hidden="true" />
            <span className="sr-only">{t('spaceReco.search')}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('spaceReco.search')}
              className="min-w-0 flex-1 bg-transparent text-[14px] font-bold text-charcoal outline-none placeholder:text-stone-500 dark:text-white"
            />
          </label>
          <p className="mt-4 pb-1.5 text-[12px] font-extrabold text-stone-500 dark:text-stone-400">{t('spaceReco.listTitle')}</p>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto px-5 no-scrollbar">
          {shown.length === 0 && (
            <li className="py-6 text-[14px] font-semibold text-stone-500 dark:text-stone-400">{films.length ? t('spaceReco.noMatch') : t('spaceReco.empty')}</li>
          )}
          {shown.map((f) => {
            const on = picked.includes(key(f));
            return (
              <li key={key(f)} className="border-t border-sand dark:border-white/10">
                <button
                  type="button"
                  onClick={() => toggle(f)}
                  aria-pressed={on}
                  disabled={!on && full}
                  className="flex w-full items-center gap-3.5 py-2 text-left disabled:opacity-40"
                >
                  {f.posterUrl ? (
                    <img src={resizeTmdbImage(f.posterUrl, 'w92')} alt="" className="h-[60px] w-10 shrink-0 rounded-lg object-cover" loading="lazy" />
                  ) : (
                    <span className="h-[60px] w-10 shrink-0 rounded-lg bg-sand dark:bg-white/10" />
                  )}
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[14px] font-extrabold">{f.title}</b>
                    <span className="block truncate text-[12px] font-semibold text-stone-500 dark:text-stone-400">
                      {[f.year, f.genre?.split(',')[0]?.toLowerCase()].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-[17px] font-black tracking-[-0.03em] tabular-nums">{formatRating(f.rating)}</span>
                  <span
                    aria-hidden="true"
                    className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 ${
                      on ? 'border-bitter-lime bg-bitter-lime text-[#111]' : 'border-stone-300 dark:border-white/20'
                    }`}
                  >
                    {on && <Check size={14} strokeWidth={3.4} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] pt-3">
          <button
            type="button"
            disabled={busy || chosen.length === 0}
            onClick={() => onSubmit(chosen)}
            className={`${btnPrimary} w-full disabled:bg-sand disabled:text-stone-500 dark:disabled:bg-white/10`}
          >
            {busy ? (
              <Loader2 size={18} className="animate-spin" />
            ) : chosen.length === 0 ? (
              t('spaceReco.pick')
            ) : chosen.length === 1 ? (
              t('spaceReco.submitOne')
            ) : (
              t('spaceReco.submitMany', { n: String(chosen.length) })
            )}
          </button>
          <p className="mt-2 text-center text-[12px] font-semibold text-stone-500 dark:text-stone-400">
            {t('spaceReco.counter', { n: String(chosen.length), max: String(RECOMMEND_MAX) })}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default RecommendSheet;
