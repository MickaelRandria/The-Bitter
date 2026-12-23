import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

/**
 * Des apps ont été installées depuis the-bitter-r1ta.vercel.app. Un navigateur refuse
 * un service worker servi par redirection : rediriger cette adresse les fige sur leur
 * version, sans erreur visible (panne du 19 au 23 décembre 2026). Pour Google, la
 * balise canonical d'index.html suffit.
 */
test("l'ancienne adresse n'est pas redirigée : ses apps installées doivent se mettre à jour", () => {
  const hostRedirects = (config.redirects ?? []).filter((r) => r.has?.some((h) => h.type === 'host'));
  assert.deepEqual(hostRedirects, []);
});

test('la page d’accueil désigne thebitter.watch comme adresse de référence', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="canonical" href="https:\/\/thebitter\.watch\/" \/>/);
});
