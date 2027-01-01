// Preveri datoteke, ki gredo na splet: popolnost predpomnilnika, manifest in to, da stran nikamor ne kliče.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const koren = path.resolve(import.meta.dirname, '..');
const beri = (ime) => fs.readFileSync(path.join(koren, ime));
const besedilo = (ime) => beri(ime).toString('utf8');
const izSw = () => JSON.parse(besedilo('sw.js').match(/const DATOTEKE = (\{[^}]*\});/)[1]);
const modul = (ime) => [...besedilo(ime).matchAll(/from '(\.[^']+)'/g)].map((m) => path.posix.join(path.posix.dirname(ime), m[1]));

test('predpomnilnik vsebuje vse, kar stran potrebuje', () => {
  const html = besedilo('index.html');
  const potrebne = new Set(['./', ...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])]);
  for (const ime of potrebne) if (ime.endsWith('.js')) for (const m of modul(ime)) potrebne.add(m);
  for (const [, ime] of besedilo('slog.css').matchAll(/url\("([^"]+)"\)/g)) potrebne.add(ime);
  for (const { src } of JSON.parse(besedilo('manifest.webmanifest')).icons) potrebne.add(src);
  assert.deepEqual([...potrebne].filter((ime) => !(ime in izSw())), []);
});

test('zgoščenke v sw.js ustrezajo datotekam (sicer zaženi: npm run pripravi)', () => {
  for (const [ime, zgoscenka] of Object.entries(izSw())) {
    assert.equal(createHash('sha256').update(beri(ime === './' ? 'index.html' : ime)).digest('hex'), zgoscenka, ime);
  }
});

test('ime predpomnilnika se spremeni z vsako datoteko', () => {
  const sw = besedilo('sw.js');
  const [, seznam] = sw.match(/const DATOTEKE = (\{[^}]*\});/);
  const [, razlicica] = sw.match(/const RAZLICICA = '([0-9a-f]{8})';/);
  assert.equal(createHash('sha256').update(JSON.stringify(JSON.parse(seznam))).digest('hex').slice(0, 8), razlicica);
});

test('manifest omogoča namestitev kot aplikacijo', () => {
  const m = JSON.parse(besedilo('manifest.webmanifest'));
  assert.equal(m.id, '/delovni-cas', 'id se nikoli ne sme spremeniti, sicer telefon vidi drugo aplikacijo');
  assert.deepEqual([m.start_url, m.scope, m.display, m.lang], ['./', './', 'standalone', 'sl']);
  for (const { src, sizes, type } of m.icons) {
    const png = beri(src);
    assert.equal(type, 'image/png');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  assert.ok(m.icons.some((i) => i.purpose === 'maskable') && m.icons.some((i) => i.sizes === '192x192'));
});

test('stran ne kliče nobenega tujega naslova in ne vsebuje kode v HTML', () => {
  const html = besedilo('index.html');
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self'/);
  assert.doesNotMatch(html, /connect-src|unsafe|<script(?![^>]*src=)|\sstyle="|\son[a-z]+="/);
  for (const ime of Object.keys(izSw()).filter((i) => /\.(js|css|webmanifest)$/.test(i)).concat('index.html', 'sw.js')) {
    assert.doesNotMatch(besedilo(ime), /https?:\/\/|innerHTML|insertAdjacentHTML|eval\(|new Function/, ime);
  }
});
