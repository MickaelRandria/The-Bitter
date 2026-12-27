/**
 * Dessin des trois stories d'une série en cours, sur un canvas 1080 × 1920.
 * Le choix des épisodes et la géométrie sont dans utils/seriesStory.ts.
 */
import { PhotoFraming, STORY_H, STORY_W, coverRect, wrapLines } from './photoStory';
import { StoryPhoto, drawTracked, trackedWidth } from './photoStoryRender';
import { Band, SeriesStoryData, Shift, StoryEpisode, layoutBands, placeStill } from './seriesStory';

const FONT = '"Inter", sans-serif';
const ACCENT = '#D9FF00';
const LEFT = 64;
const RIGHT = STORY_W - 64;

export interface SeriesStoryLabels {
  /** « Saison 1 » */
  season: string;
  /** « Saison 1, 5 épisodes sur 10 » */
  progress: string;
  episode: (n: number) => string;
  episodeShort: (n: number) => string;
  /** « Saison 1, épisode 2 sur 8 » */
  episodeOf: (n: number) => string;
  seasonDone: string;
  seen: string;
  toSee: string;
  myRatings: string;
  myRating: string;
  date: (iso: string) => string;
  number: (value: number) => string;
}

type Ctx = CanvasRenderingContext2D;
type Picture = HTMLImageElement | null | undefined;

export async function ensureSeriesStoryFonts(sample: string) {
  if (!('fonts' in document)) return;
  await Promise.all(
    [600, 700, 800, 900].map((w) => document.fonts.load(`${w} 60px ${FONT}`, `${sample} 0123456789/,.É`))
  ).catch(() => undefined);
  await document.fonts.ready;
}

function begin(canvas: HTMLCanvasElement): Ctx {
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas non supporté');
  ctx.fillStyle = '#0c0c0c';
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  return ctx;
}

function text(ctx: Ctx, value: string, x: number, y: number, size: number, weight: number, em = 0) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  return drawTracked(ctx, value, x, y, size * em);
}

function signature(ctx: Ctx) {
  ctx.font = `800 28px ${FONT}`;
  drawTracked(ctx, 'THE BITTER', RIGHT, 1735, 5, 'right');
}

/** Une ligne quand le titre tient, sinon deux, jamais coupé au milieu d'un mot. */
function fitTitle(ctx: Ctx, title: string, size: number, maxWidth: number) {
  const width = (s: string) => trackedWidth(ctx, s, currentSize * -0.05);
  let currentSize = size;
  const set = (s: number) => {
    currentSize = s;
    ctx.font = `900 ${s}px ${FONT}`;
  };
  set(size);
  while (width(title) > maxWidth && currentSize > size * 0.72) set(currentSize - 2);
  if (width(title) <= maxWidth) return { lines: [title], size: currentSize };
  return { lines: wrapLines(title, maxWidth, 2, width), size: currentSize };
}

/** « 8/10 », ou « Vu » : une note se lit sur dix sans hésiter. */
function score(ctx: Ctx, episode: { rating?: number }, x: number, baseline: number, size: number, labels: SeriesStoryLabels) {
  if (episode.rating == null) return text(ctx, labels.seen, x, baseline, size * 0.6, 900, -0.05);
  const w = text(ctx, labels.number(episode.rating), x, baseline, size, 900, -0.06);
  return w + size * 0.02 + text(ctx, '/10', x + w + size * 0.02, baseline, size * 0.3, 700, -0.02);
}

