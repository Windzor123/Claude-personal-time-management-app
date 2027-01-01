// Skupno za preizkuse v brskalniku: Chromium, nastavljen kot uporabnikov telefon.
// Telefon: zaslon 1220 × 2712, razmerje 3, torej približno 407 × 904 točk; brez sistemskih vrstic ostane okoli 840.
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

/** '2026-12-31 9:42' ali z zamikom '2026-07-01 9:42 +02:00' → trenutek; 10 sekund čez polno minuto. */
function trenutek(cas) {
  const [, dan, ura, minuta, zamik = '+01:00'] = cas.match(/^(\S+) (\d+):(\d+)(?: (\S+))?$/);
  return new Date(`${dan}T${ura.padStart(2, '0')}:${minuta}:10${zamik}`);
}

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
  const aplikacija = {
    stran, napake, gumb,
    /** Čas mine, uporabnik spet pogleda na telefon. '9:42' velja za isti dan. */
    async ob(novCas) {
      const polni = novCas.includes(' ') && /^\d{4}-/.test(novCas) ? novCas : `${dan} ${novCas}`;
      [dan] = polni.split(' ');
      await stran.clock.setFixedTime(trenutek(polni));
      await stran.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    },
    /** Dotakne se gumbov po vrsti in po vsakem počaka, da je sprememba v bazi in na zaslonu. */
    async tapni(...imena) {
      for (const ime of imena) { await gumb(ime).first().tap(); await aplikacija.stanje(); }
    },
    izberi: (ime) => stran.getByRole('radio', { name: ime, exact: true }).tap(),
    naslovZaslona: () => stran.locator('#tekoci h1').textContent(),
    cas: () => stran.locator('#tekoci .cas').textContent(),
    sporocilo: () => stran.locator('#sporocilo').textContent(),
    okno: () => stran.locator('dialog'),
    zaprtoOkno: () => stran.locator('dialog').waitFor({ state: 'detached' }),
    async vpisi(polje, stevke) { await stran.getByLabel(polje).tap(); await stran.keyboard.type(stevke); },
    /** Celice tabele po vrsticah, brez okrasnih vrstic. */
    tabela: (izbirnik) => stran.locator(izbirnik).evaluate((t) => [...t.querySelectorAll('tbody tr:not([aria-hidden])')].map((v) => [...v.cells].map((c) => c.textContent.replaceAll('\u00A0', ' ')))),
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
