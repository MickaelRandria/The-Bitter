import { ensurePosterFonts } from '../yearStories/renderYearPoster';
import { resizeTmdbImage } from '../../utils/tmdbImage';
import type { WrappedFilm, WrappedStats } from './wrappedData';
import { fr1 } from './wrappedData';

/**
 * Les deux stories à partager du Wrapped, en 1080 × 1920 : le récap de l'année
 * (photo du film de l'année en plein cadre, « 2026 » à cheval, chiffres clés) et
 * le top du cœur. Mêmes couleurs que les écrans : vert presque noir, crème.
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
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
};

const fit = (ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, max: number, start: number) => {
  let size = start;
  ctx.font = font(size);
  while (size > 20 && ctx.measureText(text).width > max) {
    size -= 4;
    ctx.font = font(size);
  }
  return size;
};

const header = (ctx: CanvasRenderingContext2D, right: string) => {
  ctx.fillStyle = CREAM;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 46px ${BODY}`;
  ctx.textAlign = 'left';
  ctx.fillText('The Bitter', 80, 150);
  ctx.font = `400 24px ${BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText(right.split('').join(String.fromCharCode(8202)), W - 80, 146);
  ctx.textAlign = 'left';
};

const shade = (ctx: CanvasRenderingContext2D, from: number, to: number) => {
  const g = ctx.createLinearGradient(0, from, 0, to);
  g.addColorStop(0, 'rgba(16,40,25,0)');
  g.addColorStop(1, GREEN);
  ctx.fillStyle = g;
  ctx.fillRect(0, from, W, to - from);
};

export async function renderWrappedRecap(stats: WrappedStats, firstName: string | undefined, backdrop: string | null): Promise<string> {
  await ensurePosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H);
  const photo = await loadImage(backdrop ?? (stats.best.poster ? resizeTmdbImage(stats.best.poster, 'w780') : null));
  if (photo) {
    cover(ctx, photo, 0, 0, W, 1060);
    shade(ctx, 520, 1060);
  }
  const top = ctx.createLinearGradient(0, 0, 0, 260);
  top.addColorStop(0, 'rgba(16,40,25,0.7)');
  top.addColorStop(1, 'rgba(16,40,25,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 260);
  header(ctx, 'WRAPPED 2026');

  ctx.fillStyle = CREAM;
  ctx.font = `400 300px ${DISPLAY}`;
  ctx.fillText(String(stats.year), 64, 1060);

  ctx.font = `700 30px ${BODY}`;
  ctx.fillText(('MON ANNÉE DE CINÉMA' + (firstName ? ' · ' + firstName.toUpperCase() : '')).slice(0, 52), 80, 1140);

  const cells: [string, string][] = [
    [String(stats.films.length), 'FILMS VUS'],
    [`${stats.hours} H`, 'DE FILMS'],
    stats.screenings ? [String(stats.screenings), 'SÉANCES'] : [fr1(stats.avg), 'NOTE MOYENNE'],
    stats.screenings ? [fr1(stats.avg), 'NOTE MOYENNE'] : [stats.genre?.name.toUpperCase() ?? '—', 'GENRE N°1'],
  ];
  cells.forEach(([value, label], i) => {
    const x = 80 + (i % 2) * 470;
    const y = 1260 + Math.floor(i / 2) * 170;
    ctx.fillStyle = CREAM;
    fit(ctx, value, (s) => `400 ${s}px ${DISPLAY}`, 420, 96);
    ctx.fillText(value, x, y);
    ctx.font = `600 24px ${BODY}`;
    ctx.fillStyle = 'rgba(241,237,225,0.72)';
    ctx.fillText(label, x, y + 44);
  });

  ctx.fillStyle = 'rgba(241,237,225,0.35)';
  ctx.fillRect(80, 1560, W - 160, 2);
  ctx.fillStyle = CREAM;
  ctx.font = `700 26px ${BODY}`;
  ctx.fillText('TOP 5', 80, 1620);
  ctx.font = `500 30px ${BODY}`;
  let y = 1670;
  stats.top5.forEach((f, i) => {
    const line = `${i + 1}. ${f.title}`;
    fit(ctx, line, (s) => `500 ${s}px ${BODY}`, W - 320, 30);
    ctx.fillText(line, 80, y);
    y += 44;
  });
  ctx.font = `600 24px ${BODY}`;
  ctx.fillStyle = 'rgba(241,237,225,0.72)';
  ctx.textAlign = 'right';
  ctx.fillText('thebitter.watch', W - 80, 1840);
  ctx.textAlign = 'left';
  return canvas.toDataURL('image/png');
}

export async function renderWrappedHeart(final: WrappedFilm, rest: WrappedFilm[], line: string, backdrop: string | null): Promise<string> {
  await ensurePosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H);
  const [photo, ...posters] = await Promise.all([
    loadImage(backdrop ?? (final.poster ? resizeTmdbImage(final.poster, 'w780') : null)),
    ...rest.map((f) => loadImage(f.poster ? resizeTmdbImage(f.poster, 'w342') : null)),
  ]);
  if (photo) {
    cover(ctx, photo, 0, 0, W, 1180);
    shade(ctx, 560, 1180);
  }
  header(ctx, 'MON TOP DU CŒUR 2026');

  ctx.fillStyle = CREAM;
  const title = final.title.toUpperCase();
  const size = fit(ctx, title, (s) => `400 ${s}px ${DISPLAY}`, W - 140, 220);
  ctx.fillText(title, 70, 1150);
  ctx.font = `400 34px ${BODY}`;
  ctx.fillStyle = 'rgba(241,237,225,0.88)';
  // Deux lignes au plus pour la phrase du cœur.
  const words = line.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (ctx.measureText(next).width > W - 160 && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, 80, 1150 + 70 + i * 48 + Math.max(0, 60 - size / 4)));

  const gap = 20;
  const pw = (W - 160 - gap * 3) / 4;
  const ph = pw * 1.5;
  const py = 1440;
  rest.slice(0, 4).forEach((f, i) => {
    const x = 80 + i * (pw + gap);
    const img = posters[i];
    if (img) cover(ctx, img, x, py, pw, ph);
    else {
      ctx.fillStyle = '#1B3825';
      ctx.fillRect(x, py, pw, ph);
    }
    ctx.fillStyle = 'rgba(241,237,225,0.75)';
    ctx.font = `600 24px ${BODY}`;
    ctx.fillText(`0${i + 2}`, x, py + ph + 36);
  });
  ctx.font = `600 24px ${BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText('thebitter.watch', W - 80, 1860);
  ctx.textAlign = 'left';
  return canvas.toDataURL('image/png');
}
