// Postavitev na različnih širinah, v obeh temah: nič čez rob, dovolj velike tipke, berljiv kontrast, prava pisava.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { odpriAplikacijo, prizgiTelefon } from './okolje.js';

let telefon;

/** Teče v strani: vrne seznam pomanjkljivosti trenutnega zaslona ali zgornjega okna. */
function preglejZaslon() {
  const sirina = document.documentElement.clientWidth;
  const koren = [...document.querySelectorAll('dialog')].at(-1) ?? document.body;
  const napake = [];
  const ime = (e) => `${e.tagName.toLowerCase()} »${(e.innerText || e.getAttribute('aria-label') || e.type || '').trim().replace(/\s+/g, ' ').slice(0, 40)}«`;
  if (document.documentElement.scrollWidth > sirina || koren.scrollWidth > koren.clientWidth) napake.push('vodoravno drsenje');

  const vidni = [...koren.querySelectorAll('*')].filter((e) => e.checkVisibility() && !e.closest('.skrito, [aria-hidden="true"]'));
  for (const e of vidni) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.left < -0.5 || r.right > sirina + 0.5)) napake.push(`čez rob: ${ime(e)}`);
    const naslednji = e.nextElementSibling;
    if (e.matches('.tipka, .poudarek') && naslednji?.matches('.tipka, .poudarek')) {
      const n = naslednji.getBoundingClientRect();
      if (n.top - r.bottom < 4 && n.left - r.right < 4) napake.push(`stikata se ${ime(e)} in ${ime(naslednji)}`);
    }
    if (e.matches('button, label, input:not([type=radio], [type=checkbox]), textarea') && (r.height < 44 || r.width < 44)) napake.push(`premajhno za prst: ${ime(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }

  const barva = (niz) => { const [r, g, b, p = 1] = niz.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], p }; };
  const svetlost = (rgb) => { const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const mesaj = (spredaj, zadaj, p) => spredaj.map((v, i) => v * p + zadaj[i] * (1 - p));
  for (const e of vidni) {
    // Napis onemogočenega gumba je lahko bled, razlaga, zakaj ni mogoč, pa mora biti berljiva.
    if ((e.closest(':disabled') && !e.matches('small')) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    const slog = getComputedStyle(e);
    let podlaga = e;
    // Izbrana možnost ima barvo na lastnem ozadju, sicer velja najbližji prednik z neprosojnim ozadjem.
    while (podlaga.parentElement && barva(getComputedStyle(podlaga).backgroundColor).p === 0) podlaga = podlaga.parentElement;
    let prosojnost = 1;
    for (let p = e; p; p = p.parentElement) prosojnost *= Number(getComputedStyle(p).opacity);
    const zadaj = barva(getComputedStyle(podlaga).backgroundColor).rgb;
    const [a, b] = [mesaj(barva(slog.color).rgb, zadaj, prosojnost), zadaj].map(svetlost);
    const kontrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const velikost = parseFloat(slog.fontSize);
    const meja = velikost >= 24 || (velikost >= 18.66 && Number(slog.fontWeight) >= 700) ? 3 : 4.5;
    if (kontrast < meja) napake.push(`kontrast ${kontrast.toFixed(2)}: ${ime(e)}`);
  }
  return [...new Set(napake)];
}

/** Gre skozi vse zaslone in okna; na vsakem pokliče `preveri(ime)`. */
async function obhod(a, preveri) {
  const dan = async (...dogodki) => { for (const [ura, ...gumbi] of dogodki) { await a.ob(ura); await a.tapni(...gumbi); } };
  await preveri('prvi zagon');
  await dan(['6:55', 'Administracija in e-pošta'], ['7:10', 'Vodenje in uvajanje ljudi'], ['8:00', 'Vzdrževalna dela', 'Izredno', 'Lahko predam', 'Dodaj projekt, stroj ali opombo']);
  await a.stran.getByLabel('Projekt ali stroj').fill('Obdelovalni center z zelo dolgim imenom');
  await a.stran.getByLabel('Opomba').fill('Dolga opomba o tem, kaj se je dogajalo, ki ne sme razširiti zaslona.');
  await preveri('urejevalnik tekočega zapisa');
  await a.tapni('Shrani');
  await preveri('izredno delo');
  await dan(['9:30', 'Odmor']); await preveri('odmor');
  await dan(['10:00', 'Sestanek', 'Dodaj projekt, stroj ali opombo']);
  await a.stran.getByLabel('Projekt ali stroj').fill('Ime_brez_presledkov_'.repeat(4));
  await a.tapni('Shrani');
  await dan(['10:05', 'Začel sem prej']); await preveri('začel sem prej');
  await a.tapni('Prekliči');
  await dan(['14:10']); await preveri('vprašanje po štirih urah');
  await a.tapni('Drugo delo od …'); await preveri('drugo delo');
  await a.tapni('Prekliči', 'Dan');
  await a.dotakni(a.stran.locator('.zapis').last()); await a.tapni('Popravi zapis'); await preveri('obrazec z vprašanjem');
  await a.tapni('Prekliči', 'Zdaj');
  await dan(['14:20', 'Nabava in ponudbe']); await preveri('vprašanje za končan zapis');
  await a.tapni(/^Ali drži/); await preveri('okno z vprašanjem');
  await a.tapni('Odgovorim pozneje');
  await dan(['15:05', 'Konec dela']); await preveri('konec dela');
  await a.tapni('Dan'); await preveri('dan');
  await a.dotakni(a.stran.locator('.zapis').nth(1)); await a.tapni('Izbriši zapis'); await preveri('izbris');
  await a.tapni('Izbriši'); await a.zaprtoOkno(); await preveri('dan z nezabeleženim časom in razveljavitvijo');
  await a.tapni('Dodaj zapis'); await preveri('nov zapis');
  await a.tapni('Prekliči', 'Kopija'); await preveri('kopija');
  await dan(['15:10', 'Zdaj', 'Planiranje'], ['15:12', 'Začel sem prej']); await preveri('korak nazaj, ki ni mogoč');
}

describe('videz', { timeout: 120_000, concurrency: 3 }, () => {
  before(async () => { telefon = await prizgiTelefon(); });
  after(async () => { await telefon.pospravi(); });

  for (const [width, colorScheme] of [[407, 'dark'], [407, 'light'], [360, 'light'], [320, 'dark'], [440, 'dark'], [271, 'light']]) {
    test(`širina ${width}, ${colorScheme === 'dark' ? 'temna' : 'svetla'} tema`, async () => {
      const kontekst = await telefon.novTelefon({ viewport: { width, height: 840 }, colorScheme });
      const a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, '2026-12-31 6:50');
      const najdbe = [];
      await obhod(a, async (ime) => { for (const n of await a.stran.evaluate(preglejZaslon)) najdbe.push(`${ime}: ${n}`); });
      await kontekst.close();
      assert.deepEqual(najdbe, []);
      assert.deepEqual(a.napake, []);
    });
  }

  test('vse besedilo je v pisavi Tinos (ali Times New Roman, kjer je nameščen)', async () => {
    const kontekst = await telefon.novTelefon();
    const a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, '2026-12-31 6:50');
    const cdp = await kontekst.newCDPSession(a.stran);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const pisave = new Map();
    await obhod(a, async (ime) => {
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
      for (const nodeId of nodeIds) {
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
        for (const f of fonts) pisave.set(`${f.familyName}${f.isCustomFont ? ' (vgrajena)' : ''}`, ime);
      }
    });
    await kontekst.close();
    assert.deepEqual([...pisave.keys()], ['Tinos (vgrajena)'], JSON.stringify([...pisave]));
  });
});
