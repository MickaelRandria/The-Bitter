import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import ts from 'typescript';

function load(relative) {
  const url = new URL(relative, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, () => ({}));
  return exports;
}

const { listZipEntries, readZipText, ZipFormatError } = load('../utils/zipReader.ts');
const { planLetterboxdZip, parseExportFileName, runWithConcurrency } = load('../utils/letterboxdImport.ts');

/** Fabrique une vraie archive ZIP (méthode 8 par défaut, 0 si `stored`). */
function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { path, text, stored } of files) {
    const name = Buffer.from(path, 'utf8');
    const raw = Buffer.from(text ?? '', 'utf8');
    const data = stored || path.endsWith('/') ? raw : deflateRawSync(raw);
    const method = stored || path.endsWith('/') ? 0 : 8;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  const buf = Buffer.concat([...locals, cd, eocd]);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

const RATINGS = '\uFEFFDate,Name,Year,Letterboxd URI,Rating\n2024-01-02,Amélie,2001,https://boxd.it/x,4.5\n';

test('lit un CSV compressé et un CSV stocké, accents compris, BOM retiré', async () => {
  const zip = makeZip([
    { path: 'ratings.csv', text: RATINGS },
    { path: 'watchlist.csv', text: 'Date,Name,Year\n2024-01-01,Heat,1995\n', stored: true },
  ]);
  const entries = listZipEntries(zip);
  assert.deepEqual(entries.map((e) => e.path), ['ratings.csv', 'watchlist.csv']);
  assert.equal(await readZipText(zip, entries[0]), RATINGS.slice(1));
  assert.match(await readZipText(zip, entries[1]), /Heat,1995/);
});

test('un fichier qui n’est pas un ZIP est refusé clairement', () => {
  const notZip = new TextEncoder().encode('Date,Name,Year\n'.repeat(5)).buffer;
  assert.throws(() => listZipEntries(notZip), (e) => e instanceof ZipFormatError);
});

test('plan : les CSV de la racine, jamais deleted/ ni orphaned/', () => {
  const plan = planLetterboxdZip([
    'profile.csv', 'ratings.csv', 'reviews.csv', 'diary.csv', 'watched.csv', 'watchlist.csv', 'comments.csv',
    'deleted/ratings.csv', 'orphaned/reviews.csv', 'deleted/lists/old.csv',
    'lists/top-2024.csv', 'lists/horreur.csv', 'likes/films.csv', 'likes/reviews.csv',
    '__MACOSX/._ratings.csv',
  ]);
  assert.deepEqual(plan.files, ['ratings.csv', 'reviews.csv', 'diary.csv', 'watched.csv', 'watchlist.csv']);
  assert.equal(plan.listCount, 2);
  assert.equal(plan.likesPath, 'likes/films.csv');
});

test('plan : un dossier d’emballage est toléré', () => {
  const plan = planLetterboxdZip(['letterboxd-camille/ratings.csv', 'letterboxd-camille/lists/a.csv']);
  assert.deepEqual(plan.files, ['letterboxd-camille/ratings.csv']);
  assert.equal(plan.listCount, 1);
});

test('plan : ZIP sans aucun fichier Letterboxd', () => {
  assert.deepEqual(planLetterboxdZip(['photos/a.jpg', 'notes.txt']).files, []);
});

test('nom du ZIP → pseudo et date', () => {
  assert.deepEqual(parseExportFileName('letterboxd-camille-2026-12-19-15-20-utc.zip'), { username: 'camille', date: '2026-12-19' });
  assert.deepEqual(parseExportFileName('letterboxd-jean-luc-2026-12-01-08-00-utc (1).zip'), { username: 'jean-luc', date: '2026-12-01' });
  assert.equal(parseExportFileName('export.zip'), null);
});

test('concurrence : au plus N à la fois, résultats dans l’ordre', async () => {
  let running = 0;
  let peak = 0;
  const out = await runWithConcurrency([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async (n) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 10 - n));
    running--;
    return n * 10;
  });
  assert.equal(peak, 4);
  assert.deepEqual(out.map((r) => r.value), [10, 20, 30, 40, 50, 60, 70, 80, 90]);
});

test('concurrence : un 429 est retenté avec une attente croissante, sans perdre le film', async () => {
  const waits = [];
  let calls = 0;
  const out = await runWithConcurrency(['a'], 4, async () => {
    calls++;
    if (calls < 3) throw Object.assign(new Error('TMDB 429'), { status: 429 });
    return 'ok';
  }, { wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(out, [{ ok: true, value: 'ok' }]);
  assert.deepEqual(waits, [1000, 2000]);
});

test('concurrence : une autre erreur n’est pas retentée et ne bloque pas les autres', async () => {
  const done = [];
  const out = await runWithConcurrency([1, 2], 2, async (n) => {
    if (n === 1) throw new Error('réseau');
    return n;
  }, { onDone: (count) => done.push(count), wait: async () => assert.fail('pas d’attente') });
  assert.equal(out[0].ok, false);
  assert.deepEqual(out[1], { ok: true, value: 2 });
  assert.deepEqual(done, [1, 2]);
});
