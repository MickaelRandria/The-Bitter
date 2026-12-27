/**
 * Stories d'une série en cours : « La saison », « L'épisode », « Sur ta photo ».
 *
 * Ici, uniquement le choix des épisodes et la géométrie, sans canvas ni import,
 * pour être testés sous Node (tests/seriesStory.test.mjs). Le dessin vit dans
 * utils/seriesStoryRender.ts.
 */

interface SeenEntry {
  seasonNumber: number;
  episodeNumber: number;
  watched: boolean;
  rating?: number;
  updatedAt: number;
}

interface DatedEpisode {
  episodeNumber: number;
  airDate?: string;
  still?: string;
}

export interface StoryEpisode {
  episode: number;
  /** Absente : l'épisode est vu, sans note. */
  rating?: number;
  still?: string;
  /** Vient d'être noté : il ressort très légèrement. */
  fresh: boolean;
}

export interface UpcomingEpisode {
  episode: number;
  /** Absente : déjà sorti, ou date inconnue. */
  airDate?: string;
  /** Déjà sorti, pas encore vu. */
  out: boolean;
}

export interface SeriesStoryData {
  title: string;
  season: number;
  total: number;
  /** Combien d'épisodes sont vus en tout, même ceux que la story ne montre pas. */
  seenCount: number;
  /** Vide : saison finie et notée d'un coup, sans note d'épisode. */
  seen: StoryEpisode[];
  upcoming: UpcomingEpisode[];
  /** La note de la saison, une fois tous les épisodes vus. */
  seasonRating?: number;
}

/** Au-delà, les bandes sont trop fines : on garde les derniers épisodes vus. */
export const MAX_BANDS = 8;
/** Six dates tiennent sur une ligne. */
export const MAX_UPCOMING = 6;

const localDay = (time: number) => new Date(time).toLocaleDateString('en-CA');

/** La saison à raconter : celle du dernier épisode noté, sinon du dernier vu. */
export function storySeason(entries: SeenEntry[]): number | null {
  const seen = entries.filter((e) => e.seasonNumber > 0 && e.watched);
  const rated = seen.filter((e) => e.rating != null);
  const last = (rated.length ? rated : seen).sort(
    (a, b) => b.updatedAt - a.updatedAt || b.seasonNumber - a.seasonNumber
  )[0];
  return last?.seasonNumber ?? null;
}

/**
 * Ce que montre la story. Rien d'un épisode pas encore vu n'en sort, ni son
 * image ni son titre : seulement son numéro et sa date.
 */
export function buildSeriesStory(input: {
  title: string;
  season: number;
  entries: SeenEntry[];
  episodes: DatedEpisode[];
  seasonRating?: number;
  /** Saison marquée finie, même si tous ses épisodes ne sont pas cochés. */
  finished?: boolean;
  /** AAAA-MM-JJ. */
  today: string;
}): SeriesStoryData | null {
  const own = input.entries
    .filter((e) => e.seasonNumber === input.season && e.watched)
    .sort((a, b) => a.episodeNumber - b.episodeNumber);
  if (own.length === 0 && !(input.finished && input.seasonRating != null)) return null;

  // Notés le même jour que le dernier : ils viennent de la même soirée.
  const lastRated = Math.max(0, ...own.filter((e) => e.rating != null).map((e) => e.updatedAt));
  const isFresh = (e: SeenEntry) =>
    lastRated > 0 && e.rating != null && localDay(e.updatedAt) === localDay(lastRated);

  const byNumber = new Map(input.episodes.map((e) => [e.episodeNumber, e]));
  const seenNumbers = new Set(own.map((e) => e.episodeNumber));
  const waiting = input.episodes
    .filter((e) => e.episodeNumber > 0 && !seenNumbers.has(e.episodeNumber))
    .sort((a, b) => a.episodeNumber - b.episodeNumber);
  // Une saison déjà toute sortie n'a pas de rendez-vous à annoncer.
  const complete = input.finished || waiting.length === 0;
  const airing = !complete && waiting.some((e) => e.airDate != null && e.airDate > input.today);

  const total = Math.max(input.episodes.filter((e) => e.episodeNumber > 0).length, own.length);
  const seasonRating = complete ? input.seasonRating : undefined;
  // La note de la saison dit déjà tout : une colonne de « Vu » n'y ajoute rien.
  const shown = seasonRating != null ? own.filter((e) => e.rating != null) : own;

  return {
    title: input.title,
    season: input.season,
    total,
    seenCount: complete ? total : own.length,
    seen: shown.slice(-MAX_BANDS).map((e) => ({
      episode: e.episodeNumber,
      rating: e.rating,
      still: byNumber.get(e.episodeNumber)?.still,
      fresh: isFresh(e),
    })),
    upcoming: airing
      ? waiting.slice(0, MAX_UPCOMING).map((e) => ({
          episode: e.episodeNumber,
          airDate: e.airDate,
          out: e.airDate != null && e.airDate <= input.today,
        }))
      : [],
    seasonRating,
  };
}

/** Les épisodes de « L'épisode » : ceux qui ont une note. */
export const ratedEpisodes = (data: SeriesStoryData) => data.seen.filter((e) => e.rating != null);

// ── Géométrie de « La saison » ───────────────────────────────────────────────

