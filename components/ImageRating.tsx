import React, { useEffect, useRef, useState } from 'react';
import { resizeTmdbImage } from '../utils/tmdbImage';
import { haptics } from '../utils/haptics';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  image?: string;
  question: string;
  skipLabel: string;
  onRate: (rating: number) => void;
  onSkip: () => void;
}

/** Le haut et le bas de la zone de note, en pourcentage de la hauteur : 10 et 0. */
const TOP = 22;
const BOTTOM = 82;
/** Le temps de se raviser après avoir relâché. */
const KEEP_AFTER_MS = 900;

/**
 * Noter en touchant l'image : elle se colore jusqu'au doigt, et sa hauteur fait
 * la note. Relâcher l'enregistre, sauf si on retouche l'image aussitôt.
 *
 * Au clavier, les flèches règlent et Entrée enregistre. Un lecteur d'écran, qui
 * ne peut ni glisser ni relâcher, dispose d'un bouton pour garder la note.
 */
const ImageRating: React.FC<Props> = ({ image, question, skipLabel, onRate, onSkip }) => {
  const { t, language } = useLanguage();
  const [value, setValue] = useState<number | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const current = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const dragging = useRef(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const set = (raw: number) => {
    const rating = Math.max(0, Math.min(10, Math.round(raw * 2) / 2));
    if (value == null || rating !== current.current) haptics.soft();
    current.current = rating;
    setValue(rating);
  };
  const follow = (e: React.PointerEvent) => {
    const box = zone.current!.getBoundingClientRect();
    const y = ((e.clientY - box.top) / box.height) * 100;
    set(((BOTTOM - y) / (BOTTOM - TOP)) * 10);
  };
  const keep = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      haptics.success();
      onRate(current.current);
    }, delay);
  };
  const skip = () => {
    window.clearTimeout(timer.current);
    onSkip();
  };

  const y = value == null ? 100 : value === 10 ? 0 : BOTTOM - ((BOTTOM - TOP) * value) / 10;
  const shown = value == null ? '' : value.toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US');
  const src = image ? resizeTmdbImage(image, 'w780') : undefined;

  return (
    <div className="absolute inset-0">
      {src && (
        <>
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover brightness-[.36] grayscale" />
          <img
            src={src}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ clipPath: `inset(${y}% 0 0 0)` }}
          />
        </>
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/90" />
      <div className="absolute inset-0 bg-gradient-to-l from-black/60 to-transparent to-60%" />

      <div
        ref={zone}
        role="slider"
        tabIndex={0}
        aria-label={question}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={value ?? 0}
        aria-valuetext={value == null ? t('flow.noRatingYet') : `${shown} / 10`}
        className="absolute inset-0 cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bitter-lime"
        onPointerDown={(e) => {
          dragging.current = true;
          window.clearTimeout(timer.current);
          e.currentTarget.setPointerCapture(e.pointerId);
          follow(e);
        }}
        onPointerMove={(e) => dragging.current && follow(e)}
        onPointerUp={() => {
          if (!dragging.current) return;
          dragging.current = false;
          keep(KEEP_AFTER_MS);
        }}
        onPointerCancel={() => {
          // Le système a repris le geste : ce n'est pas une note relâchée.
          dragging.current = false;
        }}
        onKeyDown={(e) => {
          const step = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5 }[e.key];
          if (step) {
            e.preventDefault();
            window.clearTimeout(timer.current);
            set(current.current + step);
          } else if (e.key === 'Enter' && value != null) {
            e.preventDefault();
            keep(0);
          }
        }}
      />

      {value != null && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0" style={{ top: `${y}%` }}>
          {value < 10 && <div className="h-0.5 bg-white" />}
          <span
            className={`absolute right-5 text-[clamp(84px,28vw,116px)] font-black leading-none tracking-[-0.05em] tabular-nums text-white ${
              y < 45 ? 'top-4' : 'bottom-3'
            }`}
          >
            {shown}
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-6 bottom-[calc(1rem+env(safe-area-inset-bottom))] text-center text-white">
        <p className="text-[14px] font-bold">{t(value == null ? 'flow.touchImage' : 'flow.release')}</p>
        {value != null && (
          <button onClick={() => keep(0)} className="sr-only pointer-events-auto">
            {t('flow.keepRating', { rating: shown })}
          </button>
        )}
        <button onClick={skip} className="pointer-events-auto h-12 w-full text-[14px] font-bold text-white">
          {skipLabel}
        </button>
      </div>
    </div>
  );
};

export default ImageRating;
