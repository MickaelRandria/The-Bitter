// Enregistre une animation (motion-*.html) en MP4 1080 x 1920, image par image.
// Usage : node video/source/capture.cjs <motion.html> <sortie.mp4> [--from=0 --to=fin --fps=60]
// Il faut Playwright (variable PLAYWRIGHT si le module n'est pas dans le projet), Chrome
// et ffmpeg (variable FFMPEG, sinon « ffmpeg » dans le PATH).
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const [html, out, ...rest] = process.argv.slice(2);
if (!html || !out) {
  console.error('Usage : node capture.cjs <motion.html> <sortie.mp4>');
  process.exit(1);
}
const opt = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.resolve(html)).href);
  await page.evaluate(async () => {
    // Inter vient de Google Fonts : sans elle, le texte sort dans une autre police. On l'attend, sinon on s'arrête.
    await Promise.all(['400', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px Inter`)));
    await document.fonts.ready;
    if (!document.fonts.check('900 40px Inter')) throw new Error('Police Inter non chargée : vérifier la connexion et relancer.');
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))));
  });
  const { duration, fps } = await page.evaluate(() => ({ duration: window.DURATION, fps: window.FPS }));
  const FPS = +(opt.fps || fps);
  const from = +(opt.from || 0);
  const to = +(opt.to || duration);
  const frames = Math.round((to - from) * FPS);

  const ff = spawn(process.env.FFMPEG || 'ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
    '-movflags', '+faststart', path.resolve(out),
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.render(t), from + i / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % FPS === 0) process.stdout.write(`\r${Math.round((i / frames) * 100)} %`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await browser.close();
  console.log(`\r${frames} images, ${((Date.now() - t0) / 1000).toFixed(0)} s → ${out}`);
})();
