/**
 * La story animée : une page de papier où les images des épisodes bougent.
 *
 * Le papier, les textes et les découpes sont peints une fois, avec des trous à
 * la place des images. À chaque instant, on dessine les images puis on pose la
 * page par-dessus.
 */
import { STORY_H, STORY_W } from './photoStory';
import { drawTracked, trackedWidth } from './photoStoryRender';
import { PAPER_MARGIN, PaperLayout, PaperWindow, SeriesStoryData, layoutPaper, placeStill } from './seriesStory';
import type { SeriesStoryLabels } from './seriesStoryRender';
import { ANIMATED_SECONDS } from './animatedStories';

const FONT = '"Inter", sans-serif';
const INK = '#161614';
const MUTED = '#625f58';
const RULE = '#c5c2b9';
const MARGIN = PAPER_MARGIN;
const RIGHT = STORY_W - PAPER_MARGIN;
const SPAN = RIGHT - MARGIN;

export interface PaperLabels extends SeriesStoryLabels {
  outOfTen: string;
  seasonRating: string;
  /** D'où viennent les extraits : la bande-annonce, pas les épisodes. */
  trailerNote: string;
}

export interface PaperPage {
  page: HTMLCanvasElement;
  layout: PaperLayout;
}

type Ctx = CanvasRenderingContext2D;
type Align = 'left' | 'center' | 'right';
type Source = HTMLImageElement | ImageBitmap;

const setFont = (ctx: Ctx, size: number, weight: number) => {
  ctx.font = `${weight} ${size}px ${FONT}`;
};

/** Texte centré en hauteur sur `y`, d'après la forme réelle des lettres. */
function type(ctx: Ctx, value: string, x: number, y: number, size: number, weight: number, em: number, align: Align = 'left', fill = INK) {
  setFont(ctx, size, weight);
  ctx.fillStyle = fill;
  const m = ctx.measureText(value);
  return drawTracked(ctx, value, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, size * em, align);
}

const widthOf = (ctx: Ctx, value: string, size: number, weight: number, em: number) => {
  setFont(ctx, size, weight);
  return trackedWidth(ctx, value, size * em);
};

/** Papier ivoire, au grain fin et toujours identique. */
function paintStock(ctx: Ctx) {
  const pixels = ctx.createImageData(STORY_W, STORY_H);
  const a = pixels.data;
  let seed = 8077;
  for (let i = 0; i < a.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const d = ((seed >>> 24) + (seed & 255) - 255) * 0.022;
    a[i] = 248 + d;
    a[i + 1] = 246 + d;
    a[i + 2] = 240 + d;
    a[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
}

/** Le seul vert de la page : un trait de surligneur. */
function highlight(ctx: Ctx, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.048);
  ctx.scale(width, height);
  ctx.beginPath();
  ctx.moveTo(-0.5, -0.42);
  ctx.quadraticCurveTo(-0.1, -0.53, 0.492, -0.47);
  ctx.lineTo(0.5, 0.4);
  ctx.quadraticCurveTo(0.12, 0.45, -0.48, 0.5);
  ctx.closePath();
  ctx.fillStyle = '#D9FF00';
  ctx.fill();
  ctx.restore();
}

/** Le titre prend toute la largeur, sur une ligne ou deux. */
function heading(ctx: Ctx, title: string) {
  const em = -0.024;
  // Le blanc avant la première lettre et après la dernière ne compte pas : le titre va de bord à bord.
  const fit = (s: string) => (SPAN * 100) / (widthOf(ctx, s, 100, 800, em) - 7);
  const words = title.split(/\s+/);
  let lines = [title];
  let size = Math.min(170, fit(title));
  if (size < 101) {
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      if (/^[:;!?.,–—]/.test(pair[1])) continue;
      const best = Math.min(96, fit(pair[0]), fit(pair[1]));
      if (best > size) {
        size = best;
        lines = pair;
      }
    }
  }
  setFont(ctx, size, 800);
  ctx.fillStyle = INK;
  // Même ligne de base partout : une lettre à jambage ne décale pas sa ligne.
  lines.forEach((line, i) =>
    drawTracked(ctx, line, MARGIN - size * 0.05, 360 + (i - (lines.length - 1) / 2) * size * 1.04 + size * 0.27, size * em)
  );
}

