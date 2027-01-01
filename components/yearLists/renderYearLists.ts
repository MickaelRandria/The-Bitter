/**
 * Les quatre affiches « top 5 et tier list », en 1080 × 1920.
 *
 * Maquette validée : https://claude.ai/artifact/MNYdEVTa2MuRqmqmCkJ9RU. Mêmes
 * outils que les affiches « Mon année » (renderYearPoster.ts) : même couronne,
 * mêmes polices, même grain.
 *   palmares : les cinq mieux notés, chacun son prix, écrits comme un générique ;
 *   selection : une couronne par film, or, argent, bronze puis blanc ;
 *   top : le top choisi à la main, cinq images et cinq titres ;
 *   tiers : toute l'année sur cinq rangées, de plus en plus petites.
 */
import {
  applyGrain,
  BILL,
  BODY,
  DISPLAY,
  drawCenteredFit,
  drawLaurel,
  drawTracked,
  ellipseGradient,
  ensurePosterFonts,
  H,
  LAUREL,
  laurelTitleLines,
  LIME,
  loadImage,
  trackedWidth,
  verticalShade,
  W,
} from '../yearStories/renderYearPoster';
import { canvasImage } from '../../utils/tmdbImage';

export interface PosterFilm {
  title: string;
  score: string;
  /** Affiche sans texte, puis affiche, essayées dans l'ordre. */
  cover: string[];
  /** Image large, puis affiche. */
  still: string[];
  /** Affiche du film à deux tailles, pour la tier list. */
  small: string[];
  large: string[];
}
/** Mot de liaison, information, ou information mise en avant. */
type Tone = 0 | 1 | 2;
export type Line = [string, Tone][];

interface Common {
  presents: string;
  byline: string;
  foot: string;
}
export interface AwardSpec extends Common {
  films: PosterFilm[];
  laurelLabel: string;
  sub: string;
  title: string;
  /** Prix des films 2 à 5 (palmarès seulement). */
  prizes: string[];
  /** Le petit générique du bas. */
  bill: Line[];
}
export interface TopSpec extends Common {
  films: PosterFilm[];
}
export interface TierSpec extends Common {
  hero: PosterFilm;
  sub: string;
  title: string;
  rows: { name: string; films: PosterFilm[] }[];
}

type Ctx = CanvasRenderingContext2D;
type Img = HTMLImageElement | null;

// Couleurs à plat : un dégradé doré ferait toc.
const GOLD = '#E3BE6E';
const SILVER = '#C3CCD4';
const BRONZE = '#C88A5A';
/** Plus on a aimé, plus la rangée est haute : la même règle que sur l'écran de tri. */
const ROW_WEIGHTS = [1.3, 1.1, 1, 0.9, 0.8];
/** Jusque-là, les affiches de la tier list se montrent en grand, le nom à gauche. */
const LARGE_TIER_MAX = 16;

const anton = (s: number) => `400 ${s}px ${DISPLAY}`;
const bold = (s: number) => `600 ${s}px ${BILL}`;
const heavy = (s: number) => `700 ${s}px ${BILL}`;
const light = (s: number) => `300 ${s}px ${BILL}`;
const body = (s: number) => `300 ${s}px ${BODY}`;

const firstImage = async (urls: string[]): Promise<Img> => {
  for (const url of urls) {
    const image = await loadImage(canvasImage(url));
    if (image) return image;
  }
  return null;
};

const blank = async (): Promise<[HTMLCanvasElement, Ctx]> => {
  await ensurePosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext('2d');
  if (!x) throw new Error('Canvas non supporté');
  x.textBaseline = 'alphabetic';
  x.imageSmoothingQuality = 'high';
  x.fillStyle = '#050403';
  x.fillRect(0, 0, W, H);
  return [canvas, x];
};

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      // Safari garde la mémoire d'un grand canvas tant qu'on ne la rend pas.
      canvas.width = canvas.height = 0;
      if (blob) resolve(blob);
      else reject(new Error('Image vide'));
    }, 'image/png');
  });

