import React, { useMemo, useRef, useState, useEffect } from 'react';
import { goldTreeSvg } from './goldTree';
import { prefersReducedMotion, takeHolidayDraw } from '../../utils/holiday';
import { useLanguage } from '../../contexts/LanguageContext';

/**
 * Le sapin doré au milieu de l'en-tête de l'accueil. Le toucher éteint ou rallume
 * la neige ; éteint, il pâlit jusqu'à rester à peine visible, pour qu'on sache
 * toujours où rappuyer.
 *
 * `hidden` : pendant l'intro, c'est le grand sapin de l'intro qui vient se poser ici.
 */
const HolidayTree: React.FC<{
  on: boolean;
  hidden: boolean;
  dark: boolean;
  onToggle: () => void;
}> = ({ on, hidden, dark, onToggle }) => {
  const { t } = useLanguage();
  const svg = useMemo(() => goldTreeSvg(dark ? 'bright' : 'deep', 'h'), [dark]);
  // Dessiné une fois par session à la première arrivée sur l'accueil ; ensuite déjà là.
  const [draw] = useState(() => !hidden && !prefersReducedMotion() && takeHolidayDraw());
  const [stage, setStage] = useState<'idle' | 'play' | 'done'>(draw ? 'idle' : 'done');
  const raf = useRef(0);

  useEffect(() => {
    if (stage !== 'idle') return;
    raf.current = requestAnimationFrame(() => {
      raf.current = requestAnimationFrame(() => setStage('play'));
    });
    return () => cancelAnimationFrame(raf.current);
  }, [stage]);

  return (
    <button
      id="holiday-tree"
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? t('holiday.turnOff') : t('holiday.turnOn')}
      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[38px] w-[31px] max-[340px]:hidden transition-opacity duration-[450ms] ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bitter-lime rounded-md ${
        hidden ? 'opacity-0 pointer-events-none' : on ? 'opacity-100' : 'opacity-[0.16]'
      } ${stage === 'play' ? 'hol-play' : stage === 'done' ? 'hol-done' : ''}`}
      style={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <span className="block h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
    </button>
  );
};

export default HolidayTree;
