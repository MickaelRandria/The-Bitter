import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { haptics } from '../utils/haptics';

interface Props {
  mode: 'movie' | 'tv';
  /** Le nombre de titres de la partie ouverte. */
  count: number;
  onChange: (mode: 'movie' | 'tv') => void;
}

/**
 * « Films ▾ » : le titre de l'accueil fait l'en-tête et la bascule Films ⇄ Séries.
 * Le logo n'y est plus : c'est la partie ouverte qui donne son nom à l'écran.
 */
const MediaSwitchTitle: React.FC<Props> = ({ mode, count, onChange }) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const label = (m: 'movie' | 'tv') => t(m === 'movie' ? 'home.titleMovies' : 'home.titleSeries');

  return (
    <div ref={ref} className="relative" data-tour="media-switch">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('nav.modeMovies') + ' / ' + t('nav.modeSeries')}
        onClick={() => {
          haptics.soft();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-1 text-[30px] font-black leading-none tracking-[-0.05em] text-charcoal dark:text-white active:scale-[0.97] transition-transform"
      >
        {label(mode)}
        <ChevronDown size={22} strokeWidth={2.8} className={`mt-1 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#1a1a1a]"
        >
          {(['movie', 'tv'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="menuitemradio"
              aria-checked={mode === m}
              onClick={() => {
                setOpen(false);
                if (m === mode) return;
                haptics.soft();
                onChange(m);
              }}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[17px] font-black tracking-[-0.03em] ${
                mode === m ? 'bg-stone-100 text-charcoal dark:bg-white/10 dark:text-white' : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <span className="flex-1">{label(m)}</span>
              {mode === m && <span className="text-[13px] font-bold tracking-normal text-stone-400">{count}</span>}
              {mode === m && <Check size={16} strokeWidth={3} className="text-forest dark:text-bitter-lime" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default MediaSwitchTitle;