function windowPath(ctx: Ctx, w: PaperWindow, edge: number) {
  const end = w.top + w.height;
  const r = Math.min(w.height * 0.15, 36);
  ctx.beginPath();
  ctx.moveTo(MARGIN + r, w.top);
  ctx.arcTo(w.right, w.top, w.right, w.top + r, r);
  if (w.notch != null) {
    ctx.arcTo(w.right, w.notch, w.right - r, w.notch, r);
    ctx.arcTo(edge, w.notch, edge, w.notch + r, r * 1.14);
  }
  const x = w.notch != null ? edge : w.right;
  ctx.arcTo(x, end, x - r, end, r);
  ctx.arcTo(MARGIN, end, MARGIN, end - r, r);
  ctx.arcTo(MARGIN, w.top, MARGIN + r, w.top, r);
  ctx.closePath();
}

/** Tout ce qui ne bouge pas. `withClips` : la page montre des extraits, et dit d'où ils viennent. */
export function preparePaper(data: SeriesStoryData, labels: PaperLabels, withClips: boolean): PaperPage {
  const page = document.createElement('canvas');
  page.width = STORY_W;
  page.height = STORY_H;
  const ctx = page.getContext('2d');
  if (!ctx) throw new Error('Canvas non supporté');
  const dates = data.upcoming.length > 0;
  const layout = layoutPaper(data.seen, { dates });
  const { windows, edge, compact } = layout;
  const column = RIGHT - edge;

  paintStock(ctx);
  const left = type(ctx, labels.season.toUpperCase(), MARGIN, 211, 32, 700, 0.084);
  const side = type(ctx, labels.outOfTen.toUpperCase(), RIGHT, 211, 32, 700, 0.084, 'right');
  ctx.fillStyle = RULE;
  ctx.fillRect(MARGIN + left + 42, 210, SPAN - left - side - 84, 2);
  heading(ctx, data.title);

  windows.forEach((w, i) => {
    const e = data.seen[i];
    const end = w.top + w.height;
    const hot = w.notch != null;
    const cy = hot ? (end + w.notch!) / 2 + (compact ? 1 : 6) : w.top + w.height / 2;
    const note = e.rating != null ? labels.number(e.rating) : labels.seen;
    const fit = ((compact ? 104 : column - 38) * 100) / widthOf(ctx, note, 100, 800, -0.055);
    if (compact) {
      type(ctx, labels.episodeShort(e.episode), edge + 36, cy, 37, 600, -0.02);
      type(ctx, note, RIGHT - 5, cy, Math.min(fit, hot ? 109 : 103, w.height * (hot ? 0.57 : 0.73)), 800, -0.055, 'right');
    } else {
      const cx = edge + column * 0.55;
      const size = Math.min(208, w.height * 0.46);
      const small = Math.max(30, Math.min(34, w.height * 0.16));
      type(ctx, labels.episodeShort(e.episode).toUpperCase(), cx, cy - size * 0.51, small, 700, 0.045, 'center');
      type(ctx, note, cx, cy + small * 0.76, Math.min(fit, size), 800, -0.055, 'center');
    }
    const next = windows[i + 1];
    if (!hot && next && next.notch == null) {
      ctx.fillStyle = RULE;
      ctx.fillRect(edge + 36, (end + next.top) / 2 - 1, column - 36, 2);
    }
  });

  if (dates) {
    const n = data.upcoming.length;
    data.upcoming.forEach((e, i) => {
      const x = MARGIN + (SPAN / n) * (i + 0.5);
      const value = e.out ? labels.toSee : e.airDate ? labels.date(e.airDate) : '';
      const size = n < 4 ? 49 : n < 6 ? 44 : 39;
      if (i === 0 && value) highlight(ctx, x, 1595, widthOf(ctx, value, size, 800, -0.039) + 20, 26);
      type(ctx, labels.episodeShort(e.episode).toUpperCase(), x, 1521, 30, 700, 0.046, 'center', MUTED);
      setFont(ctx, size, 800);
      ctx.fillStyle = INK;
      drawTracked(ctx, value, x, 1596, size * -0.039, 'center');
    });
  } else if (data.seasonRating != null) {
    const value = `${labels.number(data.seasonRating)}/10`;
    const len = widthOf(ctx, value, 78, 800, -0.05);
    highlight(ctx, RIGHT - len / 2, 1652, len + 20, 34);
    type(ctx, labels.seasonRating, MARGIN, 1630, 46, 700, -0.035);
    type(ctx, value, RIGHT, 1630, 78, 800, -0.05, 'right');
  } else if (data.seenCount < data.total) {
    type(ctx, labels.progress, MARGIN, 1630, 46, 700, -0.035);
  }
  ctx.fillStyle = RULE;
  ctx.fillRect(MARGIN, dates ? 1660 : 1690, SPAN, 2);
  if (withClips) {
    // En tout petit, sans jamais toucher la signature.
    const room = SPAN - widthOf(ctx, 'THE BITTER', 30, 800, 0.145) - 40;
    const size = Math.min(23, (room * 23) / widthOf(ctx, labels.trailerNote, 23, 500, 0));
    type(ctx, labels.trailerNote, MARGIN, 1731, size, 500, 0, 'left', MUTED);
  }
  type(ctx, 'THE BITTER', RIGHT, 1731, 30, 800, 0.145, 'right');

  // Les trous, une fois tout le reste peint.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  for (const w of windows) {
    windowPath(ctx, w, edge);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  return { page, layout };
}