/** Remplit un rectangle avec une image ; `fy` choisit la partie gardée (0 = le haut). */
const fill = (x: Ctx, image: Img, X: number, Y: number, w: number, h: number, fy = 0.3, radius = 0) => {
  x.save();
  x.beginPath();
  // roundRect manque aux Safari d'avant 2023 : les coins restent droits.
  if (radius && typeof x.roundRect === 'function') x.roundRect(X, Y, w, h, radius);
  else x.rect(X, Y, w, h);
  x.clip();
  if (image) {
    const k = Math.max(w / image.naturalWidth, h / image.naturalHeight);
    const a = image.naturalWidth * k;
    const b = image.naturalHeight * k;
    x.drawImage(image, X + (w - a) / 2, Y + (h - b) * fy, a, b);
  } else {
    x.fillStyle = '#1a211c';
    x.fillRect(X, Y, w, h);
  }
  x.restore();
};

const shade = (x: Ctx, X: number, Y: number, w: number, h: number, stops: [number, number][], across = false) => {
  const g = across ? x.createLinearGradient(X, 0, X + w, 0) : x.createLinearGradient(0, Y, 0, Y + h);
  for (const [at, alpha] of stops) g.addColorStop(at, `rgba(5,4,3,${alpha})`);
  x.fillStyle = g;
  x.fillRect(X, Y, w, h);
};

