import React, { useEffect, useMemo, useRef, useState } from 'react';
import { goldTreeSvg } from './goldTree';
import { prefersReducedMotion } from '../../utils/holiday';
import { useLanguage } from '../../contexts/LanguageContext';
import { haptics } from '../../utils/haptics';

/**
 * L'intro des fêtes, une fois par saison : plein écran vert nuit, le sapin doré se
 * dessine, puis la phrase qui apprend le geste et le bouton.
 *
 * « C'est parti » : le texte s'efface, le grand sapin vole jusqu'à sa place dans
 * l'en-tête (le bouton #holiday-tree) pendant que le fond s'en va, puis la neige
 * commence. `onLanded` est appelé quand le sapin est posé ; `onClosed` quand l'écran
 * a fini de disparaître.
 */
const HolidayIntro: React.FC<{ onLanded: () => void; onClosed: () => void }> = ({ onLanded, onClosed }) => {
  const { t } = useLanguage();
  const svg = useMemo(() => goldTreeSvg('bright', 'i'), []);
  const reduce = prefersReducedMotion();
  const [ready, setReady] = useState(reduce);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const treeRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Le focus va sur la fenêtre elle-même (lecteurs d'écran), sans allumer l'anneau du bouton.
  useEffect(() => boxRef.current?.focus(), []);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (reduce) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setReady(true));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [reduce]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const go = () => {
    if (leaving) return;
    haptics.soft();
    setLeaving(true);
    const el = treeRef.current;
    const target = document.getElementById('holiday-tree');
    if (el && target && !reduce) {
      // Le vol : on part de la place actuelle du grand sapin, on arrive sur le petit.
      const a = el.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      el.style.transition = 'none';
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.transform = `translate(${a.left}px, ${a.top}px)`;
      void el.offsetWidth;
      el.style.transition = '';
      el.style.transform = `translate(${b.left}px, ${b.top}px) scale(${b.height / a.height})`;
    }
    timers.current.push(
      window.setTimeout(() => {
        setGone(true);
        onLanded();
      }, reduce ? 0 : 680),
      window.setTimeout(onClosed, reduce ? 50 : 1250),
    );
  };

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-intro-text"
      className={`hol-intro fixed inset-0 z-[300] ${ready ? 'is-ready' : ''} ${leaving ? 'is-leaving' : ''} ${gone ? 'is-gone' : ''}`}
    >
      <div
        ref={treeRef}
        className={`hol-intro-tree ${reduce ? 'hol-done' : ready ? 'hol-play' : ''}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="hol-intro-text" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 56px)' }}>
        <small>{t('holiday.introKicker')}</small>
        <p id="holiday-intro-text">{t(new Date().getMonth() === 11 ? 'advent.intro' : 'holiday.introText')}</p>
        <button type="button" onClick={go}>
          {t('holiday.introGo')}
        </button>
      </div>
    </div>
  );
};

export default HolidayIntro;
