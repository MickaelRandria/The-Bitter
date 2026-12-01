import React, { useEffect, useMemo, useRef, useState } from 'react';
import { goldTreeSvg } from './goldTree';
import { prefersReducedMotion, takeHolidayDraw } from '../../utils/holiday';
import { useLanguage } from '../../contexts/LanguageContext';

interface Props {
  on: boolean; hidden: boolean; dark: boolean; pending: boolean;
  onToggle: () => void; onCalendar?: () => void;
}

export default function HolidayTree({ on, hidden, dark, pending, onToggle, onCalendar }: Props) {
  const { t } = useLanguage();
  const svg = useMemo(() => goldTreeSvg(dark ? 'bright' : 'deep', 'h'), [dark]);
  const [draw] = useState(() => !hidden && !prefersReducedMotion() && takeHolidayDraw());
  const [stage, setStage] = useState<'idle' | 'play' | 'done'>(draw ? 'idle' : 'done');
  const held = useRef(false);
  const timer = useRef(0);
  const cancel = () => window.clearTimeout(timer.current);

  useEffect(() => {
    if (stage !== 'idle') return;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setStage('play')); });
    return () => cancelAnimationFrame(frame);
  }, [stage]);
  useEffect(() => cancel, []);

  return <button id="holiday-tree" type="button" disabled={hidden}
    aria-label={onCalendar ? t(pending ? 'advent.openPending' : 'advent.open') : t(on ? 'holiday.turnOff' : 'holiday.turnOn')}
    aria-haspopup={onCalendar ? 'dialog' : undefined} aria-pressed={onCalendar ? undefined : on}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      cancel(); held.current = false;
      if (onCalendar) timer.current = window.setTimeout(() => { held.current = true; onToggle(); }, 520);
    }}
    onPointerCancel={cancel} onPointerLeave={cancel} onPointerUp={cancel}
    onContextMenu={e => { if (onCalendar) e.preventDefault(); }}
    onClick={e => {
      if (!held.current || e.detail === 0) (onCalendar ?? onToggle)();
      held.current = false;
    }}
    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 w-11 rounded-md focus-visible:ring-2 focus-visible:ring-bitter-lime ${hidden ? 'opacity-0 pointer-events-none' : ''} ${stage === 'play' ? 'hol-play' : stage === 'done' ? 'hol-done' : ''}`}
    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', userSelect: 'none' }}>
    <span className={`mx-auto block h-[38px] w-[31px] [&>svg]:h-full [&>svg]:w-full ${!on && !onCalendar ? 'opacity-30' : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
    {pending && <span aria-hidden="true" className="absolute right-0.5 top-1.5 h-2 w-2 rounded-full bg-bitter-lime ring-1 ring-forest" />}
  </button>;
}
