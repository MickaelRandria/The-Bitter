import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { PLATFORMS, providerQuery } from '../../utils/platforms';
import { readSoundtrack, withVerdict, type SoundtrackVerdict } from '../../utils/soundtrackTags';
import { cinemasOf } from '../../utils/favoriteCinemas';
import { setAdventViewing, type AdventCase, type AdventFilm } from '../../utils/advent';
import type { AdventEntry } from '../../utils/adventProgress';
import { christmasPicks } from '../../services/advent';
import { createScreening, listUpcomingScreenings } from '../../services/screenings';
import { searchMovieForImport } from '../../services/tmdb';
import type { UserProfile, Movie } from '../../types';

export interface AdventActions {
  review: (m: Movie, how: 'write' | 'dictate', saved: (m: Movie) => void) => void;
  edit: (m: Movie, saved: () => void) => void; firstFilm: () => void; update: (id: string, change: (current: Movie) => Movie) => void;
  platforms: (ids: string[]) => void; add: (id: number) => Promise<boolean>;
  details: (f: AdventFilm) => void; invite: (id: number) => void;
  cinemas: () => void; programme: () => void; ticket: () => void; space: (space: string, movie: string) => void;
}
type Question = 'firstFilm' | 'venue' | 'where' | 'review' | 'month' | 'rating' | 'sound' | 'platforms' | 'pick' | 'watch' | 'session' | 'refine' | 'outing' | 'rewatch' | 'hours' | 'space' | 'family' | 'final' | 'worst';
const ownedFilm = (profile: UserProfile, film?: AdventFilm) => profile.movies.find(m =>
  m.id === film?.id || (film?.tmdbId != null && m.tmdbId === film.tmdbId && (m.mediaType ?? 'movie') === 'movie' && m.seasonNumber == null));

export function questionFor(entry: AdventEntry, profile: UserProfile, complete: boolean, userId?: string): Question | undefined {
  const c = entry.content;
  const movie = ownedFilm(profile, c.film);
  if (entry.choice && !['final', 'hours', 'eve', 'tonight', 'friends', 'xmas'].includes(c.kind)) return;
  // « review » contient le synopsis TMDB ; seul « comment » contient l’avis de la personne.
  const review = movie && !movie.comment?.trim() ? 'review' : undefined;
  switch (c.kind) {
    case 'first': return movie && !(movie.watches?.find(w => w.id === c.film?.watchId) ?? movie.watches?.[0])?.viewingContext ? 'where' : review;
    case 'best': return review;
    case 'worst': return movie ? 'worst' : undefined;
    case 'quiz': return movie ? 'rating' : undefined;
    case 'blind': return c.film?.tmdbId && !readSoundtrack(movie?.tags).verdict ? 'sound' : undefined;
    case 'month': return c.films?.length ? 'month' : undefined;
    case 'xmas': return profile.streamingPlatforms?.length ? 'pick' : 'platforms';
    case 'actor':
    case 'genre': return c.films?.length ? 'pick' : review;
    case 'criterion': return c.films?.length ? 'refine' : undefined;
    case 'cinema': return c.slots?.length ? 'session' : 'venue';
    case 'outing': return movie ? 'outing' : undefined;
    case 'rewatch': return userId && movie ? 'rewatch' : undefined;
    case 'hours': return 'hours';
    case 'friends':
    case 'tonight': return c.film ? 'watch' : undefined;
    case 'discussion': return userId && c.spaceId && c.sharedId ? 'space' : undefined;
    case 'eve': return c.film?.tmdbId ? 'family' : undefined;
    case 'final': return complete ? 'final' : !c.film && !profile.movies.some(m => (m.mediaType ?? 'movie') === 'movie' && m.status === 'watched') ? 'firstFilm' : undefined;
  }
}

interface Props {
  kind: Question; content: AdventCase; profile: UserProfile; userId?: string;
  actions: AdventActions; onClose: () => void; onLeave: (action: () => void) => void;
  onChoice: (choice: string) => void; onRecord: (choice: string) => void; onStory: () => void; onYear: () => void;
}