const W = 1080;
const H = 1920;
/** Où finissent les bandes : au-dessus de la ligne des dates, ou de la signature. */
const DATES_LINE = 1540;
const SIGNATURE_LINE = 1760;
/** De combien la bande qui vient d'être notée dépasse les autres. */
export const FRESH_WEIGHT = 1.3;

export interface Band {
  /** L'image, bord à bord : la première monte sous le titre, la dernière descend sous les dates. */
  top: number;
  height: number;
  /** La zone des textes, à l'intérieur de l'image. */
  textTop: number;
  textHeight: number;
  /** Assez haute pour poser « Épisode 2 » au-dessus de la note, sinon à côté. */
  stacked: boolean;
  noteSize: number;
  dimmed: boolean;
}

export function layoutBands(
  seen: { fresh: boolean }[],
  options: { dates: boolean; seasonRating: boolean; titleLines?: number }
): Band[] {
  const extra = ((options.titleLines ?? 1) - 1) * 80;
  const start = (options.seasonRating ? 410 : seen.length > 2 ? 372 : 300) + extra;
  const end = options.dates ? DATES_LINE : SIGNATURE_LINE;
  // Tous notés le même soir, ou aucun : personne ne ressort.
  const highlight = seen.some((e) => e.fresh) && seen.some((e) => !e.fresh);
  const weight = (e: { fresh: boolean }) => (highlight && e.fresh ? FRESH_WEIGHT : 1);
  const unit = (end - start) / seen.reduce((sum, e) => sum + weight(e), 0);
  let y = start;
  return seen.map((e, i) => {
    const textHeight = unit * weight(e);
    const top = i === 0 ? 0 : y;
    const bottom = i === seen.length - 1 ? H : y + textHeight;
    const band: Band = {
      top,
      height: bottom - top,
      textTop: y,
      textHeight,
      stacked: textHeight > 300,
      noteSize: Math.min(300, textHeight * 0.62),
      dimmed: highlight && !e.fresh,
    };
    y += textHeight;
    return band;
  });
}

// ── Géométrie de « Animée », la page de papier ──────────────────────────────

export interface PaperWindow {
  top: number;
  height: number;
  /** Bord droit de l'image. */
  right: number;
  /** Où commence l'encoche qui reçoit la note ; absente : la note est à côté. */
  notch?: number;
}

export interface PaperLayout {
  windows: PaperWindow[];
  /** Où commence la colonne des notes. */
  edge: number;
  /** Cinq épisodes ou plus : numéro et note sur une seule ligne. */
  compact: boolean;
}

export const PAPER_MARGIN = 60;

/** Une image par épisode vu ; celles qu'on vient de noter vont jusqu'au bord, avec leur encoche. */
export function layoutPaper(seen: { fresh: boolean }[], options: { dates: boolean }): PaperLayout {
  const count = seen.length;
  const right = W - PAPER_MARGIN;
  const top = 494;
  const bottom = options.dates ? 1445 : 1554;
  const gutter = count < 4 ? 20 : 12;
  const compact = count >= 5;
  const edge = right - (compact ? 250 : count <= 2 ? 224 : 214);
  const highlight = seen.some((e) => e.fresh) && seen.some((e) => !e.fresh);
  const hot = (e: { fresh: boolean }) => count <= 2 || (highlight && e.fresh);
  const weight = (e: { fresh: boolean }) => (count > 2 && hot(e) ? 1.29 : 1);
  const unit = (bottom - top + gutter) / seen.reduce((sum, e) => sum + weight(e), 0);
  let y = top;
  const windows = seen.map((e) => {
    const start = Math.round(y);
    y += unit * weight(e);
    const end = Math.round(y - gutter);
    const height = end - start;
    return {
      top: start,
      height,
      right: hot(e) ? right : edge,
      notch: hot(e) ? Math.round(compact ? start + height * 0.395 : end - Math.min(height * 0.708, 310)) : undefined,
    };
  });
  return { windows, edge, compact };
}

/** Décalage choisi du doigt, en pixels de la story. */
export interface Shift {
  x: number;
  y: number;
}

/**
 * Où dessiner une image dans une bande, sans bord vide. Le sujet d'une image
 * d'épisode est presque toujours au centre, un peu haut : on l'amène à droite
 * des textes. Un doigt sur la bande corrige le reste.
 */
export function placeStill(
  image: { width: number; height: number },
  box: { width: number; height: number },
  aim: { x: number; y: number },
  shift: Shift = { x: 0, y: 0 },
  zoom = 1,
  /** Hauteur du sujet dans l'image, de 0 (haut) à 1. */
  subjectY = 0.32
) {
  const scale = Math.max(box.width / image.width, box.height / image.height) * zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
  const baseX = clamp(aim.x - 0.52 * width, box.width - width);
  const baseY = clamp(aim.y - subjectY * height, box.height - height);
  const x = clamp(baseX + shift.x, box.width - width);
  const y = clamp(baseY + shift.y, box.height - height);
  return { x, y, width, height, shift: { x: x - baseX, y: y - baseY } };
}

/** La bande sous le doigt. */
export const bandAt = (bands: Band[], y: number) =>
  bands.findIndex((b) => y >= b.top && y < b.top + b.height);

export { W as SERIES_STORY_W, H as SERIES_STORY_H };
