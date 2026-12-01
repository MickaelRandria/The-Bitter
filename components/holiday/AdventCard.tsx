import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Music2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { prefersReducedMotion } from '../../utils/holiday';
import { getSoundtrack, freshPreview } from '../../services/soundtrack';
import { trackWeight } from '../../services/blindTest';
import type { AdventCase } from '../../utils/advent';
import { caseTitle, dateLabel } from './adventPresentation';
import { goldTreeSvg } from './goldTree';

function BlindAudio({ content }: { content: AdventCase }) {
  const { t } = useLanguage();
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const track = useRef(0);
  const renewed = useRef(false);
  useEffect(() => {
    let alive = true;
    setUrl(undefined); setFailed(false); renewed.current = false;
    const film = content.film!;
    getSoundtrack(film.tmdbId!, film.title, attempt > 0).then(albums => {
      const tracks = albums.flatMap(a => a.tracks).filter(f => f.preview);
      const best = tracks.find(f => f.id === content.trackId) ?? tracks.sort((a, b) => trackWeight(b, film.title) - trackWeight(a, film.title))[0];
      if (!alive) return;
      if (best) { track.current = best.id; setUrl(best.preview!); }
      else setFailed(true);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [attempt, content]);
  return <div className="av-audio">
    {url && !failed ? <audio controls preload="none" aria-label={t('advent.listen')} src={url} onError={async e => {
      const el = e.currentTarget;
      if (renewed.current) { setFailed(true); return; }
      renewed.current = true;
      const fresh = await freshPreview(track.current).catch(() => null);
      if (el.isConnected) { if (fresh && fresh !== url) setUrl(fresh); else setFailed(true); }
    }} /> : failed ? <button className="av-chip" onClick={() => setAttempt(n => n + 1)}>{t('advent.retryAudio')}</button> :
      <span role="status"><Music2 size={16} /> {t('advent.loadingAudio')}</span>}
  </div>;
}

function Figure({ value, label, animate = false }: { value: string; label: string; animate?: boolean }) {
  const [fraction, setFraction] = useState(animate && !prefersReducedMotion() ? 0 : 1);
  useEffect(() => {
    if (!animate || prefersReducedMotion()) return;
    let frame = 0;
    const start = performance.now();
    const draw = (time: number) => {
      const progress = Math.min(1, (time - start) / 650);
      setFraction(1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [animate]);
  const shown = fraction < 1 ? (Number(value.replace(',', '.')) * fraction).toFixed(1).replace('.', value.includes(',') ? ',' : '.') : value;
  return <div><strong>{shown}</strong><small>{label}</small></div>;
}

interface Props {
  content: AdventCase; from: DOMRect; year: number; answered?: string; completed: boolean;
  total: number; replies: number; watchlistCount: number;
  onReveal: () => void; onQuiz: (choice: string) => void; onNext: () => void;
  onClose: () => void; hasQuestion: boolean; questionOpen: boolean;
}

export default function AdventCard({ content: c, from, year, answered, completed, total, replies, watchlistCount, onReveal, onQuiz, onNext, onClose, hasQuestion, questionOpen }: Props) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, dateLabel(c.day, language));
  const [phase, setPhase] = useState(prefersReducedMotion() ? 4 : 0);
  const tree = useMemo(() => goldTreeSvg('bright', 'adventfront'), []);
  const finalTree = useMemo(() => goldTreeSvg('bright', 'adventfinal'), []);
  const [skipped, setSkipped] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const latestReveal = useRef(onReveal);
  latestReveal.current = onReveal;
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setPhase(p => Math.max(p, 1))); });
    const timers = [[1150, 2], [1950, 3], [2300, 4]].map(([ms, stage]) => window.setTimeout(() => setPhase(p => Math.max(p, stage)), ms));
    return () => { cancelAnimationFrame(frame); timers.forEach(clearTimeout); };
  }, []);
  const ready = phase === 4;
  useEffect(() => { if (ready) { latestReveal.current(); closeRef.current?.focus({ preventScroll: true }); } }, [ready]);
  const game = c.kind === 'quiz' || c.kind === 'blind';
  const revealed = !game || answered !== undefined;
  const film = c.film;
  const date = film?.date && new Date(film.date + 'T12:00:00').toLocaleDateString(language, { day: 'numeric', month: 'short' });
  const decimal = (n: number) => n.toLocaleString(language, { maximumFractionDigits: 1 });
  const signed = film?.rating != null && film.publicRating != null ? film.rating - film.publicRating : undefined;
  const title = caseTitle(c, t, language, revealed);
  const poster = film?.poster ?? c.films?.[0]?.poster;
  const style = { '--start-left': from.left + 'px', '--start-top': from.top + 'px', '--start-w': from.width + 'px', '--start-h': from.height + 'px' } as React.CSSProperties;
  return <div {...dialog.props} inert={questionOpen} className={'av-opening phase-' + phase + (skipped ? ' av-instant' : '')} style={style}>
    <div className="av-scrim" />
    <div className="av-card3d"><div className="av-inner">
      <div className="av-face av-front"><small>{dateLabel(c.day, language)}</small><span className="av-drawing" dangerouslySetInnerHTML={{ __html: tree }} /><strong>{c.day}</strong></div>
      <div className="av-face av-back">
        {c.wall?.length ? <div className="av-wall">{c.wall.map((url, i) => <img alt="" key={i} src={url} />)}</div> :
          poster && <img className={'av-poster' + (game && !revealed ? ' av-blur' : '')} src={poster} alt="" />}
        <div className="av-shade" />
        {c.kind === 'final' && completed && <div className="av-final-tree hol-done" dangerouslySetInnerHTML={{ __html: finalTree }} />}
      </div>
    </div></div>
    {!ready && <button type="button" className="av-skip" aria-label={t('advent.skipAnimation')} onClick={() => { setSkipped(true); setPhase(4); }} />}
    {ready && <>
      <header className="av-top"><b>{dateLabel(c.day, language)}</b><button ref={closeRef} type="button" className="av-icon" aria-label={t('advent.close')} onClick={onClose}><X /></button></header>
      <div className="av-reveal"><div className="av-text">
        <p className="av-kicker">{t(c.firstEver ? 'advent.label.firstEver' : 'advent.label.' + c.kind, { year })}</p>
        <h2>{title}</h2>
        {!game && film && c.kind !== 'actor' && <p className="av-meta">{[film.year, film.director].filter(Boolean).join(' · ')}</p>}
        {c.kind === 'xmas' && <div className="av-lines">{c.films?.map(f => <div key={f.id}>{f.poster && <img src={f.poster} alt="" />}<b>{f.title}</b><small>{f.year}</small></div>)}</div>}
        {c.kind === 'genre' && <div className="av-genre"><span className="av-ring" style={{ '--percent': c.percent + '%' } as React.CSSProperties}>{c.percent}%</span><p>{t('advent.genreLine', { name: c.name })}</p></div>}
        {c.kind === 'cinema' && <p>{c.slots?.length ? c.cinema + ' · ' + t('advent.slots', { n: c.count }) : t('advent.noShowtimes')}</p>}
        {c.kind === 'outing' && c.cinema && <p>{c.cinema}</p>}
        {c.kind === 'discussion' && <p>{t('advent.debateLine', { n: c.count, name: c.name })}</p>}
        {c.kind === 'final' && <p>{t(completed ? 'advent.finalDone' : 'advent.finalLeft')}</p>}
        {game && <>{c.kind === 'blind' && !revealed && <BlindAudio content={c} />}
          <p aria-live="polite">{revealed ? t(answered === c.correct ? 'advent.correct' : 'advent.wrong', { answer: c.kind === 'quiz' ? decimal(Number(c.correct)) : c.correct }) :
            t(c.kind === 'blind' ? 'advent.blindHint' : 'advent.quizHint')}</p>
          <div className="av-options">{c.options?.map(opt => <button key={opt} disabled={revealed}
            className={revealed && opt === c.correct ? 'correct' : ''} onClick={() => onQuiz(opt)}>{c.kind === 'quiz' ? decimal(Number(opt)) : opt}</button>)}</div></>}
        <div className="av-figures">
          {['first', 'best', 'worst'].includes(c.kind) && film?.rating != null && <Figure value={decimal(film.rating)} label={t('advent.rating')} animate={!skipped} />}
          {date && ['first', 'best', 'worst', 'outing', 'rewatch'].includes(c.kind) && <Figure value={date} label={t('advent.watched')} />}
          {c.kind === 'best' && signed !== undefined && <Figure value={(signed >= 0 ? '+' : '') + decimal(signed)} label={t('advent.vsPublic')} />}
          {c.count != null && ['first','month','actor','friends','rewatch'].includes(c.kind) && <Figure value={String(c.count)} label={t(c.kind === 'friends' ? 'advent.friends' : c.kind === 'rewatch' ? 'advent.viewings' : 'advent.films')} />}
          {c.kind === 'month' && c.cinemaCount > 0 && <Figure value={String(c.cinemaCount)} label={t('advent.inCinema')} />}
          {c.kind === 'final' && <><Figure value={String(total)} label={t('advent.doorCount')} /><Figure value={String(replies)} label={t('advent.replies')} /><Figure value={String(watchlistCount)} label={t('advent.toWatch')} /></>}
          {c.average != null && <Figure value={decimal(c.average)} label={t('advent.average')} />}
        </div>
        <button className="av-primary" onClick={hasQuestion && revealed ? onNext : onClose}>{t(!revealed ? 'advent.skip' : hasQuestion ? 'advent.continue' : 'advent.finish')}</button>
      </div></div>
    </>}
  </div>;
}
