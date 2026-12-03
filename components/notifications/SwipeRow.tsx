import React, { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

interface SwipeRowProps {
  children: React.ReactNode;
  /** Glissée vers la gauche jusqu'au bout : la notification part. */
  onDelete: () => void;
  /** Appui long (ou clic droit) : le menu de la notification. */
  onMenu: () => void;
}

const THRESHOLD = 96;
const LONG_PRESS = 480;

/**
 * Une ligne de la cloche : glisser vers la gauche supprime, appuyer longtemps
 * ouvre le menu. Le défilement vertical de la liste reste libre (`pan-y`).
 */
const SwipeRow: React.FC<SwipeRowProps> = ({ children, onDelete, onMenu }) => {
  const { t } = useLanguage();
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const mode = useRef<'idle' | 'swipe' | 'scroll'>('idle');
  const timer = useRef<number | null>(null);
  const pressed = useRef(false);

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const onTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
    mode.current = 'idle';
    pressed.current = false;
    clearTimer();
    timer.current = window.setTimeout(() => {
      pressed.current = true;
      onMenu();
    }, LONG_PRESS);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!start.current) return;
    const touch = e.touches[0];
    const mx = touch.clientX - start.current.x;
    const my = touch.clientY - start.current.y;
    if (mode.current === 'idle') {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      clearTimer();
      mode.current = Math.abs(mx) > Math.abs(my) && mx < 0 ? 'swipe' : 'scroll';
    }
    if (mode.current === 'swipe') setDx(Math.min(0, mx));
  };

  const onTouchEnd = () => {
    clearTimer();
    if (mode.current === 'swipe' && dx <= -THRESHOLD) {
      setLeaving(true);
      setDx(-window.innerWidth);
      window.setTimeout(onDelete, 180);
    } else {
      setDx(0);
    }
    start.current = null;
    mode.current = 'idle';
  };

  return (
    <div className="relative overflow-hidden">
      {dx < 0 && (
        <div aria-hidden="true" className="absolute inset-0 bg-[#C0392B] flex items-center justify-end gap-1.5 pr-5 text-white text-xs font-black">
          <Trash2 size={16} strokeWidth={2.4} />
          {t('notifCenter.delete')}
        </div>
      )}
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
        // Après un appui long, le toucher ne doit pas aussi ouvrir la notification.
        onClickCapture={(e) => {
          if (pressed.current) {
            e.stopPropagation();
            e.preventDefault();
            pressed.current = false;
          }
        }}
        style={{
          transform: dx ? `translateX(${dx}px)` : undefined,
          transition: start.current && !leaving ? 'none' : 'transform 180ms ease-out',
          touchAction: 'pan-y',
          WebkitTouchCallout: 'none',
        }}
        className="relative bg-white dark:bg-stone-900 select-none"
      >
        {children}
      </div>
    </div>
  );
};

export default SwipeRow;
