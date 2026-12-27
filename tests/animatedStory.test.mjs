import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Story animée : les extraits livrés sont lisibles par l'app, et la page tient en place. */
const load = (file) => {
  const js = ts.transpileModule(readFileSync(new URL(`../utils/${file}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const m = {};
  new Function('exports', 'require', js)(m, () => assert.fail('module sans import attendu'));
  return m;
};
const story = load('seriesStory.ts');
const reader = load('clipReader.ts');
const list = load('animatedStories.ts');

test('chaque extrait annoncé existe, fait 8 s et contient de vraies images', () => {
  for (const season of list.ANIMATED_SEASONS)
    for (const url of Object.values(season.clips)) {
      const file = readFileSync(new URL(`../public${url}`, import.meta.url));
      const frames = reader.readClipIndex(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
      assert.equal(frames.length, list.ANIMATED_SECONDS * list.ANIMATED_FPS);
      for (const f of frames) assert.equal(file.toString('latin1', f.offset + 8, f.offset + 12), 'WEBP');
      assert.ok(file.length < 4_500_000, 'léger sur le réseau mobile');
    }
});

test('un extrait coupé en route est refusé', () => {
  const cut = new Uint8Array([1, 0, 0, 0, 50, 0, 0, 0, 1, 2, 3]).buffer;
  assert.throws(() => reader.readClipIndex(cut), /incomplet/);
});

test('seule la saison 1 de Harry Potter est animée', () => {
  assert.ok(list.animatedSeason(224377, 1));
  assert.equal(list.animatedSeason(224377, 2), null);
  assert.equal(list.animatedSeason(2316, 1), null);
  assert.equal(list.animatedSeason(undefined, 1), null);
});

test('de 1 à 8 épisodes, les images se suivent sans déborder', () => {
  for (const dates of [true, false])
    for (let n = 1; n <= 8; n++) {
      const seen = Array.from({ length: n }, (_, i) => ({ fresh: i === n - 1 }));
      const { windows, edge, compact } = story.layoutPaper(seen, { dates });
      assert.equal(compact, n >= 5);
      assert.equal(windows[0].top, 494);
      windows.forEach((w, i) => {
        if (i) assert.ok(w.top >= windows[i - 1].top + windows[i - 1].height + 10);
        if (w.notch != null) assert.ok(w.notch > w.top && w.notch < w.top + w.height);
        else assert.equal(w.right, edge);
      });
      const last = windows.at(-1);
      assert.ok(last.notch != null, 'le dernier noté a son encoche');
      assert.ok(Math.abs(last.top + last.height - (dates ? 1445 : 1554)) <= 1);
    }
});
