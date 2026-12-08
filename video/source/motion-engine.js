// Moteur commun des animations TikTok : render(t) dessine l'instant t (secondes).
// Une page d'animation déclare ses plans (<section class="shot" data-t="début fin">),
// ses éléments animés par attributs, puis appelle Motion({ duration, green, custom }).
//
//   data-a="type début durée"     entrée : up, fade, pop, left, right, drop, rise, story, soft, focus, zoom
//   data-out="type début durée"   sortie : flyup, fade, shrink, grow
//   data-count="de à début durée décimales"   compteur
//   data-w="début durée"          largeur de 0 à 100 %
//   data-slide="valeur début durée"   position gauche de 0 à valeur × 10 %
//
// green(t) renvoie [ouverture 0..1, 'circle' | 'wipe'] pour le calque #green.
(function () {
  const E = {
    out: (x) => 1 - Math.pow(1 - x, 3),
    back: (x) => { const c = 1.6, c3 = c + 1; return 1 + c3 * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    in: (x) => x * x * x,
    io: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  };
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const k = (t, s, d, e = 'out') => E[e](clamp((t - s) / d));
  const fr = (n, d = 1) => n.toFixed(d).replace('.', ',');
  const IN = {
    up: (p) => [`translateY(${(1 - p) * 80}px)`, p],
    fade: (p) => ['', p],
    pop: (p, q) => [`scale(${0.55 + 0.45 * E.back(q)})`, Math.min(1, q * 2.5)],
    left: (p) => [`translateX(${(1 - p) * -160}px)`, p],
    right: (p) => [`translateX(${(1 - p) * 260}px)`, p],
    drop: (p, q) => [`translateY(${(1 - E.back(q)) * -140}px)`, Math.min(1, q * 3)],
    rise: (p) => [`translateY(${(1 - p) * 700}px) rotate(${(1 - p) * -6}deg)`, Math.min(1, p * 2)],
    soft: (p) => [`translateY(${(1 - p) * 36}px) scale(${0.94 + 0.06 * p})`, p],  // arrivée lente et calme
    focus: (p) => [`translateY(${(1 - p) * 50}px)`, p, `blur(${(1 - p) * 14}px)`],  // le texte se met au point en montant
    zoom: (p) => [`translateY(${(1 - p) * 60}px) scale(${0.82 + 0.18 * p})`, Math.min(1, p * 1.6)],  // un objet qui s'approche
    story: (p) => [`translateY(${(1 - p) * 500}px) rotate(${-4 * p}deg) scale(${0.8 + 0.2 * p})`, Math.min(1, p * 2)],
  };
  const OUT = {
    flyup: (p) => [`translateY(${-1500 * p}px) rotate(-4deg)`, 1],
    fade: (p) => ['', 1 - p],
    grow: (p) => [`scale(${1 + 1.4 * p})`, 1 - p],  // la carte s'agrandit en disparaissant
    shrink: (p) => [`scale(${1 - 0.25 * p})`, 1 - p],
  };
  const parse = (sel, attr, num) =>
    [...document.querySelectorAll(sel)].map((el) => {
      const v = el.getAttribute(attr).split(' ');
      return { el, v: num ? v.map(Number) : v };
    });

  window.Motion = function ({ duration, fps = 60, green, custom }) {
    const shots = parse('.shot', 'data-t', true).map(({ el, v }) => ({ el, a: v[0], b: v[1] }));
    const anims = parse('[data-a]', 'data-a').map(({ el, v }) => ({ el, ty: v[0], s: +v[1], d: +v[2] }));
    const outs = parse('[data-out]', 'data-out').map(({ el, v }) => ({ el, ty: v[0], s: +v[1], d: +v[2] }));
    const counts = parse('[data-count]', 'data-count', true);
    const grows = parse('[data-w]', 'data-w', true);
    const slides = parse('[data-slide]', 'data-slide', true);
    const gl = document.getElementById('green');

    function render(t) {
      if (gl && green) {
        const [g, mode] = green(t);
        gl.style.clipPath = mode === 'wipe' ? `inset(0 0 ${(1 - g) * 100}% 0)` : `circle(${g * 120}% at 50% 46%)`;
      }
      for (const s of shots) {
        const vis = t >= s.a && t < s.b + 0.12;
        s.el.style.visibility = vis ? 'visible' : 'hidden';
        if (!vis) continue;
        const leave = k(t, s.b, 0.12, 'in');
        const push = 1 + 0.025 * clamp((t - s.a) / (s.b - s.a));
        s.el.style.opacity = 1 - leave;
        s.el.style.transform = `scale(${push * (1 - 0.05 * leave)})`;
      }
      for (const a of anims) {
        const q = clamp((t - a.s) / a.d);
        const [tr, op, f] = IN[a.ty](E.out(q), q);
        a.el.style.transform = tr;
        a.el.style.opacity = op;
        if (f !== undefined) a.el.style.filter = q >= 1 ? '' : f;
      }
      for (const o of outs) {
        const own = !o.el.hasAttribute('data-a');  // pas d'entrée : la sortie seule décide de l'opacité
        if (t < o.s) { if (own) { o.el.style.opacity = ''; o.el.style.transform = ''; } continue; }
        const [tr, op] = OUT[o.ty](k(t, o.s, o.d, 'in'));
        if (tr) o.el.style.transform = tr;
        o.el.style.opacity = own ? op : Math.min(+o.el.style.opacity || 1, op);
      }
      for (const { el, v } of counts) el.textContent = fr(v[0] + (v[1] - v[0]) * k(t, v[2], v[3]), v[4]);
      for (const { el, v } of grows) el.style.width = k(t, v[0], v[1], 'io') * 100 + '%';
      for (const { el, v } of slides) {
        el.style.left = k(t, v[1], v[2]) * v[0] * 10 + '%';
        el.style.opacity = t < v[1] ? 0 : Math.min(1, (t - v[1]) / 0.12);
      }
      if (custom) custom(t, { k, E, clamp, fr });
    }
    window.render = render;
    window.DURATION = duration;
    window.FPS = fps;
    render(0);
    // Ouverte à la main, la page se joue en boucle ; Playwright, lui, appelle render(t).
    if (!navigator.webdriver) {
      const t0 = performance.now();
      const loop = (n) => { render(((n - t0) / 1000) % duration); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
  };
})();
