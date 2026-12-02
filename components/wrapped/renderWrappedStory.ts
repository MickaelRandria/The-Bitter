import { ensurePosterFonts } from '../yearStories/renderYearPoster';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import type { WrappedFilm, WrappedStats } from './wrappedData';
import { fr1 } from './wrappedData';

/**
 * Les deux stories à partager du Wrapped, en 1080 × 1920, dans la forme du récap B :
 * « 2026 » en quatre chiffres remplis d'images de films. Le récap de l'année sur
 * crème (chiffres clés à droite, top 5 en bas) ; le top 5 sur vert (films 2 à 5
 * à droite, le n°1 en grand en bas). L'app affiche ces images telles quelles.
 */

const W = 1080;
const H = 1920;
const GREEN = '#102819';
const CREAM = '#F1EDE1';
const DISPLAY = '"Anton", "Impact", "Arial Narrow", sans-serif';
const BODY = '"Inter", system-ui, sans-serif';

const loadImage = (url: string | null | undefined): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 12000);
    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image.naturalWidth > 0 ? image : null);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    image.src = url;
  });

const cover = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
  const r = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * r;
  const ih = img.naturalHeight * r;
  // Découpée à sa zone : une affiche verticale débordait sous les chiffres.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  ctx.restore();
};

/** L'image du film en grand pour la story : la taille de l'écran (w780) serait floue en 1080 px. */
const large = (url: string | null) => (url ? url.replace('/w780/', '/w1280/') : null);

const fit = (ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, max: number, start: number) => {
  let size = start;
  ctx.font = font(size);
  while (size > 20 && ctx.measureText(text).width > max) {
    size -= 4;
    ctx.font = font(size);
  }
  return size;
};

/** Récap B : « 2026 » en quatre chiffres remplis d'images, chiffres clés à droite, top 5 en bas. */
export async function renderWrappedRecap(
  stats: WrappedStats,
  _firstName: string | undefined,
  backdrops: (string | null)[],
  label = 'MON ANNÉE DE CINÉMA'
): Promise<string> {
  await ensurePosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);
  const imgs = await Promise.all(
    recapFilms(stats).map((f, i) => loadImage(large(backdrops[i] ?? null) ?? (f.poster ? resizeTmdbImage(f.poster, 'w780') : null)))
  );
  gridHead(ctx, GREEN, label);
  digitGrid(ctx, imgs, '#1B3825');

  recapCells(stats).forEach(([value, name], i) => {
    const top = 332 + i * 196;
    ctx.fillStyle = 'rgba(27,56,37,0.3)';
    ctx.fillRect(760, top, 240, 2);
    ctx.fillStyle = '#1B3825';
    const size = fit(ctx, value, (z) => `400 ${z}px ${DISPLAY}`, 240, /^[0-9 ,H]+$/.test(value) ? 76 : 56);
    ctx.fillText(value, 760, top + 20 + Math.round(size * 0.92));
    ctx.font = `600 18px ${BODY}`;
    ctx.fillStyle = 'rgba(27,56,37,0.75)';
    ctx.fillText(spaced(name), 760, top + 20 + 76 + 30);
  });

  // Le top 5 en une ligne qui passe à la ligne.
  ctx.fillStyle = 'rgba(27,56,37,0.3)';
  ctx.fillRect(80, 1576, W - 160, 2);
  ctx.font = `600 18px ${BODY}`;
  ctx.fillStyle = 'rgba(27,56,37,0.75)';
  ctx.fillText(spaced('MON TOP 5'), 80, 1576 + 24 + 16);
  let x = 80;
  let y = 1576 + 24 + 16 + 20 + 30;
  stats.top5.forEach((f, i) => {
    const num = `0${i + 1}`;
    ctx.font = `400 30px ${DISPLAY}`;
    const nw = ctx.measureText(num).width + 12;
    ctx.font = `400 24px ${SEMI}`;
    const t = f.title.toUpperCase();
    const tw = Math.min(ctx.measureText(t).width, W - 160 - nw);
    if (x > 80 && x + nw + tw > W - 80) {
      x = 80;
      y += 44;
    }
    ctx.fillStyle = '#1B3825';
    ctx.font = `400 30px ${DISPLAY}`;
    ctx.fillText(num, x, y);
    ctx.font = `400 24px ${SEMI}`;
    ctx.fillText(t, x + nw, y, W - 160 - nw);
    x += nw + tw + 36;
  });

  gridFoot(ctx, '#1B3825');
  grain(ctx, 16);
  return canvas.toDataURL('image/png');
}

