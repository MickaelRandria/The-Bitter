/**
 * Prépare les extraits d'une story animée (utils/animatedStories.ts).
 *
 *   node scripts/clips-story.cjs <bande-annonce.mp4> <dossier de sortie>
 *
 * Chaque extrait : 960 × 466, 200 images à 25 i/s (8 s), H.264 SANS image B
 * (utils/clipReader.ts lit les images dans l'ordre du fichier), sans son.
 * Un plan = [première image, nombre d'images, cadrage largeur:hauteur:x:y].
 * Les numéros valent pour la bande-annonce VF de Harry Potter (HBO Max, 157 s, 25 i/s).
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const [source, out] = process.argv.slice(2);
if (!source || !out) throw new Error('Usage : node scripts/clips-story.cjs <bande-annonce.mp4> <sortie>');

const LIGHT = 'eq=gamma=1.095:gamma_weight=0.82,';
const CLIPS = {
  e1: [
    [210, 48, '1376:668:0:116'],
    [258, 50, '1392:676:528:158'],
    [76, 40, '1264:614:656:164'],
    [415, 51, '1548:752:326:118'],
    [199, 11, '1376:668:0:116'],
  ],
  e2: [
    [950, 36, '1352:656:568:110', LIGHT],
    [1736, 38, '1664:808:222:108'],
    [805, 40, '1516:736:370:118', LIGHT],
    [1010, 19, '1496:726:394:124', LIGHT],
    [1067, 19, '1516:736:404:116', LIGHT],
    [1485, 48, '1344:652:116:126', LIGHT],
  ],
};

for (const [name, shots] of Object.entries(CLIPS)) {
  if (shots.reduce((n, s) => n + s[1], 0) !== 200) throw new Error(`${name} : il faut 200 images`);
  const args = ['-v', 'error', '-y'];
  const graph = shots.map(([start, count, crop, tone = ''], k) => {
    const seek = Math.max(0, start - 50);
    args.push('-ss', String(seek / 25), '-i', source);
    return `[${k}:v]trim=start_frame=${start - seek}:end_frame=${start - seek + count},setpts=PTS-STARTPTS,crop=${crop},${tone}scale=960:466:flags=lanczos,setsar=1,format=yuv420p[s${k}]`;
  });
  graph.push(`${shots.map((_, k) => `[s${k}]`).join('')}concat=n=${shots.length}:v=1:a=0,settb=1/25,setpts=N[o]`);
  args.push('-filter_complex', graph.join(';'), '-map', '[o]', '-an', '-frames:v', '200', '-r', '25');
  args.push('-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-bf', '0', '-g', '50', '-crf', '21');
  args.push('-color_primaries', 'bt709', '-colorspace', 'bt709', '-color_trc', 'bt709', '-map_metadata', '-1');
  args.push('-movflags', '+faststart', path.join(out, `${name}.mp4`));
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
}
