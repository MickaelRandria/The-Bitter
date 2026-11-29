/**
 * Story de groupe « L'affiche et la tablée » (maquette G validée le 29/11/2026),
 * dessinée en 1080 × 1920 pour Instagram, fixe ou animée.
 *
 * En fond, l'affiche floutée ; par-dessus, l'affiche nette, le titre et la note
 * du groupe ; en bas, une carte par personne qui a noté : sa photo, sa note,
 * son prénom. La meilleure note est cerclée de vert fluo.
 *
 * L'animation dure 9 s (maquette « G animée ») : les visages et « Le verdict
 * est tombé », l'affiche qui monte, la note qui défile comme un compteur, les
 * cartes en cascade, le vert fluo de la meilleure note, puis le logo. Un seul
 * mouvement, une seule courbe. L'image fixe est l'instant `STILL_AT`, où tout
 * est en place : les deux ne peuvent pas diverger.
 *
 * Les zones qu'Instagram recouvre (170 px en haut, 160 en bas, voir
 * utils/photoStory.ts) restent sans texte.
 */
import { SAFE_BOTTOM, SAFE_TOP, STORY_H, STORY_W } from './photoStory';

const FONT = '"Inter", sans-serif';
const LIME = '#D9FF00';
const MARGIN = 75;

/** Durée de l'animation, en secondes. */
export const STORY_SECONDS = 9;
/** L'instant de l'image fixe : tout est arrivé, rien n'est reparti. */
export const STILL_AT = 6;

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
  /** « Le verdict est tombé », pour l'ouverture de la version animée. */
  introLine: string;
  poster: HTMLImageElement | null;
  people: GroupStoryPerson[];
}

// ─── Outils de dessin ─────────────────────────────────────────────────────────

const makeCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};

/** Recadre une image pour couvrir un rectangle, comme `object-fit: cover`. */
function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, focusY = 0.5) {
  const iw = 'naturalWidth' in img ? (img as HTMLImageElement).naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? (img as HTMLImageElement).naturalHeight : img.height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) * focusY, sw, sh, x, y, w, h);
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

/** Texte espacé lettre à lettre ; `align` right : `x` est le bord droit, center : le milieu. */
function drawTracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, tracking: number, align: 'left' | 'right' | 'center' = 'left') {
  const chars = [...text];
  const width = chars.reduce((sum, c) => sum + ctx.measureText(c).width + tracking, -tracking);
  let cursor = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  ctx.textAlign = 'left';
  for (const c of chars) {
    ctx.fillText(c, cursor, y);
    cursor += ctx.measureText(c).width + tracking;
  }
}

/** Coupe un texte en `maxLines` lignes au plus, avec une ellipse si besoin. */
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