const fit = (x: Ctx, text: string, font: (s: number) => string, size: number, max: number, min = 20) => {
  let s = size;
  x.font = font(s);
  while (s > min && x.measureText(text).width > max) x.font = font(--s);
  return s;
};
const ellipsis = (x: Ctx, text: string, max: number) => {
  if (x.measureText(text).width <= max) return text;
  let cut = text;
  while (cut && x.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

const header = (x: Ctx, { presents, byline }: Common) => {
  x.fillStyle = '#fff';
  drawCenteredFit(x, presents.toUpperCase(), 186, (s) => `500 ${s}px ${BODY}`, 28, 0.42, 900);
  x.fillStyle = 'rgba(255,255,255,.86)';
  drawCenteredFit(x, byline, 246, (s) => `italic 300 ${s}px ${BODY}`, 40, 0, 900);
};

const footer = (x: Ctx, { foot }: Common) => {
  x.fillStyle = 'rgba(255,255,255,.6)';
  x.font = `400 21px ${BODY}`;
  drawTracked(x, foot.toUpperCase(), 70, 1860, 1.7);
  x.font = `600 34px ${BODY}`;
  x.fillStyle = '#fff';
  const w = trackedWidth(x, 'The Bitter', -0.68);
  const X = W - 70 - w - 10;
  drawTracked(x, 'The Bitter', X, 1862, -0.68);
  x.fillStyle = LIME;
  x.beginPath();
  x.arc(X + w + 6, 1858, 4.1, 0, Math.PI * 2);
  x.fill();
};

/** Le titre géant : aussi grand que la largeur et la hauteur le permettent. */
const giant = (x: Ctx, text: string, top: number, capMax: number, max = 980) => {
  let s = 350;
  x.font = anton(s);
  const cap = () => x.measureText('H').actualBoundingBoxAscent || s * 0.86;
  while (s > 90 && (x.measureText(text).width > max || cap() > capMax)) {
    s -= 2;
    x.font = anton(s);
  }
  x.fillStyle = '#fff';
  x.fillText(text, W / 2 - x.measureText(text).width / 2, top + cap());
};

/** Une couronne de la largeur voulue, son coin haut gauche en X, Y. Aussi utilisée par l'écran des prix. */
export const drawWreath = (x: Ctx, X: number, Y: number, width: number, tint?: string) => {
  const k = width / LAUREL.w;
  const layer = document.createElement('canvas');
  layer.width = 600;
  layer.height = 340;
  const c = layer.getContext('2d');
  if (!c) return;
  c.translate(20 - LAUREL.x, 20 - LAUREL.y);
  drawLaurel(c, false);
  if (tint) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = tint;
    c.fillRect(0, 0, 600, 340);
  }
  x.drawImage(layer, X - 20 * k, Y - 20 * k, 600 * k, 340 * k);
};

// ── Générique : mots de liaison fins, informations en gras ──────────────────

const segWidth = (x: Ctx, [text, tone]: Line[number], p: number, g: number, k: number) => {
  x.font = tone ? bold(g * k) : light(p * k);
  return trackedWidth(x, text, (tone ? g * 0.015 : p * 0.1) * k);
};
const lineWidth = (x: Ctx, line: Line, p: number, g: number, k: number) =>
  line.reduce((w, seg) => w + segWidth(x, seg, p, g, k), 0) + p * 0.5 * k * (line.length - 1);
const fitLines = (x: Ctx, lines: Line[], p: number, g: number, max: number) => {
  let k = 1;
  while (k > 0.5 && lines.some((l) => lineWidth(x, l, p, g, k) > max)) k -= 0.02;
  return k;
};
const drawLine = (x: Ctx, line: Line, y: number, p: number, g: number, max: number, k = fitLines(x, [line], p, g, max)) => {
  let X = W / 2 - lineWidth(x, line, p, g, k) / 2;
  for (const seg of line) {
    const [text, tone] = seg;
    const w = segWidth(x, seg, p, g, k);
    x.fillStyle = tone === 2 ? LIME : tone ? '#fff' : 'rgba(255,255,255,.74)';
    drawTracked(x, text, X, tone ? y : y - (g - p) * 0.3 * k, (tone ? g * 0.015 : p * 0.1) * k);
    X += w + p * 0.5 * k;
  }
};

/** La grande couronne du film de l'année. */
const mainWreath = (x: Ctx, film: PosterFilm, label: string, top: number, tint?: string) => {
  ellipseGradient(x, W / 2, top + 149, 250, 150, [[0, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]);
  drawWreath(x, LAUREL.x, top, LAUREL.w, tint);
  const lines = laurelTitleLines(x, film.title.toUpperCase(), heavy, 250);
  const t = top + 77 - (lines.length - 1) * 8;
  const size = lines.length > 1 ? 33 : 46;
  x.fillStyle = 'rgba(255,255,255,.85)';
  drawCenteredFit(x, label.toUpperCase(), t + 18, bold, 22, 0.2, 200, 13);
  x.fillStyle = '#fff';
  lines.forEach((l, i) => drawCenteredFit(x, l, t + 31 + size * 0.87 + i * (size + 1), heavy, size, 0.06, 250, 20));
  x.fillStyle = tint || LIME;
  drawCenteredFit(x, film.score, t + 31 + lines.length * (size + 1) + 62, anton, 64, 0, 250);
};

const bottomBill = (x: Ctx, bill: Line[], y: number) => bill.slice(0, 2).forEach((l, i) => drawLine(x, l, y + i * 42, 24, 32, 900));

export async function renderPalmares(spec: AwardSpec): Promise<Blob> {
  const [canvas, x] = await blank();
  fill(x, await firstImage(spec.films[0].cover), 0, 0, W, 1620, 0.1);
  verticalShade(x, [[0, 0.72], [0.2, 0.02], [0.4, 0], [0.55, 0.5], [0.68, 0.93], [0.78, 1], [1, 1]]);
  header(x, spec);
  mainWreath(x, spec.films[0], spec.laurelLabel, 772);
  x.fillStyle = 'rgba(255,255,255,.9)';
  drawCenteredFit(x, spec.sub, 1122, body, 40, 0, 960);
  giant(x, spec.title, 1196, 214);
  const lines = spec.films
    .slice(1)
    .map((f, i): Line => [[(spec.prizes[i] ?? '').toUpperCase(), 0], [f.title.toUpperCase(), 1], [f.score, 2]]);
  // Une seule taille pour les quatre lignes : la plus longue décide.
  const k = fitLines(x, lines, 32, 56, 950);
  lines.forEach((l, i) => drawLine(x, l, 1490 + i * 69, 32, 56, 950, k));
  bottomBill(x, spec.bill, 1768);
  footer(x, spec);
  applyGrain(x);
  return toBlob(canvas);
}

export async function renderSelection(spec: AwardSpec): Promise<Blob> {
  const [canvas, x] = await blank();
  fill(x, await firstImage(spec.films[0].cover), 0, 0, W, 1620, 0.1);
  verticalShade(x, [[0, 0.72], [0.2, 0.02], [0.36, 0], [0.5, 0.5], [0.63, 0.93], [0.74, 1], [1, 1]]);
  header(x, spec);
  mainWreath(x, spec.films[0], spec.laurelLabel, 742, GOLD);
  x.fillStyle = 'rgba(255,255,255,.9)';
  drawCenteredFit(x, spec.sub, 1096, body, 40, 0, 960);
  giant(x, spec.title, 1130, 250);
  const rest = spec.films.slice(1, 5);
  const w = 232;
  const step = 244;
  const X0 = W / 2 - (rest.length * step - (step - w)) / 2;
  rest.forEach((f, i) => {
    const X = X0 + i * step;
    const mid = X + w / 2;
    const tint = [SILVER, BRONZE][i];
    drawWreath(x, X, 1432, w, tint);
    x.textAlign = 'center';
    x.font = anton(50);
    x.fillStyle = tint || '#fff';
    x.fillText(f.score, mid, 1514);
    x.font = heavy(36);
    const lines = [''];
    for (const word of f.title.toUpperCase().split(' ')) {
      const last = lines[lines.length - 1];
      const joined = `${last} ${word}`.trim();
      if (last && x.measureText(joined).width > 222) lines.push(word);
      else lines[lines.length - 1] = joined;
    }
    if (lines.length > 3) lines[2] = ellipsis(x, `${lines[2]} ${lines[3]}`, 222);
    x.fillStyle = '#fff';
    lines.slice(0, 3).forEach((l, k) => {
      fit(x, l, heavy, 36, 224);
      x.fillText(l, mid, 1606 + k * 40);
    });
    x.textAlign = 'left';
  });
  bottomBill(x, spec.bill, 1766);
  footer(x, spec);
  applyGrain(x);
  return toBlob(canvas);
}

export async function renderTop(spec: TopSpec): Promise<Blob> {
  const [canvas, x] = await blank();
  const films = spec.films.slice(0, 5);
  const h = 226;
  const H1 = 1792 - (films.length - 1) * h;
  const images = await Promise.all(films.map((f, i) => firstImage(i ? f.still : f.cover)));
  fill(x, images[0], 0, 0, W, H1, 0);
  shade(x, 0, 0, W, H1, [[0, 0.72], [0.28, 0.12], [0.55, 0], [0.78, 0.5], [1, 0.9]]);
  header(x, spec);
  const first = films[0].title.toUpperCase();
  let s = 210;
  x.font = anton(s);
  while (s > 60 && x.measureText(first).width > 940) x.font = anton((s -= 2));
  x.fillStyle = '#fff';
  const name = ellipsis(x, first, 940);
  x.fillText(name, W / 2 - x.measureText(name).width / 2, H1 - 56);
  films.slice(1).forEach((f, i) => {
    const y = H1 + i * h;
    fill(x, images[i + 1], 0, y + 4, W, h - 4, 0.3);
    shade(x, 0, y + 4, W, h - 4, [[0, 0.78], [0.45, 0.35], [0.8, 0], [1, 0]], true);
    x.fillStyle = '#fff';
    x.font = anton(84);
    x.fillText(String(i + 2), 70, y + h / 2 + 38);
    const t = f.title.toUpperCase();
    fit(x, t, anton, 62, 820, 40);
    const cap = x.measureText('H').actualBoundingBoxAscent || 50;
    x.fillText(ellipsis(x, t, 820), 152, y + h / 2 + 2 + cap / 2);
  });
  footer(x, spec);
  applyGrain(x);
  return toBlob(canvas);
}

/** « COUP DE CŒUR » s'écrit sur deux lignes dans une colonne étroite. */
const nameLines = (name: string) => {
  const at = name.length > 8 ? name.lastIndexOf(' ') : -1;
  return at > 0 ? [name.slice(0, at), name.slice(at + 1)] : [name];
};

export async function renderTierList(spec: TierSpec): Promise<Blob> {
  const [canvas, x] = await blank();
  const total = spec.rows.reduce((n, r) => n + r.films.length, 0);
  const large = total <= LARGE_TIER_MAX;
  fill(x, await firstImage(spec.hero.cover), 0, 0, W, 1620, 0.1);
  verticalShade(x, [[0, 0.78], [0.14, 0.3], [0.18, 0.22], [0.25, 0.6], [0.34, 0.88], [0.42, 0.98], [0.5, 1], [1, 1]]);
  header(x, spec);
  x.fillStyle = 'rgba(255,255,255,.9)';
  drawCenteredFit(x, spec.sub, 440, body, 40, 0, 960);
  giant(x, spec.title, 470, 190);

  if (large) {
    const X0 = 450;
    const room = W - 70 - X0;
    const weights = spec.rows.map((r, i) => (r.films.length ? ROW_WEIGHTS[i] : 0));
    const unit = Math.min(300, 1070 / weights.reduce((a, b) => a + b, 0));
    const heights = weights.map((w) => Math.min(360, unit * w));
    let y = 716 + (1070 - heights.reduce((a, b) => a + b, 0)) / 2;
    for (let i = 0; i < spec.rows.length; i++) {
      const { name, films } = spec.rows[i];
      const n = films.length;
      if (!n) continue;
      const rowH = heights[i];
      // Les affiches rétrécissent un peu avant de se chevaucher.
      const h = Math.min(rowH - 22, Math.max((rowH - 22) * 0.7, ((room - 12 * (n - 1)) / n) * 1.5));
      const w = h / 1.5;
      const step = Math.min(w + 12, (room - w) / Math.max(1, n - 1));
      const lines = nameLines(name.toUpperCase());
      const size = Math.min(100 - i * 8, rowH * 0.36);
      x.fillStyle = '#fff';
      lines.forEach((l, j) => {
        fit(x, l, anton, Math.round(size), X0 - 105);
        x.fillText(l, 70, y + rowH / 2 + size * 0.4 + (j - (lines.length - 1) / 2) * size * 1.14);
      });
      const images = await Promise.all(films.map((f) => firstImage(f.large)));
      for (let j = n - 1; j >= 0; j--) fill(x, images[j], X0 + j * step, y + (rowH - h) / 2, w, h, 0.5, 8);
      y += rowH;
    }
  } else {
    let y = 712;
    for (let i = 0; i < spec.rows.length; i++) {
      const { name, films } = spec.rows[i];
      x.fillStyle = '#fff';
      fit(x, name.toUpperCase(), anton, 46 - i * 3, 800);
      x.fillText(name.toUpperCase(), 70, y + 36);
      x.font = light(30);
      x.fillStyle = 'rgba(255,255,255,.66)';
      const count = String(films.length);
      x.fillText(count, W - 70 - x.measureText(count).width, y + 36);
      const h = [216, 176, 146, 122, 100][i];
      const w = (h * 2) / 3;
      const step = films.length > 1 ? Math.min(w + 8, (W - 140 - w) / (films.length - 1)) : 0;
      const images = await Promise.all(films.map((f) => firstImage(f.small)));
      for (let j = films.length - 1; j >= 0; j--) {
        x.save();
        x.shadowColor = 'rgba(0,0,0,.7)';
        x.shadowBlur = step < w ? 10 : 0;
        x.fillStyle = '#111';
        x.fillRect(70 + j * step, y + 50, w, h);
        x.restore();
        fill(x, images[j], 70 + j * step, y + 50, w, h, 0.5);
      }
      y += h + 60;
    }
  }
  footer(x, spec);
  applyGrain(x);
  return toBlob(canvas);
}
