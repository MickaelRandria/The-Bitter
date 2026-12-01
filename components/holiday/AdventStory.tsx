import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { AdventEntry } from '../../utils/adventProgress';
import { useLanguage } from '../../contexts/LanguageContext';
import { useDialog } from '../../utils/useDialog';
import { prefersReducedMotion } from '../../utils/holiday';
import { shareFile, shareImage } from '../../utils/shareImage';
import { encodeStoryVideo } from '../../utils/storyVideo';
import { casePoster, caseTitle, dateLabel } from './adventPresentation';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && ctx.measureText(line + ' ' + word).width > width) { lines.push(line); line = word; }
    else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(line);
  return lines;
}

export default function AdventStory({ entries, year, onClose }: { entries: AdventEntry[]; year: number; onClose: () => void }) {
  const { t, language } = useLanguage();
  const dialog = useDialog(onClose, t('advent.myStory'));
  const canvas = useRef<HTMLCanvasElement>(null);
  const pictures = useRef(new Map<string, HTMLImageElement>());
  const [imagesReady, setImagesReady] = useState(false);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(entries.length > 1 && !prefersReducedMotion());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const slides = useMemo(() => entries.map(({ content }) => ({
    day: content.day, title: caseTitle(content, t, language), label: t('advent.label.' + content.kind, { year }),
    poster: casePoster(content), date: dateLabel(content.day, language),
  })), [entries, language, year, t]);
  useEffect(() => {
    let alive = true;
    const loads = [...new Set<string>(slides.flatMap(s => s.poster ? [s.poster] : []))].map(src => new Promise<void>(resolve => {
      if (pictures.current.has(src)) { resolve(); return; }
      const img = new Image();
      const timer = window.setTimeout(resolve, 3500);
      img.crossOrigin = 'anonymous';
      img.onload = () => { window.clearTimeout(timer); if (alive) pictures.current.set(src, img); resolve(); };
      img.onerror = () => { window.clearTimeout(timer); resolve(); }; img.src = src;
    }));
    Promise.all(loads).then(() => { if (alive) setImagesReady(true); });
    return () => { alive = false; };
  }, [slides]);
  useEffect(() => {
    if (!playing || !imagesReady) return;
    if (frame >= slides.length - 1) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setFrame(i => i + 1), 20000 / slides.length);
    return () => clearTimeout(timer);
  }, [frame, playing, imagesReady, slides.length]);
  function draw(target: HTMLCanvasElement, index: number) {
    const ctx = target.getContext('2d')!;
    const s = slides[index];
    const w = target.width, h = target.height;
    ctx.fillStyle = '#283929'; ctx.fillRect(0, 0, w, h);
    const img = pictures.current.get(s.poster);
    if (img) {
      const scale = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * scale) / 2, (h - img.height * scale) / 2, img.width * scale, img.height * scale);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,.4)'); shade.addColorStop(.42, 'rgba(0,0,0,.16)'); shade.addColorStop(1, '#080d09');
    ctx.fillStyle = shade; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#fff'; ctx.font = '900 30px Inter, sans-serif'; ctx.fillText('The Bitter', 48, 77);
    ctx.font = '700 24px Inter, sans-serif'; ctx.fillText(t('advent.myStory') + ' · ' + year, 48, 118);
    ctx.font = '900 86px Inter, sans-serif';
    const lines = wrap(ctx, s.title, w - 96).slice(0,4);
    const top = h - 160 - lines.length * 87;
    ctx.font = '800 24px Inter, sans-serif'; ctx.fillStyle = '#d7e3d4';
    ctx.fillText(s.label.toLocaleUpperCase(language), 48, top - 32, w - 96);
    ctx.font = '900 86px Inter, sans-serif'; ctx.fillStyle = '#fff';
    lines.forEach((line,i) => ctx.fillText(line, 48, top + 65 + i * 87, w - 96));
    ctx.font = '700 28px Inter, sans-serif'; ctx.fillText(s.date, 48, h - 68);
    ctx.fillStyle = '#98ae91'; ctx.fillRect(48, h - 38, (w - 96) * (index + 1) / slides.length, 4);
  }
  useEffect(() => { if (canvas.current && slides.length) draw(canvas.current, frame); }, [frame, slides, imagesReady]);
  const share = async () => {
    if (busy) return;
    setBusy(true); setPlaying(false); setStatus('');
    try {
      const target = document.createElement('canvas'); target.width = 720; target.height = 1280;
      const title = t('advent.myStory') + ' ' + year;
      const meta = { title, text: title + ' · The Bitter' };
      const filename = 'the-bitter-avent-' + year;
      const video = slides.length > 1 ? await encodeStoryVideo(target, seconds => draw(target, Math.min(slides.length - 1, Math.floor(seconds * slides.length / 20))),
        { seconds: 20, fps: 24, bitrate: 3000000 }).catch(() => null) : null;
      if (video) await shareFile(video, filename + '.mp4', meta);
      else {
        if (slides.length === 1) draw(target, 0);
        else {
          const ctx = target.getContext('2d')!;
          ctx.fillStyle = '#253728'; ctx.fillRect(0, 0, 720, 1280);
          ctx.fillStyle = '#fff'; ctx.font = '900 50px Inter, sans-serif'; ctx.fillText(title, 38, 90);
          slides.forEach((s,i) => {
            const x = 38 + i % 2 * 330, y = 176 + Math.floor(i / 2) * 87;
            ctx.fillStyle = '#c9d8c5'; ctx.font = '800 18px Inter, sans-serif'; ctx.fillText(s.date, x, y);
            ctx.fillStyle = '#fff'; ctx.font = '800 24px Inter, sans-serif';
            wrap(ctx, s.title, 302).slice(0,2).forEach((line,j) => ctx.fillText(line, x, y + 29 + j * 24, 305));
          });
          ctx.fillStyle = '#fff'; ctx.font = '900 28px Inter, sans-serif'; ctx.fillText('The Bitter', 38, 1230);
        }
        await shareImage(target.toDataURL('image/png'), filename + '.png', meta);
      }
    } catch { setStatus(t('advent.retry')); }
    finally { setBusy(false); }
  };
  return <div {...dialog.props} className="av-story"><header><b>{t('advent.myStory')}</b><button className="av-icon" aria-label={t('advent.close')} onClick={onClose}><X /></button></header>
    <canvas ref={canvas} width="720" height="1280" role="img" aria-label={slides[frame]?.date + ' · ' + slides[frame]?.title} />
    {slides.length > 1 && <div className="av-story-controls"><button className="av-chip" onClick={() => { if (frame === slides.length - 1) setFrame(0); setPlaying(p => !p); }}>{t(playing ? 'advent.pause' : 'advent.play')}</button>
      <input type="range" min="0" max={slides.length - 1} value={frame} aria-label={t('advent.doors')} onChange={e => { setPlaying(false); setFrame(Number(e.target.value)); }} /></div>}
    <button className="av-primary" disabled={busy || !imagesReady} onClick={() => void share()}>{t(busy ? 'advent.preparing' : 'advent.shareStory')}</button>
    {status && <p role="status">{status}</p>}</div>;
}
