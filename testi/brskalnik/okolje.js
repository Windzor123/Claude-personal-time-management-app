// Skupno za preizkuse v brskalniku: Chromium, nastavljen kot uporabnikov telefon.
// Telefon: zaslon 1220 × 2712, razmerje 3, torej približno 407 × 904 točk; brez sistemskih vrstic ostane okoli 840.
import { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zazeniStreznik } from '../../orodja/streznik.js';

const { chromium } = createRequire(import.meta.url)('playwright');

export const TELEFON = {
  viewport: { width: 407, height: 840 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  locale: 'en-US', timezoneId: 'Europe/Ljubljana', colorScheme: 'dark',
};

/** Strežnik in brskalnik s trajnim profilom, ki ga je mogoče zapreti in znova odpreti (»ugasnjen telefon«). */
export async function pripraviOkolje(nastavitve = {}) {
  const streznik = await zazeniStreznik();
  const profil = await mkdtemp(join(tmpdir(), 'delovni-cas-'));
  let kontekst = null;
  const okolje = {
    streznik,
    naslov: streznik.naslov,
    get kontekst() { return kontekst; },
    async odpriBrskalnik(dodatno = {}) {
      kontekst = await chromium.launchPersistentContext(profil, { ...TELEFON, ...nastavitve, ...dodatno });
      return kontekst;
    },
    async zapriBrskalnik() { await kontekst?.close(); kontekst = null; },
    async pospravi() {
      await okolje.zapriBrskalnik();
      await streznik.ustavi().catch(() => {});
      await rm(profil, { recursive: true, force: true });
    },
  };
  await okolje.odpriBrskalnik();
  return okolje;
}

/** Nov, prazen telefon: ločen kontekst brez podatkov prejšnjih preizkusov. */
export async function prizgiTelefon(nastavitve = {}) {
  const [streznik, brskalnik] = await Promise.all([zazeniStreznik(), chromium.launch()]);
  return {
    streznik,
    async novTelefon(dodatno = {}) { return brskalnik.newContext({ ...TELEFON, ...nastavitve, ...dodatno }); },
    async pospravi() { await brskalnik.close(); await streznik.ustavi().catch(() => {}); },
  };
}

/**
 * Za en `describe`: en brskalnik, v njem vsak preizkus dobi nov, prazen telefon. Vrne `zacni(t, cas, nastavitve)`, ki
 * odpre aplikacijo in po koncu preizkusa preveri, da v njej ni bilo nobene napake.
 * `nastavitve.priprava` teče v strani pred zagonom aplikacije.
 */
export function zaPreizkuse(skupneNastavitve = {}) {
  let telefon;
  before(async () => { telefon = await prizgiTelefon(skupneNastavitve); });
  after(async () => { await telefon.pospravi(); });
  return async (t, cas = '2026-12-31 6:55', { priprava, ...nastavitve } = {}) => {
    const kontekst = await telefon.novTelefon(nastavitve);
    if (priprava) await kontekst.addInitScript(priprava);
    const a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, cas);
    t.after(async () => { await kontekst.close(); assert.deepEqual(a.napake, []); });
    return a;
  };
}

/** Preverja znova, dokler ne velja: za dogajanje, ki se konča samo, npr. shranjevanje po hitrih dotikih. */
export async function doklerNeVelja(preveri, najvecMs = 3000) {
  for (const konec = performance.now() + najvecMs; ;) {
    try { return await preveri(); } catch (e) { if (performance.now() > konec) throw e; }
    await new Promise((ok) => { setTimeout(ok, 50); });
  }
}

/** '2026-12-31 9:42' ali z zamikom '2026-07-01 9:42 +02:00' → trenutek; 10 sekund čez polno minuto. */
function trenutek(cas) {
  const [, dan, ura, minuta, zamik = '+01:00'] = cas.match(/^(\S+) (\d+):(\d+)(?: (\S+))?$/);
  return new Date(`${dan}T${ura.padStart(2, '0')}:${minuta}:10${zamik}`);
}

/** Presledek, ki se ne lomi, je v preizkusih navaden presledek. */
const navadno = (besedilo) => besedilo.replaceAll('\u00A0', ' ');

const ISTO_MESTO_PX = 45;
const PREMOR_MS = 450;

