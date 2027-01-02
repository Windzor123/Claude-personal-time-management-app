import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sestaviSw } from '../../orodja/pripravi.js';
import { odpriAplikacijo, pripraviOkolje } from './okolje.js';

let okolje;
const odpri = (cas) => odpriAplikacijo(okolje.kontekst, okolje.naslov, cas);
const vPredpomnilniku = (a) => a.stran.evaluate(async () => { await navigator.serviceWorker.ready; return caches.keys(); });
const podlaga = (a) => a.stran.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Objavi različico z drugo barvo podlage. */
const slog = fs.readFileSync(new URL('../../slog.css', import.meta.url), 'utf8').replace('--podlaga: #20262a;', '--podlaga: #102030;');
const novSw = sestaviSw((ime) => (ime === 'slog.css' ? slog : fs.readFileSync(new URL(`../../${ime}`, import.meta.url))));

describe('delovanje brez interneta', { timeout: 120_000 }, () => {
  beforeEach(async () => { okolje = await pripraviOkolje(); });
  afterEach(async () => { await okolje.pospravi(); });

  test('po ugasnjenem telefonu in brez interneta čas teče pravilno naprej', async () => {
    okolje.streznik.glava['Cache-Control'] = 'no-store'; // sicer bi stran deset minut vračal že običajni predpomnilnik brskalnika
    let a = await odpri('2026-12-31 9:00');
    await a.tapni('Sestanek', 'Izredno');
    await a.ob('9:20');
    assert.equal(await a.cas(), '20 min, od 9:00');
    await vPredpomnilniku(a);

    await okolje.zapriBrskalnik();
    await okolje.streznik.ustavi();
    await assert.rejects(fetch(okolje.naslov), 'strežnik mora biti res ugasnjen');
    await okolje.odpriBrskalnik();

    a = await odpri('2026-12-31 11:47');
    assert.equal(await a.naslovZaslona(), 'Sestanek');
    assert.equal(await a.cas(), '2 h 47 min, od 9:00');
    assert.equal(await a.gumb('Izredno').getAttribute('aria-pressed'), 'true');
    await a.tapni('Planiranje');
    await a.ob('12:00');
    await a.tapni('Konec dela');
    assert.deepEqual(await a.zapisi(), ['9:00 Sestanek izredno', '11:47 Planiranje', '→ 12:00']);
    assert.deepEqual(a.napake, []);
  });

  test('pisava deluje brez interneta', async () => {
    okolje.streznik.glava['Cache-Control'] = 'no-store';
    await vPredpomnilniku(await odpri('2026-12-31 9:00'));
    await okolje.streznik.ustavi();
    const a = await odpri('2026-12-31 9:01');
    assert.deepEqual(await a.stran.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].map((f) => `${f.weight} ${f.status}`);
    }), ['400 loaded', '700 loaded']);
  });

  test('nova različica počaka na dotik »Posodobi« in ohrani zapise', async () => {
    const a = await odpri('2026-12-31 9:00');
    await a.tapni('Sestanek');
    const [stara] = await vPredpomnilniku(a);
    const staraPodlaga = await podlaga(a);

    okolje.streznik.zamenjave.set('slog.css', slog).set('sw.js', novSw);
    await a.ob('15:10'); // vrnitev v aplikacijo po šestih urah
    const obvestilo = a.gumb('Nova različica aplikacije je pripravljena. Posodobi.');
    await obvestilo.waitFor();
    assert.equal(await podlaga(a), staraPodlaga, 'brez dotika ostane stara različica');

    await Promise.all([a.stran.waitForEvent('load'), obvestilo.tap()]);
    await a.stran.locator('#tekoci h1').waitFor();
    assert.equal(await podlaga(a), 'rgb(16, 32, 48)');
    assert.equal(await a.naslovZaslona(), 'Sestanek');
    const imena = await vPredpomnilniku(a);
    assert.ok(imena.length === 1 && imena[0] !== stara, `${imena}`);
  });

  test('nova različica ima prednost pred opozorilom o kopiji, da je obvestilo vedno v celoti vidno', async () => {
    const a = await odpri('2026-12-31 9:00');
    await a.tapni('Sestanek');
    await vPredpomnilniku(a);
    await a.ob('2027-01-08 9:10');
    const obvestila = a.stran.locator('#obvestila');
    await obvestila.getByText('Varnostne kopije še ni. Naredi jo.').waitFor();
    okolje.streznik.zamenjave.set('slog.css', slog).set('sw.js', novSw);
    await a.ob('2027-01-08 15:20');
    await a.gumb('Nova različica aplikacije je pripravljena. Posodobi.').waitFor();
    assert.equal(await obvestila.locator('button').count(), 1);
    assert.match(await a.gumb('Kopija').getAttribute('class'), /pika/);
  });

  test('napol objavljene različice ne sprejme, celo pozneje sprejme', async () => {
    const a = await odpri('2026-12-31 9:00');
    const [stara] = await vPredpomnilniku(a);
    const posodobi = () => a.stran.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      await r.update().catch(() => {});
      const nova = r.installing ?? r.waiting;
      if (!nova) return 'nič novega';
      while (nova.state === 'installing') await new Promise((ok) => { nova.addEventListener('statechange', ok, { once: true }); });
      return nova.state;
    });
    okolje.streznik.zamenjave.set('sw.js', novSw); // slog.css je v predpomnilniku gostovanja še star
    assert.equal(await posodobi(), 'redundant');
    assert.deepEqual(await vPredpomnilniku(a), [stara]);
    okolje.streznik.zamenjave.set('slog.css', slog);
    assert.equal(await posodobi(), 'installed');
  });

  test('predpomnilnikov drugih strani na istem naslovu ne briše', async () => {
    const s = await okolje.kontekst.newPage();
    await s.goto(`${okolje.naslov}prazna`);
    await s.evaluate(() => Promise.all([caches.open('druga-stran'), caches.open('delovni-cas-0000')]));
    const imena = await vPredpomnilniku(await odpri('2026-12-31 9:00'));
    assert.ok(imena.includes('druga-stran') && !imena.includes('delovni-cas-0000'), `${imena}`);
  });
});
