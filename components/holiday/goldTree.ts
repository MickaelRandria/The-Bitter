/**
 * Le sapin doré : des rubans d'or effilés qui s'enroulent en cône, des fils fins,
 * une poussière de paillettes et une étoile. Dessin vectoriel calculé une fois
 * (graine fixe : le même sapin partout), rendu en chaîne SVG.
 *
 * L'animation est entièrement en CSS (index.css, classes `hol-*`) :
 * - `.hol-play` sur un parent dessine le sapin (rubans du haut vers le bas, puis l'étoile) ;
 * - `.hol-done` l'affiche directement terminé.
 *
 * `deep` : or plus profond, lisible sur le ciel clair ; `bright` : or lumineux pour le sombre.
 * `uid` rend uniques les identifiants des dégradés et des masques quand plusieurs sapins
 * cohabitent dans la page (en-tête + intro).
 */
export function goldTreeSvg(
  tone: 'deep' | 'bright',
  uid: string,
  /**
   * `draw` : le sapin qui se dessine (intro, en-tête, carte de l'avent).
   * `parts` : le sapin de l'avent en 24 branches, éteintes sauf celles de `lit` ;
   * `flash` fait briller une fois la branche qui vient de s'allumer.
   */
  mode: 'draw' | 'parts' = 'draw',
  lit: ReadonlySet<number> = new Set(),
  flash?: number,
): string {
  const parts = mode === 'parts';
  const dim = tone === 'deep' ? 'rgba(126,93,28,.16)' : 'rgba(226,199,126,.16)';
  const part = (day: number) => ` class="hol-part${lit.has(day) ? ' on' : ''}${flash === day ? ' flash' : ''}"`;
  const id = `ht${uid}`;
  let s = 21;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const apexY = 16;
  const baseY = 106;
  const cx = 50;
  const halfBase = 40;
  const half = (y: number) => ((y - apexY) / (baseY - apexY)) * halfBase;
  const f = (v: number) => v.toFixed(2);
  const deep = tone === 'deep';
  const G = deep ? ['#7E5D1C', '#B8892E', '#E2BC64', '#9A7228'] : ['#A9822F', '#F1D58A', '#FFF3CC', '#C99A45'];
  let ribs = '';
  let masks = '';
  type P = [number, number];

  // Un ruban effilé : la courbe du bas, puis le retour par une courbe plus haute ;
  // les deux se rejoignent aux bouts. Il se dévoile par un masque : un trait blanc
  // qui se dessine le long du ruban.
  const ribbon = (p0: P, c1: P, c2: P, p3: P, th: number, delay: number, i: string | number, day: number) => {
    const up = th * 2.2;
    const d = `M${f(p0[0])} ${f(p0[1])}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p3[0])} ${f(p3[1])}C${f(c2[0])} ${f(c2[1] - up)} ${f(c1[0])} ${f(c1[1] - up)} ${f(p0[0])} ${f(p0[1])}Z`;
    if (parts) {
      ribs += `<path fill="${dim}" d="${d}"/><path${part(day)} fill="url(#g${id})" d="${d}"/>`;
      return;
    }
    const mid = `M${f(p0[0])} ${f(p0[1])}C${f(c1[0])} ${f(c1[1] - up / 2)} ${f(c2[0])} ${f(c2[1] - up / 2)} ${f(p3[0])} ${f(p3[1])}`;
    const len = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) * 1.5 + 12;
    masks += `<mask id="m${id}_${i}" maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="160"><path class="hol-rib" style="--len:${f(len)};--d:${delay}ms" stroke="#fff" stroke-width="${f(up + 4)}" fill="none" d="${mid}"/></mask>`;
    ribs += `<path mask="url(#m${id}_${i})" fill="url(#g${id})" d="${d}"/>`;
  };
  const hair = (p0: P, c1: P, c2: P, p3: P, sw: number, delay: number, day: number) => {
    const len = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) * 1.5 + 12;
    if (parts) {
      const d = `M${f(p0[0])} ${f(p0[1])}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p3[0])} ${f(p3[1])}`;
      ribs += `<path fill="none" stroke="${dim}" stroke-width="${f(sw)}" stroke-linecap="round" d="${d}"/><path${part(day)} fill="none" stroke="url(#g${id})" stroke-width="${f(sw)}" stroke-linecap="round" opacity=".85" d="${d}"/>`;
      return;
    }
    ribs += `<path class="hol-rib" style="--len:${f(len)};--d:${delay}ms" fill="none" stroke="url(#g${id})" stroke-width="${f(sw)}" opacity=".85" d="M${f(p0[0])} ${f(p0[1])}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p3[0])} ${f(p3[1])}"/>`;
  };

  // Les rubans de l'avant d'une spirale, du haut à droite vers le bas à gauche,
  // plus serrés près de la pointe.
  const N = 19;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    const y = apexY + 5 + Math.pow(t, 1.1) * (baseY - apexY - 8);
    const w = half(y) + 1.5;
    const p0: P = [cx + w * (0.72 + rnd() * 0.35), y - w * (0.34 + rnd() * 0.16)];
    const p3: P = [cx - w * (0.68 + rnd() * 0.42), y + w * (0.1 + rnd() * 0.1)];
    const c1: P = [cx + w * (0.15 + rnd() * 0.15), y + w * (0.26 + rnd() * 0.08)];
    const c2: P = [cx - w * (0.4 + rnd() * 0.15), y + w * (0.3 + rnd() * 0.08)];
    ribbon(p0, c1, c2, p3, (deep ? 0.62 : 0.5) + t * 1.05 + rnd() * 0.35, k * 65, k, k + 1);
    if (k > 1 && rnd() > 0.3) {
      const o = 1.6 + rnd() * 1.6;
      hair(
        [p0[0] - 1.5, p0[1] + o],
        [c1[0], c1[1] + o],
        [c2[0], c2[1] + o * 0.8],
        [p3[0] + rnd() * 6, p3[1] + o * 0.6],
        deep ? 0.45 : 0.32,
        k * 65 + 50,
        k + 1,
      );
    }
  }
  // Le grand ruban de la base, qui file vers la droite et s'enroule.
  ribbon([7, 104], [26, 121], [72, 121], [95, 104], deep ? 1.9 : 1.6, 1200, 'b', 20);
  hair([95, 104], [99, 98], [88, 95], [80, 100], deep ? 0.6 : 0.45, 1450, 21);
  hair([12, 108], [34, 118], [70, 117], [88, 109], deep ? 0.45 : 0.32, 1300, 22);

  if (parts) hair([18, 110], [38, 121], [73, 118], [91, 107], deep ? .5 : .35, 0, 24);

  let dust = '';
  for (let i = 0; i < 110; i++) {
    const y = apexY + 4 + rnd() * (baseY - apexY + 8);
    const w = half(Math.min(y, baseY)) + 5;
    const x = cx + (rnd() * 2 - 1) * w;
    dust += `<circle class="hol-dust" style="--o:${(0.3 + rnd() * 0.7).toFixed(2)};--d:${(500 + (y - apexY) * 10).toFixed(0)}ms" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.18 + rnd() * 0.45).toFixed(2)}" fill="${G[2]}"/>`;
  }

  const spark = (x: number, y: number, r: number, k = 0.1) =>
    `M${x} ${y - r}L${x + r * k} ${y - r * k}L${x + r} ${y}L${x + r * k} ${y + r * k}L${x} ${y + r}L${x - r * k} ${y + r * k}L${x - r} ${y}L${x - r * k} ${y - r * k}Z`;
  const spk = (
    [
      [45, 36, 2.6],
      [60, 55, 2],
      [37, 66, 2.8],
      [52, 80, 1.8],
      [67, 88, 2.4],
      [26, 95, 2],
      [86, 99, 2.8],
    ] as const
  )
    .map(([x, y, r], i) => `<path class="hol-spk" style="--d:${800 + i * 110}ms" fill="${G[2]}" d="${spark(x, y, r)}"/>`)
    .join('');
  const star = `<g class="hol-star"><path fill="${G[2]}" d="M50 -1L50.7 8.3L59 9L50.7 9.7L50 21L49.3 9.7L41 9L49.3 8.3Z"/><path fill="${G[1]}" opacity=".9" transform="rotate(45 50 9)" d="${spark(50, 9, 4.6)}"/><circle cx="50" cy="9" r="1.3" fill="#fff"/></g>`;

  return `<svg class="hol-tree" viewBox="0 -2 100 124" aria-hidden="true" focusable="false"><defs><linearGradient id="g${id}" gradientUnits="userSpaceOnUse" x1="10" y1="20" x2="90" y2="110"><stop offset="0" stop-color="${G[0]}"/><stop offset=".45" stop-color="${G[1]}"/><stop offset=".6" stop-color="${G[2]}"/><stop offset="1" stop-color="${G[3]}"/></linearGradient><radialGradient id="h${id}"><stop offset="0" stop-color="${G[2]}" stop-opacity="${deep ? 0.45 : 0.55}"/><stop offset="1" stop-color="${G[2]}" stop-opacity="0"/></radialGradient>${masks}</defs><circle class="hol-glow" cx="50" cy="9" r="9" fill="url(#h${id})"/>${parts ? `<g opacity=".35">${dust}</g>${ribs}<g${part(23)}>${spk}</g><path fill="${dim}" d="M50 -1L50.7 8.3L59 9L50.7 9.7L50 21L49.3 9.7L41 9L49.3 8.3Z"/><g class="hol-part${lit.size === 24 ? ' on' : ''}${lit.size === 24 && flash ? ' flash' : ''}">${star}</g>` : `${ribs}${dust}${spk}${star}`}</svg>`;
}
