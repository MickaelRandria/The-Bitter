/**
 * Story de groupe « L'affiche et la tablée » (maquette G validée le 29/11/2026),
 * dessinée en 1080 × 1920 pour Instagram.
 *
 * En fond, l'affiche floutée ; par-dessus, l'affiche nette, le titre et la note
 * du groupe ; en bas, une carte par personne qui a noté : sa photo, sa note,
 * son prénom. La meilleure note est cerclée de vert fluo.
 *
 * Les zones qu'Instagram recouvre (170 px en haut, 160 en bas, voir
 * utils/photoStory.ts) restent sans texte.
 */
import { SAFE_BOTTOM, SAFE_TOP, STORY_H, STORY_W } from './photoStory';

const FONT = '"Inter", sans-serif';
const LIME = '#D9FF00';
const MARGIN = 75;

export interface GroupStoryPerson {
  name: string;
  /** Note déjà formatée (« 7,7 »). */
  note: string;
  value: number;
  /** Couleur de repli derrière l'initiale. */
  color: string;
  photo: HTMLImageElement | null;
}

export interface GroupStoryData {
  spaceName: string;
  title: string;
  /** Note du groupe formatée (« 7,3 »). */
  note: string;
  /** « Le verdict, à quatre sur quatre ». */
  countLine: string;
  poster: HTMLImageElement | null;
  people: GroupStoryPerson[];
}

/** Recadre une image pour couvrir un rectangle, comme `object-fit: cover`. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, focusY = 0.5) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = (img.naturalHeight - sh) * focusY;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Texte espacé lettre à lettre ; `align` right : `x` est le bord droit. */
function drawTracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, tracking: number, align: 'left' | 'right' = 'left') {
  const chars = [...text];
  const width = chars.reduce((sum, c) => sum + ctx.measureText(c).width + tracking, -tracking);
  let cursor = align === 'right' ? x - width : x;
  ctx.textAlign = 'left';
  for (const c of chars) {
    ctx.fillText(c, cursor, y);
    cursor += ctx.measureText(c).width + tracking;
  }
}

/** Coupe un titre en deux lignes au plus, avec une ellipse si besoin. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

export function renderGroupStory(canvas: HTMLCanvasElement, d: GroupStoryData) {
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d')!;
  ctx.textBaseline = 'alphabetic';

  // ─── Fond : l'affiche floutée, un peu assombrie ───────────────────────────
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  if (d.poster) {
    ctx.save();
    ctx.filter = 'blur(60px) saturate(1.3)';
    drawCover(ctx, d.poster, -110, -110, STORY_W + 220, STORY_H + 220);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  // ─── Ligne du haut ────────────────────────────────────────────────────────
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 27px ${FONT}`;
  drawTracked(ctx, d.spaceName.toUpperCase(), MARGIN, SAFE_TOP + 22, 8);
  ctx.globalAlpha = 0.85;
  ctx.font = `700 27px ${FONT}`;
  drawTracked(ctx, 'THE BITTER', STORY_W - MARGIN, SAFE_TOP + 22, 8, 'right');
  ctx.globalAlpha = 1;

  // ─── L'affiche nette ──────────────────────────────────────────────────────
  const posterY = SAFE_TOP + 70;
  const posterH = 860;
  const posterW = STORY_W - MARGIN * 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 80;
  ctx.shadowOffsetY = 40;
  roundRect(ctx, MARGIN, posterY, posterW, posterH, 58);
  ctx.fillStyle = '#111';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, MARGIN, posterY, posterW, posterH, 58);
  ctx.clip();
  if (d.poster) drawCover(ctx, d.poster, MARGIN, posterY, posterW, posterH, 0.25);
  ctx.restore();

  // ─── Titre, ligne du verdict, note du groupe ──────────────────────────────
  const blockTop = posterY + posterH + 60;
  ctx.font = `900 170px ${FONT}`;
  const noteW = ctx.measureText(d.note).width;
  const noteBaseline = blockTop + 136;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'right';
  ctx.fillText(d.note, STORY_W - MARGIN, noteBaseline);
  ctx.textAlign = 'left';
  const textMax = posterW - noteW - 40;
  ctx.font = `900 52px ${FONT}`;
  const lines = wrap(ctx, d.title, textMax, 2);
  const countBaseline = noteBaseline;
  const titleBottom = countBaseline - 48;
  lines.forEach((line, i) => ctx.fillText(line, MARGIN, titleBottom - (lines.length - 1 - i) * 58));
  ctx.globalAlpha = 0.85;
  ctx.font = `700 29px ${FONT}`;
  ctx.fillText(wrap(ctx, d.countLine, textMax, 1)[0], MARGIN, countBaseline);
  ctx.globalAlpha = 1;

  // ─── La tablée : une carte par personne ───────────────────────────────────
  const n = Math.max(1, d.people.length);
  const gap = 21;
  const cardW = (posterW - gap * (n - 1)) / n;
  const avatar = Math.min(139, cardW - 28);
  const cardH = avatar + 176;
  const cardY = STORY_H - SAFE_BOTTOM - 30 - cardH;
  const best = Math.max(...d.people.map((p) => p.value));
  d.people.forEach((p, i) => {
    const x = MARGIN + i * (cardW + gap);
    const top = p.value === best;
    ctx.fillStyle = 'rgba(12,12,12,0.42)';
    roundRect(ctx, x, cardY, cardW, cardH, 48);
    ctx.fill();

    const cx = x + cardW / 2;
    const cy = cardY + 32 + avatar / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, avatar / 2, 0, Math.PI * 2);
    ctx.clip();
    if (p.photo) drawCover(ctx, p.photo, cx - avatar / 2, cy - avatar / 2, avatar, avatar);
    else {
      ctx.fillStyle = p.color;
      ctx.fillRect(cx - avatar / 2, cy - avatar / 2, avatar, avatar);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round(avatar * 0.4)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((p.name[0] ?? '?').toUpperCase(), cx, cy + 2);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
    ctx.lineWidth = 6;
    ctx.strokeStyle = top ? LIME : 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, avatar / 2 - 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = top ? LIME : '#FFFFFF';
    ctx.font = `900 ${n > 4 ? 46 : 54}px ${FONT}`;
    ctx.fillText(p.note, cx, cy + avatar / 2 + 74);
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.9;
    ctx.font = `700 ${n > 4 ? 23 : 27}px ${FONT}`;
    ctx.fillText(wrap(ctx, p.name, cardW - 24, 1)[0], cx, cy + avatar / 2 + 120);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  });
}
