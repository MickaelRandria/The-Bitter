import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../../utils/holiday';

/**
 * La neige de l'accueil : lente, rare, derrière le contenu.
 *
 * Validée sur maquette (1er décembre 2026) :
 * - une vingtaine de flocons, qui traversent l'écran en ~18 s ;
 * - en sombre, partout derrière le contenu ;
 * - en clair, seulement dans le ciel d'hiver du haut de l'écran : plus bas, le blanc
 *   disparaîtrait sur le crème, donc elle s'y efface.
 *
 * Ce que ça coûte : quelques dizaines de petites images par image, à 30 images par
 * seconde, sur un calque en résolution réduite. La boucle s'arrête complètement
 * quand la neige est éteinte, quand l'app passe en arrière-plan, et elle n'existe pas
 * si le téléphone demande de réduire les animations.
 *
 * Le calque est en `z-index: -1` : il se dessine au-dessus du fond de `.app-root`
 * (qui est isolé) et sous tout le contenu.
 */
const RES = 1.25;
const FRAME = 1000 / 30;
const SPEED = 18;
const COUNT = 22;

interface Flake {
  x: number;
  y: number;
  z: number;
  r: number;
  a: number;
  sw: number;
  sf: number;
}

const HolidaySnow: React.FC<{ on: boolean }> = ({ on }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(on ? 1 : 0);
  const wake = useRef<() => void>(() => {});
  const reduce = prefersReducedMotion();

  useEffect(() => {
    target.current = on ? 1 : 0;
    if (on) wake.current();
  }, [on]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || reduce) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    // Un flocon = une petite image préparée une seule fois (rond aux bords doux).
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const sg = sprite.getContext('2d');
    if (sg) {
      const gr = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.45, 'rgba(255,255,255,.88)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      sg.fillStyle = gr;
      sg.fillRect(0, 0, 32, 32);
    }

    let W = 0;
    let H = 0;
    let flakes: Flake[] = [];
    let seed = 13;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const make = (top: boolean): Flake => {
      const z = rnd();
      return {
        x: rnd() * W,
        y: top ? -10 : rnd() * H,
        z,
        r: (1.6 + z * 3.2) * RES,
        a: 0.35 + z * 0.55,
        sw: rnd() * Math.PI * 2,
        sf: 0.4 + rnd() * 0.6,
      };
    };
    const size = () => {
      W = cv.width = Math.round(cv.clientWidth * RES);
      H = cv.height = Math.round(cv.clientHeight * RES);
      flakes = Array.from({ length: COUNT }, () => make(false));
    };

    let level = 0;
    let last = 0;
    let acc = 0;
    let raf = 0;
    let looping = false;

    const tick = (t: number) => {
      if (document.hidden) {
        looping = false;
        return;
      }
      if (!last) last = t;
      acc += t - last;
      last = t;
      if (acc >= FRAME) {
        const step = Math.min(acc, 100);
        acc = 0;
        level += (target.current - level) * Math.min(1, step / 450);
        ctx.clearRect(0, 0, W, H);
        if (target.current === 0 && level < 0.01) {
          // Neige éteinte : plus rien à dessiner, la boucle s'arrête.
          level = 0;
          looping = false;
          return;
        }
        const dark = document.documentElement.classList.contains('dark');
        const fall = H / (SPEED * 1000);
        for (const f of flakes) {
          f.y += fall * step * (0.55 + f.z * 0.45);
          f.sw += step * 0.0006 * f.sf;
          if (f.y - f.r > H) Object.assign(f, make(true));
          let a = f.a * level;
          if (!dark) a *= Math.max(0, Math.min(1, 1 - (f.y / RES - 170) / 140));
          if (a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.drawImage(sprite, f.x + Math.sin(f.sw) * 10 * RES * (0.5 + f.z) - f.r, f.y - f.r, f.r * 2, f.r * 2);
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (looping || document.hidden) return;
      looping = true;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    wake.current = start;

    const onVisible = () => {
      if (!document.hidden && target.current > 0) start();
    };
    document.addEventListener('visibilitychange', onVisible);
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    size();
    if (target.current > 0) start();

    return () => {
      cancelAnimationFrame(raf);
      looping = false;
      wake.current = () => {};
      document.removeEventListener('visibilitychange', onVisible);
      ro.disconnect();
    };
  }, [reduce]);

  if (reduce) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 w-full h-full"
      style={{ zIndex: -1 }}
    />
  );
};

export default HolidaySnow;
