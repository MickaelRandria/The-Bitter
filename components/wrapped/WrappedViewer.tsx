import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Volume2, VolumeX, X } from 'lucide-react';
import type { Movie } from '../../types';
import { haptics } from '../../utils/haptics';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import { shareImage } from '../../utils/shareImage';
import { useBackdrops, backdropKey } from '../../services/backdrops';
import { loadActorPhotos } from '../../services/actorPhotos';
import { listPastScreenings } from '../../services/screenings';
import { ensurePosterFonts } from '../yearStories/renderYearPoster';
import {
  computeWrapped,
  fr1,
  releaseCandidates,
  releasedThisYear,
  WRAPPED_RELEASES_MIN,
  WRAPPED_YEAR,
  yearFilms,
  type WrappedFilm,
  type WrappedScope,
} from './wrappedData';
import { frReleaseDates } from '../../services/frRelease';
import { filmKey, saveYearLists } from '../../services/yearLists';
import WrappedTalk from './WrappedTalk';
import { recapFilms, renderWrappedHeart, renderWrappedRecap } from './renderWrappedStory';
import { isMusicMuted, setMusicMuted, startMusic, stopMusic, switchMusic } from './wrappedAudio';

/**
 * Le Wrapped 2026 : l'année de cinéma en stories, puis la conversation qui
 * compose le top du cœur.
 *
 * Les écrans sont dessinés sur une toile de 400 × 711 (9:16) mise à l'échelle de
 * l'écran : les grands chiffres gardent leurs proportions sur tous les téléphones.
 * Les écrans de chiffres avancent seuls ; on touche à droite pour passer, à gauche
 * pour revenir. Le récap, « Et ton cœur ? » et la conversation attendent un geste.
 */

const W = 400;
const H = 711;
const GREEN = '#102819';
const INK = '#101710';
const CREAM = '#F1EDE1';
const GREEN2 = '#1B3825';
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const CSS = `
.wr-root{font-family:Inter,system-ui,sans-serif;color:${CREAM}}
.wr-anton{font-family:Anton,Impact,'Arial Narrow',sans-serif;font-weight:400}
.wr-in{animation:wrIn .8s cubic-bezier(.2,.8,.2,1) both}
@keyframes wrIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.wr-fade{animation:wrFade 1.6s ease-out both}
@keyframes wrFade{from{opacity:0}to{opacity:.55}}
.wr-zoom{animation:wrZoom 3.2s cubic-bezier(.25,.6,.2,1) both}
@keyframes wrZoom{from{opacity:0;transform:scale(1.12)}20%{opacity:1}to{opacity:1;transform:scale(1)}}
.wr-poster{animation-name:wrIn,none;animation-duration:.5s,.9s;animation-fill-mode:both,both}
.wr-out{animation-name:wrIn,wrOut}
@keyframes wrOut{to{opacity:.14;filter:grayscale(1);transform:scale(.94)}}
.wr-card{animation:wrCard 4.3s ease both}
@keyframes wrCard{0%,86%{opacity:1}100%{opacity:0}}
.wr-up{animation:wrUp 1s cubic-bezier(.2,.8,.2,1) both}
@keyframes wrUp{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}
.wr-bar{transform-origin:0 50%;animation:wrBar linear both}
@keyframes wrBar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.wr-grain{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E");opacity:.08;mix-blend-mode:overlay}
@media (prefers-reduced-motion:reduce){.wr-root *{animation-duration:.01s!important;animation-delay:0s!important}}
`;

/** Les onze arcs emboîtés de l'identité du Wrapped. */
const Arcs: React.FC<{ size: number }> = ({ size }) => (
  <svg viewBox="0 0 160 130" width={size} height={(size * 130) / 160} aria-hidden="true">
    {Array.from({ length: 11 }, (_, i) => (
      <path
        key={i}
        d={`M ${34 + 3 * i} ${110 - 2 * i} C ${-10 + 8 * i} ${10 + 4 * i}, ${142 - 4 * i} ${-20 + 9 * i}, ${128 - 3 * i} ${110 - 4 * i}`}
        fill="none"
        stroke={CREAM}
        strokeWidth="1.7"
        strokeLinecap="round"
        className="wr-in"
        style={{ animationDelay: `${0.2 + i * 0.08}s` }}
      />
    ))}
  </svg>
);