/** Odpre aplikacijo ob dani uri in vrne opravila, s katerimi preizkus posnema uporabnika. */
export async function odpriAplikacijo(kontekst, naslov, cas) {
  const stran = await kontekst.newPage();
  stran.setDefaultTimeout(5000);
  const napake = [];
  stran.on('pageerror', (e) => napake.push(e.message));
  stran.on('console', (m) => { if (m.type() === 'error') napake.push(m.text()); });
  stran.on('request', (z) => { if (!z.url().startsWith(naslov) && !z.url().startsWith('blob:')) napake.push(`zahteva izven aplikacije: ${z.url()}`); });
  let dan = cas.split(' ')[0];
  await stran.clock.setFixedTime(trenutek(cas));
  await stran.goto(naslov);
  await stran.locator('#ploscice button').first().waitFor();

  const gumb = (ime) => stran.getByRole('button', { name: ime, exact: typeof ime === 'string' });
  const besedilo = async (lokator) => navadno(await lokator.textContent());
  let zadnjiDotik = { x: -1000, y: -1000, ob: 0 };
  const aplikacija = {
    stran, napake, gumb,
    /** Dotik kot ga naredi človek: na istem mestu ne dvakrat v hipu, ker aplikacija tak dotik prezre. */
    async dotakni(lokator) {
      await lokator.scrollIntoViewIfNeeded().catch(() => lokator.scrollIntoViewIfNeeded()); // zaslon se je vmes narisal na novo
      const r = await lokator.boundingBox();
      const mesto = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      const cakaj = PREMOR_MS - (performance.now() - zadnjiDotik.ob);
      if (cakaj > 0 && Math.hypot(mesto.x - zadnjiDotik.x, mesto.y - zadnjiDotik.y) < ISTO_MESTO_PX) await new Promise((ok) => { setTimeout(ok, cakaj); });
      await lokator.tap();
      zadnjiDotik = { ...mesto, ob: performance.now() };
    },
    /** Dvojni dotik na istem mestu elementa, ne glede na to, kaj je tam po prvem; vrne to mesto. */
    async dvakratTapni(lokator, vodoravno = 0.5) {
      const r = await lokator.boundingBox();
      const mesto = { x: r.x + r.width * vodoravno, y: r.y + r.height / 2 };
      await stran.touchscreen.tap(mesto.x, mesto.y);
      await new Promise((ok) => { setTimeout(ok, 120); });
      await stran.touchscreen.tap(mesto.x, mesto.y);
      zadnjiDotik = { ...mesto, ob: performance.now() };
      await aplikacija.stanje();
      return mesto;
    },
    /** Čas mine, uporabnik spet pogleda na telefon. '9:42' velja za isti dan. */
    async ob(novCas) {
      const polni = novCas.includes(' ') && /^\d{4}-/.test(novCas) ? novCas : `${dan} ${novCas}`;
      [dan] = polni.split(' ');
      await stran.clock.setFixedTime(trenutek(polni));
      await stran.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    },
    /** Dotakne se gumbov po vrsti in po vsakem počaka, da je sprememba v bazi in na zaslonu. */
    async tapni(...imena) {
      for (const ime of imena) { await aplikacija.dotakni(gumb(ime).first()); await aplikacija.stanje(); }
    },
    /** Dotiki drug za drugim, hitrejši od shranjevanja. */
    takoj: (...imena) => stran.evaluate((napisi) => {
      for (const napis of napisi) [...document.querySelectorAll('button')].findLast((b) => b.textContent === napis && b.offsetParent).click();
    }, imena),
    /** ['7:00', 'Planiranje', 'Izredno'], … : ob uri se dotakne navedenih gumbov. */
    async dan(...dogodki) { for (const [ura, ...gumbi] of dogodki) { await aplikacija.ob(ura); await aplikacija.tapni(...gumbi); } },
    izberi: (ime) => aplikacija.dotakni(stran.getByRole('radio', { name: ime, exact: true })),
    naslovZaslona: () => besedilo(stran.locator('#tekoci h1')),
    cas: () => besedilo(stran.locator('#tekoci .cas')),
    sporocilo: () => besedilo(stran.locator('#sporocilo')),
    okno: () => stran.locator('dialog'),
    zaprtoOkno: () => stran.locator('dialog').waitFor({ state: 'detached' }),
    /** Besedilo zaslona ali zgornjega okna po vrsticah. */
    vrstice: async (izbirnik = 'dialog') => navadno(await stran.locator(izbirnik).last().innerText()).split('\n').map((v) => v.trim()).filter(Boolean),
    async vpisi(polje, stevke) { await aplikacija.dotakni(stran.getByLabel(polje)); await stran.keyboard.type(stevke); },
    /** Celice tabele po vrsticah, brez okrasnih vrstic. */
    tabela: async (izbirnik) => JSON.parse(navadno(await stran.locator(izbirnik).evaluate((t) => JSON.stringify([...t.querySelectorAll('tbody tr:not([aria-hidden])')].map((v) => [...v.cells].map((c) => c.textContent)))))),
    /** Zapisi, kot so v bazi: ['6:55 Planiranje', '7:10 Sestanek izredno', '→ 15:05'] */
    async zapisi() {
      const s = await aplikacija.stanje();
      const ura = (m) => new Date(m * 60_000).toLocaleTimeString('sl-SI', { timeZone: 'Europe/Ljubljana', hour: 'numeric', minute: '2-digit' }).replace('.', ':');
      const ime = (o) => s.dejavnosti.find((d) => d.id === o.dejavnost)?.ime ?? o.vrsta;
      return s.prisotnosti.flatMap((p) => [
        ...p.odseki.map((o) => [ura(o.zacetek), ime(o), o.izredno && 'izredno', o.predam && 'predam', s.predmeti.find((x) => x.id === o.predmet)?.ime, o.opomba].filter(Boolean).join(' ')),
        p.konec === null ? '…' : `→ ${ura(p.konec)}`,
      ]);
    },
    /** Celotno stanje, prebrano naravnost iz baze v telefonu. */
    stanje: () => stran.evaluate(() => new Promise((ok, ne) => {
      const zahteva = indexedDB.open('delovni-cas');
      zahteva.onerror = ne;
      zahteva.onsuccess = () => {
        const baza = zahteva.result;
        const tx = baza.transaction(['prisotnosti', 'ostalo']);
        const [p, o] = [tx.objectStore('prisotnosti').getAll(), tx.objectStore('ostalo').get('stanje')];
        tx.oncomplete = () => {
          baza.close();
          requestAnimationFrame(() => ok({ ...o.result, prisotnosti: p.result.sort((a, b) => a.odseki[0].zacetek - b.odseki[0].zacetek) }));
        };
        tx.onerror = ne;
      };
    })),
  };
  return aplikacija;
}