/** Coupe une phrase en lignes d'au plus `max` px. */
const wrap = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur ? cur + ' ' + word : word;
    if (ctx.measureText(next).width > max && cur) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
};

/** Un grain de pellicule très léger, pour que l'image ne fasse pas « numérique ». */
const grain = (ctx: CanvasRenderingContext2D, amount = 14) => {
  const data = ctx.getImageData(0, 0, W, H);
  const d = data.data;
  let seed = 7;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = ((seed / 2147483647) - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(data, 0, 0);
};

/** La story du top 5 : la grille du récap B, couleurs inversées. */
export function renderWrappedHeart(
  final: WrappedFilm,
  rest: WrappedFilm[],
  backdrop: string | null,
  restBackdrops: (string | null)[] = [],
  label = 'MON TOP 5 DE 2026'
): Promise<string> {
  return renderTop5Grid(final, rest, backdrop, restBackdrops, label);
}

const MONTHS_UP = ['JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE'];
const WIDE = '"ArchivoWide", "Inter", system-ui, sans-serif';
const SEMI = '"ArchivoSemi", "Inter", system-ui, sans-serif';

/** Lettres espacées d'une espace fine (le canvas de Safari ignore letterSpacing). */
const spaced = (text: string) => text.split('').join(String.fromCharCode(8202));

/** Les films qui remplissent « 2026 » : le film de l'année, puis la suite du top 5. */
export const recapFilms = (stats: WrappedStats) => [stats.best, ...stats.top5.filter((f) => f.id !== stats.best.id)].slice(0, 4);

/** Les six chiffres clés de la colonne de droite. */
export const recapCells = (stats: WrappedStats): [string, string][] =>
  (
    [
      [String(stats.films.length), 'FILMS VUS'],
      [`${stats.hours} H`, 'DE FILMS'],
      stats.screenings ? [String(stats.screenings), 'SÉANCES AU CINÉ'] : null,
      [fr1(stats.avg), 'NOTE MOYENNE'],
      stats.genre ? [stats.genre.name.toUpperCase(), 'GENRE N°1'] : null,
      stats.month ? [MONTHS_UP[stats.month.index], 'MOIS RECORD'] : null,
    ].filter(Boolean) as [string, string][]
  ).slice(0, 6);

/** L'en-tête du récap B : logo, « WRAPPED 2026 », filet, titre large. */
const gridHead = (ctx: CanvasRenderingContext2D, ink: string, label: string) => {
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ink;
  ctx.font = `900 42px ${BODY}`;
  ctx.fillText('The Bitter', 80, 124);
  ctx.font = `400 22px ${BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText(spaced('WRAPPED 2026'), W - 80, 120);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 0.55;
  ctx.fillRect(80, 160, W - 160, 2);
  ctx.globalAlpha = 1;
  const size = fit(ctx, label, (z) => `400 ${z}px ${WIDE}`, W - 160, 44);
  ctx.fillText(label, 80, 208 + Math.round(size * 0.9));
};

/**
 * « 2026 » sur deux lignes, chaque chiffre rempli de l'image d'un film,
 * aux places de la maquette (colonnes à 72 et 382, lignes à 342 et 940, 570 px de haut).
 */
const digitGrid = (ctx: CanvasRenderingContext2D, imgs: (HTMLImageElement | null)[], empty: string) => {
  ctx.font = `400 100px ${DISPLAY}`;
  const ascent = ctx.measureText('2').actualBoundingBoxAscent || 73;
  const size = Math.round(570 / (ascent / 100));
  const cells: [string, number, number][] = [
    ['2', 72, 342],
    ['0', 382, 342],
    ['2', 72, 940],
    ['6', 382, 940],
  ];
  cells.forEach(([digit, x, top], i) => {
    const off = document.createElement('canvas');
    off.width = 320;
    off.height = 600;
    const o = off.getContext('2d')!;
    o.font = `400 ${size}px ${DISPLAY}`;
    o.textBaseline = 'alphabetic';
    o.fillStyle = '#fff';
    o.fillText(digit, 0, 570);
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = empty;
    o.fillRect(0, 0, off.width, off.height);
    const img = imgs[i];
    if (img) cover(o, img, 0, 0, off.width, off.height);
    ctx.drawImage(off, x, top);
  });
};

/** Le pied : adresse, arcs, « B. ». */
const gridFoot = (ctx: CanvasRenderingContext2D, ink: string) => {
  ctx.fillStyle = ink;
  ctx.font = `400 24px ${BODY}`;
  ctx.fillText('thebitter.watch', 80, 1832);
  ctx.save();
  ctx.translate(W / 2 - 46, 1790);
  ctx.scale(92 / 160, 74 / 130);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  const arcs = [
    [34, 110, -10, 10, 142, -20, 128, 110],
    [40, 106, 6, 18, 134, -2, 122, 102],
    [46, 102, 22, 26, 126, 16, 116, 94],
    [52, 98, 38, 34, 118, 34, 110, 86],
    [58, 94, 54, 42, 110, 52, 104, 78],
    [64, 90, 70, 50, 102, 70, 98, 70],
  ];
  for (const [a, b, c, d, e, f, g, h] of arcs) {
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.bezierCurveTo(c, d, e, f, g, h);
    ctx.stroke();
  }
  ctx.restore();
  ctx.font = `400 48px ${WIDE}`;
  ctx.fillStyle = ink;
  ctx.textAlign = 'right';
  ctx.fillText('B', W - 96, 1842);
  ctx.textAlign = 'left';
  ctx.beginPath();
  ctx.arc(W - 86, 1836, 6, 0, Math.PI * 2);
  ctx.fill();
};

/**
 * Le top 5 dans la forme du récap B, couleurs inversées : fond vert, texte crème.
 * « 2026 » rempli des films 1 à 4 ; à droite les films 2 à 5 ; en bas le n°1 en grand.
 */
async function renderTop5Grid(final: WrappedFilm, rest: WrappedFilm[], backdrop: string | null, restBackdrops: (string | null)[], label: string) {
  await ensurePosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H);
  const four = rest.slice(0, 4);
  const imgs = await Promise.all([
    loadImage(large(backdrop) ?? (final.poster ? resizeTmdbImage(final.poster, 'w780') : null)),
    ...four.slice(0, 3).map((f, i) => loadImage(large(restBackdrops[i] ?? null) ?? (f.poster ? resizeTmdbImage(f.poster, 'w780') : null))),
  ]);
  gridHead(ctx, CREAM, label);
  digitGrid(ctx, imgs, '#24452F');

  // 02 → 05 dans la colonne de droite.
  const rowH = 1184 / 4;
  four.forEach((f, i) => {
    const top = 332 + i * rowH;
    ctx.fillStyle = 'rgba(241,237,225,0.3)';
    ctx.fillRect(760, top, 240, 2);
    ctx.fillStyle = CREAM;
    ctx.font = `400 76px ${DISPLAY}`;
    ctx.fillText(`0${i + 2}`, 760, top + 20 + 70);
    ctx.font = `400 24px ${SEMI}`;
    const lines = wrap(ctx, f.title.toUpperCase(), 240);
    const shown = lines.slice(0, 3);
    if (lines.length > 3) shown[2] = shown[2].replace(/\s*\S*$/, '') + '…';
    shown.forEach((l, k) => ctx.fillText(l, 760, top + 20 + 70 + 44 + k * 32, 240));
  });

  // Le n°1 en bas, aussi large que la story.
  ctx.fillStyle = 'rgba(241,237,225,0.3)';
  ctx.fillRect(80, 1576, W - 160, 2);
  ctx.font = `600 18px ${BODY}`;
  ctx.fillStyle = 'rgba(241,237,225,0.75)';
  ctx.fillText(spaced('MON N°1'), 80, 1576 + 24 + 16);
  ctx.fillStyle = CREAM;
  const t = final.title.toUpperCase();
  const size = fit(ctx, t, (z) => `400 ${z}px ${DISPLAY}`, W - 160, 120);
  ctx.fillText(t, 80, 1576 + 24 + 16 + 20 + Math.round(size * 0.86));

  gridFoot(ctx, CREAM);
  grain(ctx, 12);
  return canvas.toDataURL('image/png');
}