/** Un texte rempli d'une image (l'image du film dans les chiffres). */
const ImageText: React.FC<{ src?: string | null; color: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({
  src,
  color,
  className = '',
  style,
  children,
}) => (
  <div
    className={`wr-anton ${className}`}
    style={{
      ...style,
      ...(src
        ? { backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'center 40%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }
        : { color }),
    }}
  >
    {children}
  </div>
);

const Head: React.FC<{ center?: boolean; dark?: boolean }> = ({ center, dark }) => (
  <div className={`absolute left-[30px] right-[30px] top-[52px] flex items-center ${center ? 'justify-center' : 'justify-between'}`} style={{ color: dark ? GREEN : CREAM }}>
    <span className="text-[17px] font-black leading-none tracking-[-0.05em]">The Bitter</span>
    {!center && <span className="text-[9px] tracking-[0.2em]">WRAPPED {WRAPPED_YEAR}</span>}
  </div>
);

type Slide = { id: string; bg: string; dur: number; node: React.ReactNode; wait?: boolean; dark?: boolean };

interface Props {
  movies: Movie[];
  firstName?: string;
  userId?: string;
  onClose: () => void;
  onOptOut: () => void;
  onToast?: (message: string) => void;
}

export default function WrappedViewer({ movies, firstName, userId, onClose, onOptOut, onToast }: Props) {
  const [screenings, setScreenings] = useState<{ count: number; tmdb: Set<number>; ids: (number | undefined)[] } | null>(null);
  /** Toute l'année, ou seulement les sorties françaises de l'année (choisi à l'ouverture). */
  const [scope, setScope] = useState<WrappedScope>('year');
  const [fr, setFr] = useState<Map<number, string | null> | null>(null);
  const [index, setIndex] = useState(0);
  const [talk, setTalk] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [photos, setPhotos] = useState<Record<string, string | null>>({});
  const [scale, setScale] = useState(1);
  const [muted, setMuted] = useState(isMusicMuted);
  /** Couleur de l'écran de la conversation, pour que les bords de l'écran la suivent. */
  const [talkBg, setTalkBg] = useState('#080e0a');

  useEffect(() => () => stopMusic(), []);

  useEffect(() => {
    void ensurePosterFonts();
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    listPastScreenings(userId, new Date(WRAPPED_YEAR, 0, 1).toISOString())
      .then((list) => {
        if (!alive) return;
        const year = list.filter((s) => new Date(s.startsAt).getFullYear() === WRAPPED_YEAR && s.status !== 'cancelled');
        setScreenings({ count: year.length, tmdb: new Set(year.map((s) => s.tmdbId).filter((id): id is number => !!id)), ids: year.map((s) => s.tmdbId) });
      })
      .catch(() => alive && setScreenings({ count: 0, tmdb: new Set(), ids: [] }));
    return () => {
      alive = false;
    };
  }, [userId]);

  // Les dates de sortie en France : elles décident si le Wrapped des sorties est proposé.
  useEffect(() => {
    let alive = true;
    frReleaseDates(releaseCandidates(movies))
      .then((map) => alive && setFr(map))
      .catch(() => alive && setFr(new Map()));
    return () => {
      alive = false;
    };
  }, [movies]);
  const releases = useMemo(() => (fr ? yearFilms(movies).filter(releasedThisYear(fr)) : []), [movies, fr]);
  const offerReleases = releases.length >= WRAPPED_RELEASES_MIN;
  const R = scope === 'releases' && !!fr;

  const stats = useMemo(() => {
    if (!R) return computeWrapped(movies, screenings?.count ?? null);
    const ids = new Set(releases.map((m) => m.tmdbId).filter(Boolean));
    const count = screenings ? screenings.ids.filter((id) => id && ids.has(id)).length : null;
    return computeWrapped(movies, count, releasedThisYear(fr!));
  }, [movies, screenings, R, fr, releases]);
  /** « vus en 2026 » ou « sortis en 2026 », selon le Wrapped choisi. */
  const seenIn = R ? `sortis en ${WRAPPED_YEAR}` : `vus en ${WRAPPED_YEAR}`;
  const topLabel = R ? `MON TOP 5 DES SORTIES ${WRAPPED_YEAR}` : `MON TOP 5 DE ${WRAPPED_YEAR}`;
  // Les images des films affichés d'abord (film de l'année, top 5, réalisateur,
  // acteur, genre), puis les mieux notés : ce sont eux que la conversation montre.
  const works = useMemo(() => {
    if (!stats) return [];
    const featured = [stats.best, ...stats.top5, stats.director?.film, stats.actor?.film, stats.genre?.film];
    const ids: number[] = [];
    for (const f of [...featured, ...stats.films]) {
      if (f?.tmdbId && !ids.includes(f.tmdbId)) ids.push(f.tmdbId);
      if (ids.length >= 40) break;
    }
    return ids.map((tmdbId) => ({ tmdbId, mediaType: 'movie' as const }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats?.films]);
  const backdropMap = useBackdrops(works);
  const backdropOf = (f?: WrappedFilm | null) => (f?.tmdbId ? backdropMap.get(backdropKey({ tmdbId: f.tmdbId, mediaType: 'movie' })) ?? null : null);
  const backdropsById = useMemo(() => {
    const map = new Map<number, string | null>();
    for (const w of works) if (w.tmdbId) map.set(w.tmdbId, backdropMap.get(backdropKey(w)) ?? null);
    return map;
  }, [works, backdropMap]);

  useEffect(() => {
    if (!stats) return;
    const names: string[] = [];
    const ids = new Map<string, number>();
    for (const p of [stats.director, stats.actor]) {
      if (!p) continue;
      names.push(p.name);
      if (p.id) ids.set(p.name, p.id);
    }
    if (names.length) loadActorPhotos(names, ids).then(setPhotos).catch(() => undefined);
  }, [stats?.director?.name, stats?.actor?.name]);

  // Le récap B, préparé un écran à l'avance : à l'écran, c'est l'image qu'on partage.
  const [recap, setRecap] = useState<{ key: string; url: string } | null>(null);
  const recapKey = stats ? `${scope}|${stats.films.length}|${recapFilms(stats).map((f) => (backdropOf(f) ? 1 : 0)).join('')}` : '';
  const makeRecap = async () => {
    if (!stats) return null;
    if (recap?.key === recapKey) return recap.url;
    const url = await renderWrappedRecap(stats, firstName, recapFilms(stats).map((f) => backdropOf(f)), R ? `MES SORTIES ${WRAPPED_YEAR}` : undefined);
    setRecap({ key: recapKey, url });
    return url;
  };

  const shareRecap = async () => {
    if (!stats || sharing) return;
    haptics.medium();
    setSharing(true);
    try {
      const url = (await makeRecap())!;
      const outcome = await shareImage(url, 'the-bitter-wrapped-2026.png', { title: 'Mon Wrapped 2026', text: 'Mon année de cinéma sur The Bitter' });
      if (outcome === 'downloaded') onToast?.('Image enregistrée');
    } catch {
      onToast?.('Le partage n’a pas pu se faire');
    } finally {
      setSharing(false);
    }
  };
  const shareHeart = async (final: WrappedFilm, rest: WrappedFilm[], line: string) => {
    if (sharing) return;
    haptics.medium();
    setSharing(true);
    try {
      const url = await renderWrappedHeart(final, rest, backdropOf(final), rest.map((f) => backdropOf(f)), topLabel);
      const outcome = await shareImage(url, 'the-bitter-top-du-coeur-2026.png', { title: 'Mon top du cœur 2026', text: 'Mon film de l’année sur The Bitter' });
      if (outcome === 'downloaded') onToast?.('Image enregistrée');
    } catch {
      onToast?.('Le partage n’a pas pu se faire');
    } finally {
      setSharing(false);
    }
  };

  const slides: Slide[] = useMemo(() => {
    if (!stats) return [];
    const best = stats.best;
    const list: Slide[] = [];
    const days = Math.floor(stats.hours / 24);
    const restH = stats.hours % 24;

    list.push({
      id: 'intro',
      bg: GREEN,
      dur: 0,
      wait: true,
      node: (
        <>
          <div className="absolute left-0 right-0 top-[120px] flex justify-center">
            <Arcs size={230} />
          </div>
          <p className="wr-in absolute left-0 right-0 top-[340px] text-center text-[34px] font-black tracking-[-0.05em]" style={{ animationDelay: '1.2s' }}>
            The Bitter
          </p>
          <p className="wr-in absolute left-0 right-0 top-[388px] text-center text-[11px] tracking-[0.3em]" style={{ animationDelay: '1.4s' }}>
            WRAPPED {WRAPPED_YEAR}
          </p>
          <p className="wr-in absolute left-[40px] right-[40px] top-[440px] text-center text-[17px] leading-snug text-[#F1EDE1]/85" style={{ animationDelay: '1.8s' }}>
            {firstName ? `${firstName}, ton` : 'Ton'} année de cinéma est prête.
          </p>
          <div className="wr-in absolute bottom-[34px] left-[34px] right-[34px] space-y-2" style={{ animationDelay: '2.2s' }}>
            <button
              type="button"
              data-tap="ignore"
              onClick={() => {
                setScope('year');
                startMusic();
                go(1);
              }}
              className="h-[52px] w-full rounded-full text-[16px] font-semibold"
              style={{ background: CREAM, color: GREEN }}
            >
              {offerReleases ? 'Toute mon année' : 'C’est parti'}
            </button>
            {offerReleases && (
              <button
                type="button"
                data-tap="ignore"
                onClick={() => {
                  setScope('releases');
                  startMusic();
                  go(1);
                }}
                className="h-[52px] w-full rounded-full border border-[#F1EDE1]/45 text-[16px] font-semibold"
              >
                Seulement les sorties {WRAPPED_YEAR} · {releases.length} films
              </button>
            )}
            <button type="button" data-tap="ignore" onClick={onOptOut} className="h-10 w-full text-[13px] font-medium text-[#F1EDE1]/65">
              Je ne veux pas le voir
            </button>
          </div>
        </>
      ),
    });

    list.push({
      id: 'films',
      bg: CREAM,
      dur: 4800,
      dark: true,
      node: (
        <div style={{ color: GREEN2 }}>
          <Head center dark />
          <h1 className="wr-in absolute left-0 right-0 top-[118px] text-center text-[34px] font-black leading-[1.02] tracking-[-0.03em]" style={{ animationDelay: '0.1s' }}>
            TON ANNÉE
            <br />
            EN FILMS
          </h1>
          <div className="wr-up wr-anton absolute left-[-20px] right-[-20px] top-[226px] whitespace-nowrap text-center leading-[0.86] tracking-[-0.03em]" style={{ fontSize: stats.films.length >= 100 ? 330 : 380, animationDelay: '0.4s' }}>
            {stats.films.length}
          </div>
          <p className="wr-in absolute left-[30px] top-[560px] text-[46px] font-semibold leading-none tracking-[-0.02em]" style={{ animationDelay: '1s' }}>
            films vus
          </p>
        </div>
      ),
    });

    if (stats.hours >= 10) {
      list.push({
        id: 'hours',
        bg: INK,
        dur: 4200,
        node: (
          <>
            <Head />
            <div className="absolute left-[30px] right-[30px] top-[78px] h-px bg-[#F1EDE1]/60" />
            <p className="wr-in absolute left-[32px] top-[220px] text-[23px] font-extrabold tracking-[0.01em]" style={{ animationDelay: '0.2s' }}>
              TU AS CONSACRÉ
            </p>
            <div className="wr-up absolute left-[26px] top-[254px] whitespace-nowrap text-[180px] font-black leading-[0.8] tracking-[-0.045em]" style={{ animationDelay: '0.5s' }}>
              {stats.hours}
            </div>
            <p className="wr-in absolute left-[32px] top-[414px] text-[23px] font-extrabold tracking-[0.01em]" style={{ animationDelay: '0.9s' }}>
              HEURES DE FILMS.
            </p>
            <div className="absolute left-[32px] top-[474px] h-px w-[90px] bg-[#F1EDE1]/60" />
            {days > 0 && (
              <p className="wr-in absolute left-[32px] right-[32px] top-[490px] text-[16px] text-[#F1EDE1]/85" style={{ animationDelay: '1.4s' }}>
                L’équivalent de {days} jour{days > 1 ? 's' : ''}
                {restH ? ` et ${restH} heure${restH > 1 ? 's' : ''}` : ''}.
              </p>
            )}
            <p className="absolute bottom-[34px] left-[32px] right-[32px] text-[11px] leading-[1.5] text-[#F1EDE1]/60">
              Estimation d’après la durée des {stats.films.length} films {seenIn}.
            </p>
          </>
        ),
      });
    }

    if (stats.screenings && stats.screenings > 0) {
      const big = backdropOf(stats.films.find((f) => f.tmdbId && screenings?.tmdb.has(f.tmdbId)) ?? best);
      list.push({
        id: 'cinema',
        bg: CREAM,
        dur: 4500,
        dark: true,
        node: (
          <div style={{ color: GREEN2 }}>
            <Head center dark />
            <p className="wr-in absolute left-0 right-0 top-[104px] text-center text-[14px] font-medium" style={{ animationDelay: '0.1s' }}>
              Cette année, tu as retrouvé
            </p>
            <h1 className="wr-in absolute left-0 right-0 top-[126px] text-center text-[30px] font-black leading-[1.02] tracking-[-0.03em]" style={{ animationDelay: '0.3s' }}>
              LE GRAND
              <br />
              ÉCRAN
            </h1>
            <ImageText src={big} color={GREEN2} className="wr-up absolute left-0 right-0 top-[220px] whitespace-nowrap text-center leading-[0.9]" style={{ fontSize: 330, animationDelay: '0.6s' }}>
              {stats.screenings}
            </ImageText>
            <p className="wr-in absolute left-[30px] top-[586px] text-[46px] font-semibold leading-none" style={{ animationDelay: '1.1s' }}>
              {stats.screenings > 1 ? 'fois.' : 'fois.'}
            </p>
            <p className="absolute bottom-[30px] left-[30px] right-[30px] text-[11px] text-[#1B3825]/70">Séances enregistrées avec un billet ou dans ton calendrier.</p>
          </div>
        ),
      });
    }

    list.push({
      id: 'best',
      bg: GREEN,
      dur: 5000,
      node: (
        <>
          <Head />
          <p className="wr-in absolute left-[30px] top-[104px] text-[13px] tracking-[0.22em]" style={{ animationDelay: '0.1s' }}>
            TON FILM DE L’ANNÉE
          </p>
          <ImageText src={backdropOf(best)} color={CREAM} className="wr-up absolute left-[10px] right-0 top-[150px] whitespace-nowrap leading-[0.86]" style={{ fontSize: 330, animationDelay: '0.3s' }}>
            01
          </ImageText>
          <h1 className="wr-in wr-anton absolute left-[30px] right-[30px] top-[470px] uppercase leading-[1.02]" style={{ fontSize: Math.min(54, Math.floor(620 / Math.max(6, best.title.length))), animationDelay: '1s' }}>
            {best.title}
          </h1>
          <p className="wr-in absolute left-[30px] top-[600px] text-[13px] tracking-[0.12em] text-[#F1EDE1]/80" style={{ animationDelay: '1.4s' }}>
            {fr1(best.note)} / 10 · TA MEILLEURE NOTE
          </p>
          <span className="absolute bottom-[30px] right-[30px] text-[22px] font-extrabold" style={{ color: CREAM }}>
            B.
          </span>
        </>
      ),
    });

    list.push({
      id: 'top5',
      bg: GREEN,
      dur: 5600,
      node: (
        <>
          <Head />
          <p className="wr-in absolute left-[30px] top-[100px] text-[13px] tracking-[0.22em]" style={{ animationDelay: '0.1s' }}>
            MON TOP 5
          </p>
          <div className="absolute left-[30px] right-[30px] top-[136px] space-y-[14px]">
            {stats.top5.map((f, i) => (
              <div key={f.id} className="wr-in flex items-center gap-3" style={{ animationDelay: `${0.3 + i * 0.25}s` }}>
                <span className="wr-anton w-[50px] text-[44px] leading-none text-[#F1EDE1]/90">{i + 1}</span>
                {f.poster ? <img src={resizeTmdbImage(f.poster, 'w154')} alt="" className="h-[84px] w-14 shrink-0 object-cover" /> : <span className="h-[84px] w-14 shrink-0 bg-[#1B3825]" />}
                <div className="min-w-0 flex-1">
                  <p className="wr-anton truncate text-[22px] uppercase leading-tight">{f.title}</p>
                  <p className="text-[12px] text-[#F1EDE1]/70">{[f.director, f.year].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-[20px] font-extrabold">{fr1(f.note)}</span>
              </div>
            ))}
          </div>
        </>
      ),
    });

    if (stats.director) {
      const p = photos[stats.director.name];
      list.push({
        id: 'director',
        bg: GREEN,
        dur: 4500,
        node: (
          <>
            <Head />
            <div className="wr-fade absolute left-[145px] top-[96px] h-[370px] w-[225px] overflow-hidden" style={{ background: CREAM, animationName: 'wrIn' }}>
              {(p || backdropOf(stats.director.film)) && (
                <img
                  src={p ? `https://image.tmdb.org/t/p/w342${p}` : backdropOf(stats.director.film)!}
                  alt=""
                  className="h-full w-full object-cover"
                  style={{ objectPosition: '50% 18%', filter: 'grayscale(1) contrast(1.12)', mixBlendMode: 'multiply' }}
                />
              )}
              <div className="absolute inset-0" style={{ background: GREEN, mixBlendMode: 'screen' }} />
            </div>
            <div className="wr-up wr-anton absolute left-[22px] top-[244px] text-[280px] leading-[0.86]" style={{ animationDelay: '0.4s' }}>
              01
            </div>
            <p className="wr-in absolute left-[30px] top-[508px] text-[12px] tracking-[0.24em]" style={{ animationDelay: '0.9s' }}>
              TON RÉALISATEUR N°1
            </p>
            <h1 className="wr-in wr-anton absolute left-[30px] right-[30px] top-[526px] uppercase leading-[1.05]" style={{ fontSize: Math.min(42, Math.floor(560 / Math.max(8, stats.director.name.length))), animationDelay: '1.1s' }}>
              {stats.director.name}
            </h1>
            <div className="wr-in absolute left-[30px] top-[596px] flex gap-5" style={{ animationDelay: '1.4s' }}>
              <div>
                <p className="text-[30px] font-extrabold leading-none">{stats.director.count}</p>
                <p className="mt-1 text-[11px] text-[#F1EDE1]/75">films vus</p>
              </div>
              <div className="w-px bg-[#F1EDE1]/40" />
              <div>
                <p className="text-[30px] font-extrabold leading-none">
                  {fr1(stats.director.avg)}
                  <span className="text-[13px] font-normal"> / 10</span>
                </p>
                <p className="mt-1 text-[11px] text-[#F1EDE1]/75">ta moyenne sur ses films</p>
              </div>
            </div>
          </>
        ),
      });
    }

    if (stats.actor) {
      const p = photos[stats.actor.name];
      list.push({
        id: 'actor',
        bg: CREAM,
        dur: 4200,
        dark: true,
        node: (
          <div style={{ color: GREEN2 }}>
            <Head center dark />
            <p className="wr-in absolute left-0 right-0 top-[100px] text-center text-[14px] font-medium" style={{ animationDelay: '0.1s' }}>
              LE VISAGE DE
            </p>
            <h1 className="wr-in absolute left-0 right-0 top-[120px] text-center text-[30px] font-black tracking-[-0.03em]" style={{ animationDelay: '0.3s' }}>
              TON ANNÉE
            </h1>
            <div className="wr-in absolute left-[70px] right-[70px] top-[180px] h-[320px] overflow-hidden" style={{ background: GREEN2, animationDelay: '0.5s' }}>
              {(p || backdropOf(stats.actor.film)) && (
                <img src={p ? `https://image.tmdb.org/t/p/w342${p}` : backdropOf(stats.actor.film)!} alt="" className="h-full w-full object-cover" style={{ objectPosition: '50% 20%', filter: 'grayscale(1)' }} />
              )}
            </div>
            <h2 className="wr-in wr-anton absolute left-[20px] right-[20px] top-[516px] text-center uppercase leading-none" style={{ fontSize: Math.min(44, Math.floor(600 / Math.max(8, stats.actor.name.length))), animationDelay: '1s' }}>
              {stats.actor.name}
            </h2>
            <p className="wr-in absolute left-0 right-0 top-[580px] text-center text-[26px] font-black" style={{ animationDelay: '1.3s' }}>
              {stats.actor.count} FILMS
            </p>
            <p className="wr-in absolute left-0 right-0 top-[616px] text-center text-[14px]" style={{ animationDelay: '1.5s' }}>
              avec {stats.actor.name.split(' ')[0]}, cette année.
            </p>
          </div>
        ),
      });
    }

    if (stats.genre) {
      list.push({
        id: 'genre',
        bg: GREEN,
        dur: 4200,
        node: (
          <>
            <Head />
            <p className="wr-in absolute left-[30px] top-[102px] text-[12px] tracking-[0.22em]" style={{ animationDelay: '0.1s' }}>
              TON GENRE DE PRÉDILECTION
            </p>
            {/* Sans image du film, pas de bandeau crème vide : le titre reste seul sur le vert. */}
            {backdropOf(stats.genre.film) && (
              <div className="wr-in absolute left-0 right-0 top-[130px] h-[254px] overflow-hidden" style={{ background: CREAM, animationDelay: '0.3s' }}>
                <img src={backdropOf(stats.genre.film)!} alt="" className="h-full w-full object-cover" style={{ filter: 'grayscale(1) contrast(1.1)', mixBlendMode: 'multiply' }} />
                <div className="absolute inset-0" style={{ background: GREEN, mixBlendMode: 'screen' }} />
              </div>
            )}
            <h1
              className="wr-up wr-anton absolute left-[-10px] right-[-10px] top-[338px] whitespace-nowrap text-center uppercase leading-[0.86]"
              style={{ fontSize: Math.min(118, Math.floor(700 / Math.max(4, stats.genre.name.length))), animationDelay: '0.6s' }}
            >
              {stats.genre.name}
            </h1>
            <p className="wr-in absolute left-[30px] top-[478px] text-[26px] font-extrabold" style={{ animationDelay: '1.1s' }}>
              {stats.genre.count} FILMS
            </p>
            <p className="absolute bottom-[34px] left-[30px] right-[70px] text-[11px] leading-[1.5] text-[#F1EDE1]/60">
              {stats.genre.count} films sur {stats.films.length}. Un film peut compter dans plusieurs genres.
            </p>
            <span className="absolute bottom-[30px] right-[30px] text-[22px] font-extrabold" style={{ color: CREAM }}>
              B.
            </span>
          </>
        ),
      });
    }

    list.push({
      id: 'avg',
      bg: INK,
      dur: 4000,
      node: (
        <>
          <Head />
          <div className="absolute left-[30px] right-[30px] top-[78px] h-px bg-[#F1EDE1]/60" />
          <p className="wr-in absolute left-[34px] top-[250px] text-[23px] font-extrabold" style={{ animationDelay: '0.2s' }}>
            TA NOTE MOYENNE
          </p>
          <div className="wr-up absolute left-[32px] top-[296px] flex items-baseline gap-2 whitespace-nowrap" style={{ animationDelay: '0.5s' }}>
            <span className="text-[190px] font-black leading-[0.8] tracking-[-0.045em]">{fr1(stats.avg)}</span>
            <span className="text-[30px]">/ 10</span>
          </div>
          <p className="absolute bottom-[34px] left-[34px] right-[34px] text-[11px] text-[#F1EDE1]/60">Moyenne de tes {stats.films.length} films {seenIn}.</p>
        </>
      ),
    });

    if (stats.signature.length >= 3 && stats.rated >= 5) {
      const top = stats.signature.slice().sort((a, b) => b.avg - a.avg)[0];
      list.push({
        id: 'signature',
        bg: GREEN,
        dur: 5000,
        node: (
          <>
            <Head />
            <p className="wr-in absolute left-[30px] top-[104px] text-[12px] tracking-[0.22em]" style={{ animationDelay: '0.1s' }}>
              TA SIGNATURE
            </p>
            <h1 className="wr-up wr-anton absolute left-[26px] right-[26px] top-[140px] uppercase leading-[0.9]" style={{ fontSize: 110, animationDelay: '0.3s' }}>
              {top.label}
            </h1>
            <p className="wr-in absolute left-[30px] top-[262px] text-[22px] font-extrabold" style={{ animationDelay: '0.8s' }}>
              {fr1(top.avg)} <span className="text-[14px] font-normal">/ 10 · ton critère le mieux noté</span>
            </p>
            <div className="absolute left-[30px] right-[30px] top-[330px] space-y-4">
              {stats.signature.map((c, i) => (
                <div key={c.key} className="wr-in" style={{ animationDelay: `${1.1 + i * 0.18}s` }}>
                  <div className="flex justify-between text-[13px]">
                    <span className={c.key === top.key ? 'font-bold' : ''}>{c.label.toUpperCase()}</span>
                    <span>{fr1(c.avg)}</span>
                  </div>
                  <div className="mt-1.5 h-[6px] overflow-hidden rounded-full bg-[#F1EDE1]/15">
                    <div className="wr-bar h-full rounded-full" style={{ width: `${c.avg * 10}%`, background: c.key === top.key ? CREAM : 'rgba(241,237,225,0.45)', animationDuration: '0.9s', animationDelay: `${1.3 + i * 0.18}s` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="absolute bottom-[34px] left-[30px] right-[30px] text-[11px] leading-[1.5] text-[#F1EDE1]/60">
              Moyennes sur tes {stats.rated} films {R ? seenIn : `notés en ${WRAPPED_YEAR}`}. Un critère « sans objet » n’est pas compté.
            </p>
          </>
        ),
      });
    }

    if (stats.month && stats.month.count >= 3) {
      list.push({
        id: 'month',
        bg: CREAM,
        dur: 4000,
        dark: true,
        node: (
          <div style={{ color: GREEN2 }}>
            <Head center dark />
            <p className="wr-in absolute left-0 right-0 top-[150px] text-center text-[15px] font-medium" style={{ animationDelay: '0.1s' }}>
              Ton mois le plus cinéphile
            </p>
            <h1
              className="wr-up wr-anton absolute left-[-10px] right-[-10px] top-[210px] whitespace-nowrap text-center uppercase leading-[0.9]"
              style={{ fontSize: Math.min(130, Math.floor(760 / MONTHS[stats.month.index].length)), animationDelay: '0.3s' }}
            >
              {MONTHS[stats.month.index]}
            </h1>
            <p className="wr-in absolute left-0 right-0 top-[400px] text-center text-[64px] font-black leading-none tracking-[-0.04em]" style={{ animationDelay: '0.9s' }}>
              {stats.month.count}
            </p>
            <p className="wr-in absolute left-0 right-0 top-[470px] text-center text-[18px] font-semibold" style={{ animationDelay: '1.1s' }}>
              films en un mois.
            </p>
          </div>
        ),
      });
    }

    list.push({
      id: 'recap',
      bg: CREAM,
      dark: true,
      dur: 0,
      wait: true,
      node: (
        <>
          {/* Le récap B tel qu'il sera partagé, posé sur le même crème. */}
          {recap?.key === recapKey ? (
            <div className="wr-in absolute inset-x-0 top-[40px] flex justify-center">
              <img src={recap.url} alt={`Mon année de cinéma : ${stats.films.length} films`} className="h-[590px] w-auto" />
            </div>
          ) : (
            <div className="absolute inset-x-0 top-[300px] flex justify-center" style={{ color: GREEN }}>
              <span className="text-[13px] opacity-60">Ton récap se prépare…</span>
            </div>
          )}
          <div className="wr-in absolute bottom-[22px] left-[30px] right-[30px] flex gap-2" style={{ animationDelay: '0.4s' }}>
            <button type="button" data-tap="ignore" onClick={shareRecap} className="h-12 flex-1 rounded-full text-[15px] font-semibold" style={{ background: GREEN, color: CREAM }}>
              {sharing ? 'Préparation…' : 'Partager'}
            </button>
            <button type="button" data-tap="ignore" onClick={() => go(index + 1)} className="h-12 flex-1 rounded-full border text-[15px] font-semibold" style={{ borderColor: 'rgba(16,40,25,0.35)', color: GREEN }}>
              Continuer
            </button>
          </div>
        </>
      ),
    });

    list.push({
      id: 'heart',
      bg: GREEN,
      dur: 0,
      wait: true,
      node: (
        <>
          <Head />
          <p className="wr-in absolute left-[30px] top-[130px] text-[14px] text-[#F1EDE1]/75" style={{ animationDelay: '0.1s' }}>
            Tes notes ont choisi
          </p>
          <p className="wr-in wr-anton absolute left-[30px] right-[30px] top-[152px] truncate text-[34px] uppercase" style={{ animationDelay: '0.3s' }}>
            {best.title}
          </p>
          <p className="wr-in absolute left-[30px] top-[202px] text-[13px] text-[#F1EDE1]/75" style={{ animationDelay: '0.4s' }}>
            {fr1(best.note)} / 10
          </p>
          <h1 className="wr-up wr-anton absolute left-[26px] top-[270px] text-[120px] leading-[0.88]" style={{ animationDelay: '0.8s' }}>
            ET TON
            <br />
            CŒUR ?
          </h1>
          <p className="wr-in absolute left-[30px] right-[30px] top-[500px] text-[15px] leading-[1.45] text-[#F1EDE1]/85" style={{ animationDelay: '1.4s' }}>
            Le film qu’on retient n’est pas toujours celui qu’on a le mieux noté. On en parle deux minutes, et tu composes ton vrai top 5 de l’année.
          </p>
          <div className="wr-in absolute bottom-[26px] left-[30px] right-[30px] flex gap-2" style={{ animationDelay: '1.9s' }}>
            <button
              type="button"
              data-tap="ignore"
              onClick={() => {
                haptics.medium();
                switchMusic('soft');
                setTalk(true);
              }}
              className="h-12 flex-1 rounded-full text-[15px] font-semibold"
              style={{ background: CREAM, color: GREEN }}
            >
              On en parle ?
            </button>
            <button type="button" data-tap="ignore" onClick={onClose} className="h-12 flex-1 rounded-full border border-[#F1EDE1]/40 text-[15px] font-semibold">
              Plus tard
            </button>
          </div>
        </>
      ),
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, backdropMap, photos, sharing, index, firstName, screenings, recap, recapKey]);

  const timer = useRef<number | null>(null);
  const go = (i: number) => {
    if (i < 0) return;
    if (i >= slides.length) return onClose();
    haptics.soft();
    setIndex(i);
  };
  const slide = slides[Math.min(index, slides.length - 1)];

  // Préparer le récap deux écrans avant le sien, pour qu'il soit prêt à l'arrivée.
  const recapIndex = slides.findIndex((x) => x.id === 'recap');
  useEffect(() => {
    if (recapIndex < 0 || index < recapIndex - 2 || recap?.key === recapKey) return;
    void makeRecap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, recapIndex, recapKey]);

  useEffect(() => {
    if (!slide || talk || paused || !slide.dur) return;
    timer.current = window.setTimeout(() => go(index + 1), slide.dur);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, talk, paused, slide?.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (talk) return;
      if (event.key === 'ArrowRight') go(index + 1);
      if (event.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Rien à raconter (moins de cinq films) : on ne montre rien.
  useEffect(() => {
    if (!stats && screenings) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, screenings]);

  const bg = talk ? talkBg : slide?.bg ?? GREEN;
  const dark = !talk && slide?.dark;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`The Bitter Wrapped ${WRAPPED_YEAR}`}
      className="wr-root fixed inset-0 z-[300] flex items-center justify-center overflow-hidden overscroll-none [touch-action:manipulation]"
      style={{ background: bg, transition: 'background-color .4s ease' }}
    >
      <style>{CSS}</style>
      <div className="relative shrink-0 overflow-hidden" style={{ width: W, height: H, transform: `scale(${scale})`, background: bg }}>
        {!stats ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Arcs size={120} />
          </div>
        ) : talk ? (
          <WrappedTalk
            films={stats.films}
            salle={screenings?.tmdb ?? new Set()}
            backdrops={backdropsById}
            firstName={firstName}
            onShare={shareHeart}
            // Le top choisi ici devient « ton top 5 » dans les affiches de l'année.
            onTop={(films) => saveYearLists(userId, WRAPPED_YEAR, { top: films.map(filmKey) })}
            onBg={setTalkBg}
            storyLabel={topLabel}
            onDone={onClose}
          />
        ) : (
          <>
            <div
              key={slide.id}
              className="absolute inset-0"
              onPointerDown={() => slide.dur && setPaused(true)}
              onPointerUp={() => setPaused(false)}
              onPointerLeave={() => setPaused(false)}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('[data-tap="ignore"]')) return;
                if (slide.wait && slide.id !== 'intro') return;
                if (slide.id === 'intro') return;
                const rect = event.currentTarget.getBoundingClientRect();
                go(event.clientX - rect.left < rect.width / 3 ? index - 1 : index + 1);
              }}
            >
              {slide.node}
              <div className="wr-grain pointer-events-none absolute inset-0" />
            </div>
            {index > 0 && (
              <div className="pointer-events-none absolute left-[12px] right-[100px] top-[22px] flex gap-[3px]" aria-hidden="true">
                {slides.slice(1).map((s, i) => {
                  const k = i + 1;
                  return (
                    <span key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ background: dark ? 'rgba(16,40,25,0.25)' : 'rgba(241,237,225,0.3)' }}>
                      {k < index && <span className="block h-full w-full" style={{ background: dark ? GREEN : CREAM }} />}
                      {k === index && (
                        <span
                          key={index}
                          className={s.dur ? 'wr-bar block h-full w-full' : 'block h-full w-full'}
                          style={{ background: dark ? GREEN : CREAM, animationDuration: `${s.dur}ms`, animationPlayState: paused ? 'paused' : 'running' }}
                        />
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </>
        )}
        {(index > 0 || talk) && (
          <button
            type="button"
            onClick={() => {
              setMusicMuted(!muted);
              setMuted(!muted);
            }}
            aria-label={muted ? 'Remettre le son' : 'Couper le son'}
            className="absolute right-[54px] top-[10px] z-40 flex h-10 w-10 items-center justify-center rounded-full"
            style={{ color: dark ? GREEN : CREAM }}
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le Wrapped"
          className="absolute right-[10px] top-[10px] z-40 flex h-10 w-10 items-center justify-center rounded-full"
          style={{ color: dark ? GREEN : CREAM, background: dark ? 'rgba(16,40,25,0.08)' : 'rgba(0,0,0,0.25)' }}
        >
          <X size={18} />
        </button>
      </div>
    </div>,
    document.body
  );
}
