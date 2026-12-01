import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Snowflake, X } from 'lucide-react';
import type { UserProfile } from '../../types';
import type { SharedSpace } from '../../services/supabase';
import { resolveAdventCase } from '../../services/advent';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { calendarHistory } from '../../utils/calendarAgenda';
import { adventAvailable, adventEntries, readAdventEntry, saveAdventEntry, type AdventEntry } from '../../utils/adventProgress';
import { goldTreeSvg } from './goldTree';
import { casePoster, dateLabel } from './adventPresentation';
import AdventCard from './AdventCard';
import AdventQuestion, { questionFor, type AdventActions } from './AdventQuestion';
import './advent.css';

const AdventStory = lazy(() => import('./AdventStory'));
const YearStories = lazy(() => import('../yearStories/YearStoriesSheet'));
interface Props {
  profile: UserProfile; date: Date; dark: boolean; snow: boolean; userId?: string; spaces: SharedSpace[];
  actions: AdventActions; onToggleSnow: () => void; onClose: () => void; onToast: (message: string) => void;
}
export default function AdventCalendar({ profile, date, dark, snow, userId, spaces, actions, onToggleSnow, onClose, onToast }: Props) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('advent.title'));
  const year = date.getFullYear();
  const available = adventAvailable(date);
  const scope = profile.id;
  const entries = useMemo(() => adventEntries(scope, year), [scope, year, date]);
  const opened = useMemo(() => entries.filter(e => e.opened), [entries]);
  const [active, setActive] = useState<{ entry: AdventEntry; rect: DOMRect }>();
  const [question, setQuestion] = useState<ReturnType<typeof questionFor>>();
  const [story, setStory] = useState<'all' | 'hours' | 'year'>();
  const [loading, setLoading] = useState(0);
  const [hint, setHint] = useState('');
  const [flash, setFlash] = useState<number>();
  const attempt = useRef(0);
  const lock = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => () => { ++attempt.current; }, []);
  const lit = useMemo(() => new Set(opened.map(e => e.content.day)), [opened]);
  const svg = useMemo(() => goldTreeSvg(dark ? 'bright' : 'deep', 'adventgrid', 'parts', lit, flash), [lit, dark, flash]);
  const latest = active && entries.find(e => e.content.day === active.entry.content.day);
  const entry = active && { ...(latest ?? active.entry), content: active.entry.content };
  const complete = opened.length === 24;
  const q = entry && questionFor(entry, profile, complete, userId);
  const choose = async (day: number, tile: HTMLButtonElement) => {
    const now = new Date();
    if (day > adventAvailable(now) || now.getFullYear() !== year) { setHint(t('advent.locked', { date: dateLabel(day, language) })); return; }
    if (lock.current) return;
    lock.current = true;
    const token = ++attempt.current;
    const rect = tile.getBoundingClientRect();
    setHint(''); setFlash(undefined); setLoading(day);
    try {
      let next = readAdventEntry(scope, year, day);
      if (!next) {
        const content = await resolveAdventCase(day, { profile, userId, spaces, entries }, now);
        if (attempt.current !== token || new Date().getFullYear() !== year || day > adventAvailable()) return;
        next = saveAdventEntry(scope, year, content);
      }
      setActive({ entry: next, rect });
    } catch { if (attempt.current === token) setHint(t('advent.retry')); }
    finally { if (attempt.current === token) { lock.current = false; setLoading(0); } }
  };
  const finish = () => {
    if (active) {
      if (!active.entry.opened && readAdventEntry(scope, year, active.entry.content.day)?.opened) setFlash(active.entry.content.day);
      const day = active.entry.content.day;
      requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('[data-day="' + day + '"]')?.focus({ preventScroll: true }));
    }
    setQuestion(undefined); setActive(undefined);
  };
  const update = (patch: Partial<Omit<AdventEntry, 'content'>>) => {
    if (entry) saveAdventEntry(scope, year, entry.content, patch);
  };
  const missed = Array.from({ length: Math.min(date.getDate() - 1, 24) }, (_, i) => i + 1).filter(d => !lit.has(d)).length;
  return <>
    <div {...dialog.props} inert={!!active || !!story} className="av-shade-grid" style={story ? { display: 'none', zIndex: 0 } : undefined} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="av-grid-sheet"><div className="av-handle" />
        <header><div><p className="av-kicker">{t('advent.december')}</p><h1>{t('advent.gridTitle')}</h1></div>
          <button type="button" className="av-snow" aria-pressed={snow} onClick={onToggleSnow}><Snowflake size={15} />{t('advent.snow')}</button>
          <button type="button" className="av-icon" aria-label={t('advent.close')} onClick={onClose}><X /></button></header>
        <div className="av-progress"><div className="av-tree" dangerouslySetInnerHTML={{ __html: svg }} />
          <div><b>{t(opened.length === 1 ? 'advent.oneBranch' : 'advent.branches', { n: opened.length })}</b><p>{t('advent.treeHelp')}</p></div></div>
        <div className="av-grid-head"><b className="av-kicker">{t('advent.doors')}</b>{missed > 0 && <small>{t('advent.missed', { n: missed })}</small>}</div>
        <div ref={grid} className="av-grid">{Array.from({ length: 24 }, (_, i) => {
          const day = i + 1;
          const previous = opened.find(e => e.content.day === day);
          const state = previous ? 'opened' : day > available ? 'locked' : day === date.getDate() ? 'today' : 'missed';
          const poster = previous && casePoster(previous.content);
          return <button type="button" key={day} data-day={day} className={'av-tile ' + state}
            aria-label={dateLabel(day, language) + ' · ' + t('advent.state.' + state)} aria-busy={loading === day}
            onClick={e => void choose(day, e.currentTarget)}>
            {poster && <img alt="" src={poster} />}{loading === day ? <Loader2 className="animate-spin" size={18} /> : <span>{day}</span>}
          </button>;
        })}</div>
        {complete && <button className="av-primary" onClick={() => setStory('all')}>{t('advent.myStory')}</button>}
        <p className="av-grid-foot" role="status">{hint || (loading ? t('advent.loading') : available < 24 ? t('advent.tomorrow', { date: dateLabel(available + 1, language) }) : t('advent.until'))}</p>
      </section>
    </div>
    {active && entry && !story && <AdventCard content={entry.content} from={active.rect} year={year}
      answered={entry.answer} completed={complete} total={opened.length} replies={opened.filter(e => e.answer !== undefined || e.choice !== undefined).length}
      watchlistCount={profile.movies.filter(m => m.status === 'watchlist' && (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null).length} hasQuestion={!!q} questionOpen={!!question} onClose={finish}
      onReveal={() => { if (!entry.opened) update({ opened: true }); }}
      onQuiz={answer => update({ answer })} onNext={() => setQuestion(q)} />}
    {question && entry && !story && <AdventQuestion kind={question} content={entry.content} profile={profile} userId={userId} actions={actions}
      onClose={finish} onRecord={choice => update({ choice })} onChoice={choice => { update({ choice }); finish(); }} onLeave={fn => { onClose(); fn(); }}
      onStory={() => setStory(question === 'hours' ? 'hours' : 'all')} onYear={() => setStory('year')} />}
    {story && <Suspense fallback={<div className="av-story-loading" role="status">{t('advent.loading')}</div>}>
      {story === 'year' ? <YearStories year={year} movies={profile.movies} history={calendarHistory(profile.movies)} firstName={profile.firstName}
        onToast={onToast} onClose={() => { setStory(undefined); finish(); }} /> :
        <AdventStory entries={story === 'hours' && entry ? [entry] : opened} year={year} onClose={() => { setStory(undefined); finish(); }} />}
    </Suspense>}
  </>;
}