function shade(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, number][], box: { y: number; h: number }) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, alpha] of stops) g.addColorStop(at, `rgba(0,0,0,${alpha})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, box.y, STORY_W, box.h);
  ctx.restore();
}

const sizeOf = (image: HTMLImageElement) => ({ width: image.naturalWidth, height: image.naturalHeight });

/** Le cadrage d'une bande, partagé par le dessin et le geste qui la déplace. */
export function bandFraming(image: HTMLImageElement, band: Band, index: number, count: number, shift?: Shift) {
  const last = index === count - 1;
  const aim = {
    x: 760,
    y: band.height * (index === 0 ? 0.42 : last ? 0.36 : 0.48),
  };
  // Une affiche (épisode sans image) est déjà très agrandie dans une bande : pas de zoom en plus.
  const portrait = image.naturalHeight > image.naturalWidth;
  const zoom = portrait ? 1 : count > 2 ? 1.18 : 1.04;
  return placeStill(sizeOf(image), { width: STORY_W, height: band.height }, aim, shift, zoom, portrait ? 0.36 : undefined);
}

export function seasonBands(data: SeriesStoryData): Band[] {
  const ctx = document.createElement('canvas').getContext('2d');
  const titleLines = ctx ? fitTitle(ctx, data.title, 104, RIGHT - LEFT).lines.length : 1;
  return layoutBands(data.seen, {
    dates: data.upcoming.length > 0,
    seasonRating: data.seasonRating != null,
    titleLines,
  });
}

/** Les images des épisodes vus se partagent l'écran, les dates tiennent sur une ligne. */
export function renderSeasonStory(
  canvas: HTMLCanvasElement,
  data: SeriesStoryData,
  images: Record<number, Picture>,
  shifts: Record<number, Shift | undefined>,
  labels: SeriesStoryLabels
) {
  const ctx = begin(canvas);
  const bands = seasonBands(data);
  bands.forEach((band, i) => {
    const episode = data.seen[i];
    const image = images[episode.episode];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, Math.floor(band.top), STORY_W, Math.ceil(band.height) + 1);
    ctx.clip();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, band.top, STORY_W, band.height + 1);
    if (image) {
      const r = bandFraming(image, band, i, bands.length, shifts[episode.episode]);
      ctx.drawImage(image, r.x, band.top + r.y, r.width, r.height);
    }
    ctx.restore();
    const box = { y: band.top, h: band.height };
    shade(ctx, 0, 0, STORY_W, 0, [[0, 0.62], [0.36, 0.3], [0.6, 0]], box);
    if (i === 0) shade(ctx, 0, 0, 0, 420, [[0, 0.3], [1, 0]], { y: 0, h: Math.min(420, band.height) });
    if (band.dimmed) {
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(0, band.top, STORY_W, band.height);
    }
    if (i === bands.length - 1) {
      const reach = data.upcoming.length ? 620 : 380;
      shade(ctx, 0, STORY_H, 0, STORY_H - reach, [[0, 0.88], [data.upcoming.length ? 0.5 : 0.4, 0.7], [1, 0]], {
        y: Math.max(band.top, STORY_H - reach),
        h: Math.min(band.height, reach),
      });
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = band.dimmed ? 0.86 : 1;
    const bottom = band.textTop + band.textHeight;
    if (band.stacked) {
      text(ctx, labels.episode(episode.episode), LEFT, bottom - band.noteSize - 66, 36, 700);
      score(ctx, episode, LEFT - 10, bottom - 46 - band.noteSize * 0.14, band.noteSize, labels);
    } else {
      const middle = band.textTop + band.textHeight / 2;
      const w = score(ctx, episode, LEFT - 4, middle + band.noteSize * 0.36, band.noteSize, labels);
      text(ctx, labels.episode(episode.episode), Math.max(276, LEFT + w + 36), middle + 13, 36, 700);
    }
    ctx.globalAlpha = 1;
  });

  ctx.fillStyle = '#FFFFFF';
  const title = fitTitle(ctx, data.title, 104, RIGHT - LEFT);
  title.lines.forEach((line, i) => text(ctx, line, LEFT, 270 + i * 80, title.size, 900, -0.05));
  const under = 270 + (title.lines.length - 1) * 80;
  if (data.seasonRating != null) {
    const w = text(ctx, labels.season, LEFT, under + 102, 36, 700);
    score(ctx, { rating: data.seasonRating }, LEFT + w + 18, under + 102, 88, labels);
  } else {
    // Sans date à venir, c'est le compte d'épisodes qui dit que la saison continue.
    text(ctx, data.upcoming.length || data.seenCount >= data.total ? labels.season : labels.progress, LEFT, under + 56, 36, 700);
  }

  data.upcoming.forEach((e, i) => {
    const x = LEFT + (i * (RIGHT - LEFT)) / 6;
    ctx.fillStyle = i === 0 ? ACCENT : '#FFFFFF';
    text(ctx, labels.episodeShort(e.episode), x, 1600, 30, 600);
    const value = e.out ? labels.toSee : e.airDate ? labels.date(e.airDate) : '';
    text(ctx, value, x, 1648, 37, 800, -0.03);
  });
  ctx.fillStyle = '#FFFFFF';
  signature(ctx);
}

/** Une image, une note. `episode` absent : la note de la saison. */
export function renderEpisodeStory(
  canvas: HTMLCanvasElement,
  data: SeriesStoryData,
  episode: StoryEpisode | null,
  image: Picture,
  shift: Shift | undefined,
  labels: SeriesStoryLabels
) {
  const ctx = begin(canvas);
  if (image) {
    const r = episodeFraming(image, shift);
    ctx.drawImage(image, r.x, r.y, r.width, r.height);
  }
  shade(ctx, 0, STORY_H, 0, 0, [[0, 0.9], [0.34, 0.62], [0.62, 0]], { y: 0, h: STORY_H });
  ctx.fillStyle = '#FFFFFF';
  const title = fitTitle(ctx, data.title, 100, RIGHT - LEFT);
  title.lines.forEach((line, i) =>
    text(ctx, line, LEFT, 1306 - (title.lines.length - 1 - i) * 78, title.size, 900, -0.05)
  );
  text(ctx, episode ? labels.episodeOf(episode.episode) : labels.seasonDone, LEFT, 1370, 38, 700);
  score(ctx, { rating: episode ? episode.rating : data.seasonRating }, LEFT - 14, 1735, 400, labels);
  signature(ctx);
}

export const episodeFraming = (image: HTMLImageElement, shift?: Shift) =>
  placeStill(sizeOf(image), { width: STORY_W, height: STORY_H }, { x: 560, y: 640 }, shift);

/** Les notes posées sur la photo, telle quelle : ni voile, ni ombre. */
export function renderPhotoSeriesStory(
  canvas: HTMLCanvasElement,
  data: SeriesStoryData,
  photo: StoryPhoto,
  framing: PhotoFraming,
  dark: boolean,
  labels: SeriesStoryLabels
) {
  const ctx = begin(canvas);
  const r = coverRect({ width: photo.width, height: photo.height }, framing);
  ctx.drawImage(photo, r.x, r.y, r.width, r.height);
  ctx.fillStyle = dark ? '#0c0c0c' : '#FFFFFF';

  // Sans note d'épisode, c'est celle de la saison qui se pose sur la photo.
  const seen = data.seen.length
    ? data.seen.map((e) => ({ label: labels.episodeShort(e.episode), rating: e.rating }))
    : [{ label: labels.season, rating: data.seasonRating }];
  const size = seen.length > 5 ? 80 : seen.length > 2 ? 112 : 190;
  const step = (RIGHT - LEFT) / Math.max(seen.length, size === 190 ? 3 : size === 112 ? 5.4 : 8);
  // Une note à virgule (« 7,5 ») est plus large : on réduit pour garder l'écart.
  ctx.font = `800 ${size}px ${FONT}`;
  const widest = Math.max(
    ...seen.map((e) => trackedWidth(ctx, e.rating != null ? labels.number(e.rating) : labels.seen, size * -0.05))
  );
  const fit = Math.min(1, (step - 36) / widest);
  const note = size * fit;

  const baseline = 1650;
  seen.forEach((e, i) => {
    const x = LEFT + i * step;
    text(ctx, e.label, x, baseline - note * 0.73 - 26, 30, 600);
    text(ctx, e.rating != null ? labels.number(e.rating) : labels.seen, x - note * 0.03, baseline, note, 800, -0.05);
  });
  const title = fitTitle(ctx, data.title, 76, RIGHT - LEFT);
  title.lines.forEach((line, i) =>
    text(ctx, line, LEFT, baseline - note * 0.73 - 98 - (title.lines.length - 1 - i) * 66, title.size, 900, -0.05)
  );
  text(ctx, data.seen.length ? labels.myRatings : labels.myRating, LEFT, 1735, 30, 600);
  signature(ctx);
}

/** Texte noir ou blanc : la luminosité de la photo derrière les notes décide. */
export function photoIsLight(photo: StoryPhoto, framing: PhotoFraming): boolean {
  const probe = document.createElement('canvas');
  probe.width = 27;
  probe.height = 12;
  const ctx = probe.getContext('2d');
  if (!ctx) return false;
  const k = probe.width / STORY_W;
  const r = coverRect({ width: photo.width, height: photo.height }, framing);
  ctx.drawImage(photo, r.x * k, (r.y - 1300) * k, r.width * k, r.height * k);
  const d = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722;
  return sum / (d.length / 4) > 140;
}