/** Avatar rond : la photo, sinon l'initiale sur la couleur du membre. */
function drawAvatar(ctx: CanvasRenderingContext2D, p: GroupStoryPerson, cx: number, cy: number, size: number, ring: string, ringWidth: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (p.photo) drawCover(ctx, p.photo, cx - size / 2, cy - size / 2, size, size);
  else {
    ctx.fillStyle = p.color;
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(size * 0.4)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((p.name[0] ?? '?').toUpperCase(), cx, cy + 2);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  ctx.lineWidth = ringWidth;
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2 - ringWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
}

// ─── Le temps ─────────────────────────────────────────────────────────────────

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Avancement de 0 à 1 entre deux instants (en secondes). */
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** La courbe de toute l'animation : une sortie douce, sans rebond. */
const ease = (x: number) => 1 - Math.pow(1 - x, 3);
/** Le compteur ralentit plus longtemps avant de se poser. */
const easeRoll = (x: number) => 1 - Math.pow(1 - x, 4);

// ─── Préparation : ce qui ne bouge pas se dessine une fois ───────────────────

interface Prepared {
  data: GroupStoryData;
  bg: HTMLCanvasElement;
  posterCard: HTMLCanvasElement;
  posterPad: number;
  posterY: number;
  titleLines: string[];
  countLine: string;
  noteBaseline: number;
  noteChars: { ch: string; x: number; w: number }[];
  noteRight: number;
  noteLeft: number;
  cards: { plain: HTMLCanvasElement; lime: HTMLCanvasElement | null; x: number }[];
  cardY: number;
  faces: HTMLCanvasElement[];
}

const prepared = new WeakMap<GroupStoryData, Prepared>();

function prepare(d: GroupStoryData): Prepared {
  const cached = prepared.get(d);
  if (cached) return cached;
  const posterW = STORY_W - MARGIN * 2;
  const posterH = 860;
  const posterY = SAFE_TOP + 70;

  // Fond : l'affiche floutée, un peu assombrie.
  const bg = makeCanvas(STORY_W, STORY_H);
  const b = bg.getContext('2d')!;
  b.fillStyle = '#222';
  b.fillRect(0, 0, STORY_W, STORY_H);
  if (d.poster) {
    b.save();
    b.filter = 'blur(60px) saturate(1.3)';
    drawCover(b, d.poster, -110, -110, STORY_W + 220, STORY_H + 220);
    b.restore();
  }
  b.fillStyle = 'rgba(0,0,0,0.24)';
  b.fillRect(0, 0, STORY_W, STORY_H);

  // L'affiche nette, avec son ombre.
  const pad = 160;
  const posterCard = makeCanvas(posterW + pad * 2, posterH + pad * 2);
  const pc = posterCard.getContext('2d')!;
  pc.save();
  pc.shadowColor = 'rgba(0,0,0,0.55)';
  pc.shadowBlur = 80;
  pc.shadowOffsetY = 40;
  roundRect(pc, pad, pad, posterW, posterH, 58);
  pc.fillStyle = '#111';
  pc.fill();
  pc.restore();
  pc.save();
  roundRect(pc, pad, pad, posterW, posterH, 58);
  pc.clip();
  if (d.poster) drawCover(pc, d.poster, pad, pad, posterW, posterH, 0.25);
  pc.restore();

  // Titre et note : mesurés une fois.
  const m = makeCanvas(10, 10).getContext('2d')!;
  const blockTop = posterY + posterH + 60;
  const noteBaseline = blockTop + 136;
  m.font = `900 170px ${FONT}`;
  const noteRight = STORY_W - MARGIN;
  const widths = [...d.note].map((ch) => m.measureText(ch).width);
  const noteW = widths.reduce((a, w) => a + w, 0);
  let cursor = noteRight - noteW;
  const noteChars = [...d.note].map((ch, i) => {
    const item = { ch, x: cursor, w: widths[i] };
    cursor += widths[i];
    return item;
  });
  const textMax = posterW - noteW - 40;
  m.font = `900 52px ${FONT}`;
  const titleLines = wrap(m, d.title, textMax, 2);
  m.font = `700 29px ${FONT}`;
  const countLine = wrap(m, d.countLine, textMax, 1)[0];

  // Les cartes : une version blanche, et une verte pour la meilleure note.
  const n = Math.max(1, d.people.length);
  const gap = 21;
  const cardW = (posterW - gap * (n - 1)) / n;
  const avatar = Math.min(139, cardW - 28);
  const cardH = avatar + 176;
  const cardY = STORY_H - SAFE_BOTTOM - 30 - cardH;
  const best = Math.max(...d.people.map((p) => p.value));
  const drawCard = (p: GroupStoryPerson, lime: boolean) => {
    const c = makeCanvas(cardW, cardH);
    const x = c.getContext('2d')!;
    x.fillStyle = 'rgba(12,12,12,0.42)';
    roundRect(x, 0, 0, cardW, cardH, 48);
    x.fill();
    const cx = cardW / 2;
    const cy = 32 + avatar / 2;
    drawAvatar(x, p, cx, cy, avatar, lime ? LIME : 'rgba(255,255,255,0.85)', 6);
    x.textAlign = 'center';
    x.fillStyle = lime ? LIME : '#FFFFFF';
    x.font = `900 ${n > 4 ? 46 : 54}px ${FONT}`;
    x.fillText(p.note, cx, cy + avatar / 2 + 74);
    x.fillStyle = '#FFFFFF';
    x.globalAlpha = 0.9;
    x.font = `700 ${n > 4 ? 23 : 27}px ${FONT}`;
    x.fillText(wrap(x, p.name, cardW - 24, 1)[0], cx, cy + avatar / 2 + 120);
    return c;
  };
  const cards = d.people.map((p, i) => ({
    plain: drawCard(p, false),
    lime: p.value === best ? drawCard(p, true) : null,
    x: MARGIN + i * (cardW + gap),
  }));

  // Les visages de l'ouverture.
  const face = 155;
  const faces = d.people.map((p) => {
    const c = makeCanvas(face, face);
    drawAvatar(c.getContext('2d')!, p, face / 2, face / 2, face, '#FFFFFF', 8);
    return c;
  });

  const out: Prepared = {
    data: d,
    bg,
    posterCard,
    posterPad: pad,
    posterY,
    titleLines,
    countLine,
    noteBaseline,
    noteChars,
    noteRight,
    noteLeft: noteRight - noteW,
    cards,
    cardY,
    faces,
  };
  prepared.set(d, out);
  return out;
}

// ─── Une image de l'animation ─────────────────────────────────────────────────

/** Un bloc qui monte en place puis repart (le titre, la note, la ligne du haut). */
const rise = (t: number, delay: number) => {
  const k = ease(seg(t, 2.34 + delay, 2.88 + delay));
  const o = ease(seg(t, 7.74 + delay, 8.19 + delay));
  return { alpha: k * (1 - o), dy: 48 * (1 - k) - 32 * o };
};

/** Le compteur : chaque chiffre défile de 0 jusqu'à sa valeur, un tour complet en plus. */
function drawRoller(ctx: CanvasRenderingContext2D, p: Prepared, t: number) {
  const step = 180;
  let digitIndex = 0;
  for (const c of p.noteChars) {
    if (!/[0-9]/.test(c.ch)) {
      ctx.fillText(c.ch, c.x, p.noteBaseline);
      continue;
    }
    const target = Number(c.ch) + 10;
    const start = 2.7 + digitIndex * 0.14;
    const offset = easeRoll(seg(t, start, start + 1.44)) * target;
    digitIndex += 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.x - 30, p.noteBaseline - 135, c.w + 60, 160);
    ctx.clip();
    ctx.textAlign = 'center';
    const base = Math.floor(offset);
    for (let k = base - 1; k <= base + 1; k++) {
      if (k < 0) continue;
      ctx.fillText(String(k % 10), c.x + c.w / 2, p.noteBaseline + (k - offset) * step);
    }
    ctx.restore();
    ctx.textAlign = 'left';
  }
}