const isFrame = (s: Source): s is ImageBitmap => !('naturalWidth' in s);

/** L'instant `t`, en secondes. `sources` : une image ou une image d'extrait par épisode. */
export function drawPaper(canvas: HTMLCanvasElement, { page, layout }: PaperPage, sources: (Source | null | undefined)[], t: number) {
  if (canvas.width !== STORY_W || canvas.height !== STORY_H) {
    canvas.width = STORY_W;
    canvas.height = STORY_H;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas non supporté');
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  layout.windows.forEach((w, i) => {
    const source = sources[i];
    if (!source) return;
    const box = { width: w.right - MARGIN, height: w.height };
    ctx.save();
    ctx.beginPath();
    ctx.rect(MARGIN, w.top, box.width, box.height);
    ctx.clip();
    if (isFrame(source)) {
      // Un extrait est déjà cadré : on le garde entier autant que possible.
      const size = { width: source.width, height: source.height };
      const r = placeStill(size, box, { x: box.width * 0.5, y: box.height * 0.45 }, undefined, 1, 0.42);
      ctx.drawImage(source, MARGIN + r.x, w.top + r.y, r.width, r.height);
    } else {
      // Une photo avance puis recule très doucement : la boucle se raccorde.
      const portrait = source.naturalHeight > source.naturalWidth;
      const drift = 1 + 0.03 * (1 - Math.cos((2 * Math.PI * t) / ANIMATED_SECONDS));
      const size = { width: source.naturalWidth, height: source.naturalHeight };
      const aim = { x: box.width * (w.notch != null ? 0.44 : 0.5), y: box.height * 0.46 };
      const r = placeStill(size, box, aim, undefined, (portrait ? 1 : 1.14) * drift, portrait ? 0.36 : undefined);
      ctx.drawImage(source, MARGIN + r.x, w.top + r.y, r.width, r.height);
    }
    if (w.notch == null) {
      // Les épisodes déjà racontés s'effacent un peu. `filter` n'existe pas dans Safari.
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#808080';
      ctx.fillRect(MARGIN, w.top, box.width, box.height);
    }
    ctx.restore();
  });
  ctx.drawImage(page, 0, 0);
}