export default function AdventQuestion({ kind, content: c, profile, userId, actions, onClose, onLeave, onChoice, onRecord, onStory, onYear }: Props) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('advent.q.' + kind));
  const [place, setPlace] = useState<'home' | 'cinema'>();
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string[]>(profile.streamingPlatforms ?? []);
  const [films, setFilms] = useState(c.films ?? []);
  const [picking, setPicking] = useState(kind === 'pick');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [time, setTime] = useState('');
  const [slotId, setSlotId] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const platforms = providerQuery(profile.streamingPlatforms);
  useEffect(() => {
    if (kind !== 'pick' || c.kind !== 'xmas' || (!c.classic && c.providers === platforms)) return;
    let alive = true;
    setFilms([]); setPending(true);
    christmasPicks(profile.streamingPlatforms, c.day).then(next => {
      if (alive) { setFilms(next); if (!next.length) setMessage(t('advent.noOffers')); }
    }).catch(() => { if (alive) setMessage(t('advent.retry')); }).finally(() => { if (alive) setPending(false); });
    return () => { alive = false; };
  }, [c, kind, platforms]);
  const film = c.film;
  const movie = ownedFilm(profile, film);
  const venue = movie?.watches?.find(w => w.id === film?.watchId)?.viewingContext;
  const external = (fn: () => void) => () => onLeave(fn);
  const run = async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true; setPending(true); setMessage('');
    try { await fn(); } catch { setMessage(t('advent.retry')); }
    finally { busy.current = false; setPending(false); }
  };
  const button = (label: string, click: () => void, disabled = false) =>
    <button type="button" className="av-chip" disabled={pending || disabled} onClick={click}>{label}</button>;
  const addFilms = (options: AdventFilm[]) => <div className="av-picks">{options.map(f => {
    const known = profile.movies.find(m => m.id === f.id || (f.tmdbId && m.tmdbId === f.tmdbId && (m.mediaType ?? 'movie') === 'movie'));
    return <div key={f.id}>{f.poster && <img alt="" src={f.poster} />}<b>{f.title}</b>
      {known ? button(t(known.status === 'watched' ? 'advent.seen' : 'advent.inList'), external(() => actions.details({ ...f, ...(!f.tmdbId && known.tmdbId ? { tmdbId: known.tmdbId } : {}) }))) :
        button(t('advent.add'), () => void run(async () => {
          if (!f.tmdbId || !(await actions.add(f.tmdbId))) throw Error();
          onRecord('watchlist'); setMessage(t('advent.added', { title: f.title }));
        }), !f.tmdbId)}</div>;
  })}</div>;
  const invite = () => void run(async () => {
    if (!film) return;
    const id = film.tmdbId ?? (await searchMovieForImport(film.title))?.tmdbId;
    if (id) onLeave(() => actions.invite(id)); else setMessage(t('advent.retry'));
  });
  const saveSession = () => void run(async () => {
    if (!userId || !film) return;
    const slot = c.slots?.find(s => s.id === slotId);
    const startsAt = slot?.startsAt ?? new Date(time).getTime();
    if (!Number.isFinite(startsAt) || startsAt <= Date.now()) { setMessage(t('advent.past')); return; }
    const existing = await listUpcomingScreenings(userId);
    if (!existing.some(s => s.startsAt === startsAt && s.title === film.title && s.status !== 'cancelled')) {
      const result = await createScreening(userId, { title: film.title, tmdbId: film.tmdbId, posterUrl: film.poster, startsAt,
        cinemaName: c.cinema, format: slot?.version, bookingUrl: slot?.bookingUrl, reminderOffsetsMinutes: [], status: 'scheduled' });
      if (!result.ok) throw Error();
    }
    onChoice('scheduled');
  });
  return <div {...dialog.props} className="av-question-shade" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="av-question"><div className="av-handle" />
      <p className="av-kicker">{t('advent.oneMore')}</p><h2>{picking && c.kind === 'genre' ? t('advent.pickGenre', { genre: c.genre }) : picking && c.kind === 'actor' ? t('advent.pickActor') : t('advent.q.' + (picking ? 'pick' : kind))}</h2>
      {picking ? addFilms(films) : <>
        {kind === 'where' && movie && film && <>
          <div className="av-choices">{(['cinema', 'home'] as const).map(p => <button key={p} className="av-chip" aria-pressed={place === p} onClick={() => { setPlace(p); setText(''); }}>{t('advent.' + p)}</button>)}</div>
          {place && <><label>{t(place === 'cinema' ? 'advent.whichCinema' : 'advent.whichPlatform')}
          {place === 'cinema' ? <><input list="av-cinemas" value={text} onChange={e => setText(e.target.value)} /><datalist id="av-cinemas">{cinemasOf(profile).map(v => <option key={v.id} value={v.name} />)}</datalist></> :
            <select value={text} onChange={e => setText(e.target.value)}><option value="">{t('advent.unspecified')}</option>{PLATFORMS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</label>
            {button(t('advent.save'), () => { actions.update(movie.id, current => setAdventViewing(current, film, place === 'cinema' ? { locationType: place, cinemaName: text.trim() || undefined } :
              { locationType: place, platformId: text || undefined })); onChoice(place); })}</>}
        </>}
        {(kind === 'review' || kind === 'worst') && movie && <div className="av-choices">
          {button(t('advent.write'), external(() => actions.review(movie, 'write', saved => { if (saved.comment?.trim()) onRecord('review'); })))}
          {button(t('advent.dictate'), external(() => actions.review(movie, 'dictate', saved => { if (saved.comment?.trim()) onRecord('review'); })))}
          {kind === 'worst' && button(t('advent.changeRating'), external(() => actions.edit(movie, () => onRecord('rating'))))}</div>}
        {kind === 'month' && <div className="av-picks">{c.films?.map(f => <button className="av-chip" key={f.id} onClick={() => onChoice(f.id)}>{f.poster && <img src={f.poster} alt="" />}{f.title}</button>)}</div>}
        {kind === 'rating' && movie && <div className="av-choices">{button(t('advent.keepRating', { n: film.rating.toLocaleString(language) }), () => onChoice('keep'))}
          {button(t('advent.changeRating'), external(() => actions.edit(movie, () => onRecord('rating'))))}</div>}
        {kind === 'sound' && !movie && film?.tmdbId && button(t('advent.keepSound'), () => void run(async () => {
          if (!(await actions.add(film.tmdbId!))) throw Error();
        }))}
        {kind === 'sound' && movie && <div className="av-choices">{(['unnoticed','good','memorable'] as SoundtrackVerdict[]).map(v =>
          <button key={v} className="av-chip" onClick={() => { actions.update(movie.id, current => ({ ...current, tags: withVerdict(current.tags, v) })); onChoice(v); }}>{t('soundtrack.verdict.' + v)}</button>)}</div>}
        {kind === 'platforms' && <><div className="av-choices">{PLATFORMS.map(p =>
          <button className="av-chip" aria-pressed={selected.includes(p.id)} key={p.id} onClick={() => setSelected(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids,p.id])}>{p.name}</button>)}</div>
          {button(t('advent.filter'), () => void run(async () => {
            actions.platforms(selected); onRecord('platforms');
            const results = await christmasPicks(selected, c.day);
            setFilms(results); setPicking(true);
            if (!results.length) setMessage(t('advent.noOffers'));
          }), !selected.length)}</>}
        {kind === 'watch' && film && <>{addFilms([film])}{userId && (c.kind === 'friends' || c.day === 10) && button(t('advent.invite'), invite)}</>}
        {kind === 'refine' && <div className="av-choices">{c.films?.map(f => {
          const m = profile.movies.find(v => v.id === f.id);
          return m && <button className="av-chip" key={m.id} onClick={external(() => actions.edit(m, () => onRecord('refined')))}>{m.title}</button>;
        })}</div>}
        {kind === 'venue' && <div className="av-choices">{button(t('advent.chooseCinemas'), external(actions.cinemas))}
          {userId && button(t('advent.browseTimes'), external(actions.programme))}</div>}
        {kind === 'session' && <><div className="av-choices">{c.slots?.map(s => <button className="av-chip" key={s.id} disabled={s.startsAt <= Date.now()} aria-pressed={slotId === s.id} onClick={() => setSlotId(s.id)}>{new Date(s.startsAt).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })} {s.version}</button>)}</div>
          {c.slots?.every(s => s.startsAt <= Date.now()) && <p>{t('advent.past')}</p>}
          {slotId && <a className="av-chip" href={c.slots.find(s => s.id === slotId)?.bookingUrl} target="_blank" rel="noreferrer">{t('advent.booking')}</a>}
          {userId && button(t('advent.schedule'), saveSession, !slotId)}{userId && c.day === 6 && button(t('advent.invite'), invite)}</>}
        {kind === 'outing' && movie && film && <><label>{t('advent.withWhom')}<input value={text} maxLength={120} placeholder={venue?.companions} onChange={e => setText(e.target.value)} /></label>
          {button(t('advent.save'), () => { actions.update(movie.id, current => setAdventViewing(current, film, { locationType: 'cinema', companions: text.trim() })); onChoice('company'); }, !text.trim())}
          {userId && button(t('advent.ticket'), external(actions.ticket))}</>}
        {kind === 'rewatch' && <><label>{t('advent.when')}<input type="datetime-local" value={time} onChange={e => setTime(e.target.value)} /></label>{button(t('advent.schedule'), saveSession, !time)}</>}
        {kind === 'hours' && button(t('advent.shareStory'), onStory)}
        {kind === 'space' && button(t('advent.toSpace'), external(() => actions.space(c.spaceId!, c.sharedId!)))}
        {kind === 'family' && film?.tmdbId && <>{button(t('advent.shareFilm'), () => void run(async () => {
          const url = 'https://www.themoviedb.org/movie/' + film.tmdbId;
          if (navigator.share) { try { await navigator.share({ title: film.title, url }); } catch (e) { if ((e as Error).name !== 'AbortError') setShareUrl(url); } }
          else { setShareUrl(url); try { await navigator.clipboard.writeText(url); setMessage(t('advent.copied')); } catch { /* Le lien reste sélectionnable. */ } }
        }))}{shareUrl && <a className="av-link" href={shareUrl} target="_blank" rel="noreferrer">{shareUrl}</a>}</>}
        {(kind === 'firstFilm' || (kind === 'final' && !film)) && button(t('advent.addFirst'), external(actions.firstFilm))}
        {kind === 'final' && <div className="av-choices">{button(t('advent.myStory'), onStory)}{button(t('advent.yearStory'), onYear)}</div>}
      </>}
      {message && <p role="status">{message}</p>}
      <button type="button" className="av-primary" onClick={onClose}>{t('advent.skip')}</button>
    </section>
  </div>;
}