export function drawGroupStoryFrame(canvas: HTMLCanvasElement, d: GroupStoryData, t: number) {
  const p = prepare(d);
  if (canvas.width !== STORY_W) canvas.width = STORY_W;
  if (canvas.height !== STORY_H) canvas.height = STORY_H;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0c0c0c';
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  // Fond : apparaît en se resserrant, s'efface à la fin.
  const bgAlpha = ease(seg(t, 0, 0.72)) * (1 - seg(t, 8.28, 9));
  const bgScale = 1 + 0.08 * (1 - seg(t, 0, 8.28));
  ctx.save();
  ctx.globalAlpha = bgAlpha;
  ctx.translate(STORY_W / 2, STORY_H / 2);
  ctx.scale(bgScale, bgScale);
  ctx.drawImage(p.bg, -STORY_W / 2, -STORY_H / 2);
  ctx.restore();

  // Ouverture : les visages, puis « Le verdict est tombé ».
  const introOut = ease(seg(t, 1.26, 1.71));
  if (introOut < 1) {
    const face = 155;
    const overlap = 32;
    const rowW = p.faces.length * face - (p.faces.length - 1) * overlap;
    const rowY = STORY_H / 2 - 230;
    p.faces.forEach((img, i) => {
      const k = ease(seg(t, i * 0.08, i * 0.08 + 0.45));
      const s = 0.6 + 0.4 * k;
      const cx = STORY_W / 2 - rowW / 2 + i * (face - overlap) + face / 2;
      ctx.save();
      ctx.globalAlpha = k * (1 - introOut);
      ctx.translate(cx, rowY + face / 2 - 75 * introOut);
      ctx.scale(s, s);
      ctx.drawImage(img, -face / 2, -face / 2);
      ctx.restore();
    });
    const k = ease(seg(t, 0, 0.54));
    ctx.save();
    ctx.globalAlpha = k * (1 - introOut);
    ctx.translate(0, 43 * (1 - k) - 75 * introOut);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 29px ${FONT}`;
    drawTracked(ctx, d.spaceName.toUpperCase(), STORY_W / 2, rowY + face + 110, 9, 'center');
    ctx.font = `900 92px ${FONT}`;
    ctx.textAlign = 'center';
    const intro = wrap(ctx, d.introLine, STORY_W - MARGIN * 2 - 120, 2);
    intro.forEach((line, i) => ctx.fillText(line, STORY_W / 2, rowY + face + 230 + i * 96));
    ctx.textAlign = 'left';
    ctx.restore();
  }

  // L'affiche : monte en se précisant, repart en s'effaçant.
  const pk = ease(seg(t, 1.53, 2.34));
  const po = ease(seg(t, 7.74, 8.28));
  const posterAlpha = pk * (1 - po);
  if (posterAlpha > 0) {
    const s = (0.9 + 0.1 * pk) * (1 - 0.05 * po);
    const blur = 37 * (1 - pk) + 32 * po;
    const cx = STORY_W / 2;
    const cy = p.posterY + 430 + 213 * (1 - pk);
    ctx.save();
    ctx.globalAlpha = posterAlpha;
    if (blur > 0.5) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.drawImage(p.posterCard, -p.posterCard.width / 2, -p.posterCard.height / 2);
    ctx.restore();
  }

  // Ligne du haut.
  const top = rise(t, 0);
  if (top.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = top.alpha;
    ctx.translate(0, top.dy);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 27px ${FONT}`;
    drawTracked(ctx, d.spaceName.toUpperCase(), MARGIN, SAFE_TOP + 22, 8);
    ctx.globalAlpha = top.alpha * 0.85;
    ctx.font = `700 27px ${FONT}`;
    drawTracked(ctx, 'THE BITTER', STORY_W - MARGIN, SAFE_TOP + 22, 8, 'right');
    ctx.restore();
  }

  // Titre et ligne du verdict.
  const title = rise(t, 0.1);
  if (title.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = title.alpha;
    ctx.translate(0, title.dy);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 52px ${FONT}`;
    const titleBottom = p.noteBaseline - 48;
    p.titleLines.forEach((line, i) => ctx.fillText(line, MARGIN, titleBottom - (p.titleLines.length - 1 - i) * 58));
    ctx.globalAlpha = title.alpha * 0.85;
    ctx.font = `700 29px ${FONT}`;
    ctx.fillText(p.countLine, MARGIN, p.noteBaseline);
    ctx.restore();
  }

  // La note du groupe : le compteur, puis le trait vert fluo qui se trace.
  const note = rise(t, 0.2);
  if (note.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = note.alpha;
    ctx.translate(0, note.dy);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 170px ${FONT}`;
    drawRoller(ctx, p, t);
    const line = ease(seg(t, 4.14, 4.86)) * (1 - ease(seg(t, 7.74, 8.19)));
    if (line > 0) {
      const w = (p.noteRight - p.noteLeft) * line;
      ctx.fillStyle = LIME;
      roundRect(ctx, p.noteRight - w, p.noteBaseline + 26, w, 8, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  // Les cartes, en cascade ; la meilleure note passe au vert fluo.
  const limeMix = seg(t, 4.68, 4.95) * (1 - seg(t, 7.74, 8.19));
  p.cards.forEach((card, i) => {
    const k = ease(seg(t, 3.6 + i * 0.14, 4.14 + i * 0.14));
    // Elles arrivent en cascade mais repartent ensemble, avant le logo.
    const o = ease(seg(t, 7.74, 8.19));
    const alpha = k * (1 - o);
    if (alpha <= 0) return;
    const y = p.cardY + 69 * (1 - k) - 32 * o;
    ctx.save();
    ctx.globalAlpha = card.lime ? alpha * (1 - limeMix) : alpha;
    ctx.drawImage(card.plain, card.x, y);
    if (card.lime && limeMix > 0) {
      ctx.globalAlpha = alpha * limeMix;
      ctx.drawImage(card.lime, card.x, y);
    }
    ctx.restore();
  });

  // Fin : le logo.
  const lk = ease(seg(t, 8.22, 8.58));
  const lo = seg(t, 8.86, 9);
  const logo = lk * (1 - lo);
  if (logo > 0) {
    const s = 0.94 + 0.06 * lk;
    ctx.save();
    ctx.globalAlpha = logo;
    ctx.translate(STORY_W / 2, STORY_H / 2);
    ctx.scale(s, s);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 80px ${FONT}`;
    drawTracked(ctx, 'THE BITTER', 0, 10, 27, 'center');
    ctx.globalAlpha = logo * 0.85;
    ctx.font = `700 32px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('thebitter.watch', 0, 80);
    ctx.textAlign = 'left';
    ctx.restore();
  }
}

/** L'image fixe : l'instant où tout est en place. */
export function renderGroupStory(canvas: HTMLCanvasElement, d: GroupStoryData) {
  drawGroupStoryFrame(canvas, d, STILL_AT);
}
