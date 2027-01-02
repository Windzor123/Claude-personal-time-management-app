// Varnostna kopija: izvoz in uvoz skozi vmesnik, med dvema ločenima telefonoma.
import { test, describe, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { odpriAplikacijo, prizgiTelefon } from './okolje.js';

let telefon;
let odprti = [];
/** `priprava` teče pred zagonom aplikacije; z njo preizkus izbere, kaj zna brskalnik. */
async function prizgi(cas, { priprava = () => { delete window.showSaveFilePicker; }, ...nastavitve } = {}) {
  const kontekst = await telefon.novTelefon({ acceptDownloads: true, ...nastavitve });
  await kontekst.addInitScript(priprava);
  const a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, cas);
  odprti.push({ kontekst, a });
  return a;
}
const dan = async (a, ...dogodki) => { for (const [ura, ...gumbi] of dogodki) { await a.ob(ura); await a.tapni(...gumbi); } };

/** Dva dneva z vsem, kar zapis lahko vsebuje: šumniki, narekovaji, podpičje, nočna izmena, izbrisan čas. */
async function napolni(a) {
  await dan(a, ['7:00', 'Vzdrževalna dela', 'Izredno', 'Dodaj projekt, stroj ali opombo']);
  await a.stran.getByLabel('Projekt ali stroj').fill('Črpališče »Šiška«; žerjav');
  await a.stran.getByLabel('Opomba').fill('zamenjal "ČŽŠ"; 1,5 h\nin še vrstica');
  await a.tapni('Shrani');
  await dan(a, ['8:30', 'Odmor'], ['9:00', 'Sestanek', 'Lahko predam'], ['10:00', 'Konec dela'], ['22:00', 'Nadzor izvajalcev'], ['2026-12-31 1:00', 'Planiranje'], ['3:00', 'Konec dela']);
}
const podatki = ({ prisotnosti, dejavnosti, predmeti }) => ({ prisotnosti, dejavnosti, predmeti });
async function izvozi(a) {
  await a.tapni('Kopija');
  const [prenos] = await Promise.all([a.stran.waitForEvent('download'), a.gumb('Shrani kopijo').tap()]);
  return { ime: prenos.suggestedFilename(), vsebina: await readFile(await prenos.path(), 'utf8') };
}
const uvozi = async (a, vsebina, name = 'kopija.txt') => {
  await a.tapni('Kopija');
  await a.stran.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(vsebina) });
};

describe('varnostna kopija', { timeout: 120_000 }, () => {
  before(async () => { telefon = await prizgiTelefon(); });
  after(async () => { await telefon.pospravi(); });
  beforeEach(() => { odprti = []; });
  afterEach(async () => { for (const { kontekst, a } of odprti) { await kontekst.close(); assert.deepEqual(a.napake, []); } });

  test('uvoz na prazen telefon vrne enake podatke', async () => {
    const stari = await prizgi('2026-12-30 7:00');
    await napolni(stari);
    const { ime, vsebina } = await izvozi(stari);
    assert.equal(ime, 'delovni-cas-kopija-2026-12-31-0300.txt');

    const novi = await prizgi('2027-01-04 7:00');
    await novi.tapni('Imaš varnostno kopijo? Obnovi podatke iz nje.');
    await uvozi(novi, vsebina);
    await novi.okno().getByText('V telefonu: brez zapisov.').waitFor();
    await novi.okno().getByText('V kopiji: 5 zapisov, 30. 12. 2026; narejena 31. 12. 2026 ob 3:00.').waitFor();
    await novi.tapni('Zamenjaj');
    await novi.okno().getByText('V telefonu: 5 zapisov, 30. 12. 2026.').waitFor();
    await novi.tapni('V redu');
    assert.deepEqual(podatki(await novi.stanje()), podatki(await stari.stanje()));
    assert.equal((await novi.stanje()).prisotnosti.length, 2);
  });

  test('ponujena kopija šteje šele, ko potrdiš, da je shranjena', async () => {
    const a = await prizgi('2026-12-30 7:00');
    await dan(a, ['7:00', 'Planiranje']);
    await izvozi(a);
    await a.stran.getByText('Je datoteka delovni-cas-kopija-2026-12-30-0700.txt res shranjena?').waitFor();
    assert.equal((await a.stanje()).kopija, null);
    await a.tapni('Ne');
    assert.equal((await a.stanje()).kopija, null);
    await a.gumb('Shrani kopijo').waitFor();

    await izvozi(a);
    await a.tapni('Da, shranjena je');
    await a.stran.getByText('Zadnja kopija: 30. 12. 2026 ob 7:00. Vsebuje vse zapise.').waitFor();
    assert.equal(await a.stran.locator('input[type=file]').evaluate((e) => e === document.activeElement), false, 'zamenjava vseh podatkov ne sme biti poudarjena');
    await dan(a, ['7:30', 'Zdaj', 'Sestanek', 'Kopija']);
    await a.stran.getByText('Zadnja kopija: 30. 12. 2026 ob 7:00. Poznejših sprememb v njej ni.').waitFor();
  });

  test('sprememba med izvozom in potrditvijo ni zajeta v kopiji', async () => {
    const a = await prizgi('2026-12-30 7:00');
    await dan(a, ['7:00', 'Planiranje']);
    await izvozi(a);
    await dan(a, ['7:05', 'Zdaj', 'Sestanek', 'Kopija', 'Da, shranjena je']);
    await a.stran.getByText('Poznejših sprememb v njej ni.').waitFor();
  });

  const zIzborom = { priprava: () => { // prava datoteka v zasebni shrambi brskalnika namesto sistemskega okna
    window.showSaveFilePicker = async ({ suggestedName }) => { window.imeKopije = suggestedName; return (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true }); };
  } };
  test('ko telefon ponudi izbiro mesta, je zapisana kopija potrjena sama', async () => {
    const a = await prizgi('2026-12-30 7:00', zIzborom);
    await napolni(a);
    await a.tapni('Kopija', 'Shrani kopijo');
    await a.stran.getByText('Zadnja kopija: 31. 12. 2026 ob 3:00. Vsebuje vse zapise.').waitFor();
    const vsebina = await a.stran.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.imeKopije)).getFile()).text());
    const novi = await prizgi('2027-01-04 7:00');
    await uvozi(novi, vsebina);
    await novi.tapni('Zamenjaj', 'V redu');
    assert.deepEqual(podatki(await novi.stanje()), podatki(await a.stanje()));
  });

  test('če zapisane datoteke ni mogoče preveriti ali se ne ujema, kopije ne šteje za shranjeno', async () => {
    const a = await prizgi('2026-12-30 7:00', { priprava: () => {
      window.showSaveFilePicker = async () => ({ name: 'moja.txt', createWritable: async () => ({ write: async () => {}, close: async () => {} }), getFile: async () => new File(['{"pol'], 'moja.txt') });
    } });
    await dan(a, ['7:00', 'Planiranje', 'Kopija', 'Shrani kopijo']);
    await a.stran.getByText('Je datoteka moja.txt res shranjena?').waitFor();
    assert.equal((await a.stanje()).kopija, null);
  });

  test('če izbira mesta odpove, datoteko prenese po običajni poti', async () => {
    const a = await prizgi('2026-12-30 7:00', { priprava: () => { window.showSaveFilePicker = async () => { throw new DOMException('ni dovoljeno', 'NotAllowedError'); }; } });
    await dan(a, ['7:00', 'Planiranje']);
    assert.equal(JSON.parse((await izvozi(a)).vsebina).prisotnosti.length, 1);
    await a.stran.getByText(/res shranjena\?/).waitFor();
  });

  test('preklican izbor mesta ne šteje za kopijo', async () => {
    const a = await prizgi('2026-12-30 7:00', { priprava: () => { window.showSaveFilePicker = async () => { throw new DOMException('preklicano', 'AbortError'); }; } });
    await dan(a, ['7:00', 'Planiranje', 'Kopija', 'Shrani kopijo']);
    await a.stran.getByText('Varnostne kopije še ni.').waitFor();
    assert.equal(await a.stran.getByText('res shranjena?').count(), 0, 'datoteke ne ponudi po drugi poti');
    assert.equal((await a.stanje()).kopija, null);
  });

  test('deljenje pošlje besedilno datoteko in nato vpraša', async () => {
    const a = await prizgi('2026-12-30 7:00', { priprava: () => {
      navigator.canShare = ({ files }) => files.every((f) => f.type === 'text/plain' && f.name.endsWith('.txt'));
      navigator.share = async ({ files: [f], ...ostalo }) => { window.deljeno = { ime: f.name, vrsta: f.type, vsebina: await f.text(), ostalo }; };
    } });
    await dan(a, ['7:00', 'Planiranje', 'Kopija', 'Deli kopijo', 'Da, shranjena je']);
    const { ime, vrsta, vsebina, ostalo } = await a.stran.evaluate(() => window.deljeno);
    assert.deepEqual([ime, vrsta, ostalo], ['delovni-cas-kopija-2026-12-30-0700.txt', 'text/plain', {}]);
    assert.equal(JSON.parse(vsebina).prisotnosti.length, 1);
    assert.notEqual((await a.stanje()).kopija, null);
  });

  test('neuspelo deljenje pove, kaj storiti; preklicano ne reče nič', async () => {
    const a = await prizgi('2026-12-30 7:00', { priprava: () => {
      navigator.canShare = () => true;
      navigator.share = async () => { throw new DOMException('', window.izid); };
    } });
    await dan(a, ['7:00', 'Planiranje', 'Kopija']);
    await a.stran.evaluate(() => { window.izid = 'NotAllowedError'; });
    await a.tapni('Deli kopijo');
    await a.okno().getByText('Uporabi gumb »Shrani kopijo«.').waitFor();
    await a.tapni('V redu');
    await a.stran.evaluate(() => { window.izid = 'AbortError'; });
    await a.tapni('Deli kopijo');
    await a.gumb('Shrani kopijo').waitFor();
    assert.equal(await a.okno().count(), 0);
    assert.equal(await a.stran.getByText(/res shranjena\?/).count(), 0);
  });

  test('poškodovane, tuje ali neberljive datoteke ne uvozi in podatkov ne spremeni', async () => {
    const a = await prizgi('2026-12-30 7:00');
    await napolni(a);
    const { vsebina } = await izvozi(a);
    const prej = await a.stanje();
    const pokvarjena = JSON.parse(vsebina);
    pokvarjena.prisotnosti[0].odseki[1].zacetek += 100_000;
    for (const [datoteka, razlaga] of [
      ['ni kopija', 'Datoteka ni kopija ali pa je poškodovana.'], [vsebina.slice(0, -40), 'Datoteka ni kopija ali pa je poškodovana.'],
      ['{"nekaj": 1}', 'Ta datoteka ni kopija te aplikacije.'], [JSON.stringify(pokvarjena), 'Kopija je poškodovana'],
    ]) {
      await uvozi(a, datoteka);
      await a.okno().getByRole('heading', { name: 'Obnovitev ni mogoča' }).waitFor();
      await a.okno().getByText(razlaga).waitFor();
      await a.tapni('V redu');
    }
    assert.deepEqual(await a.stanje(), prej);
    await a.stran.locator('input[type=file]').evaluate((e) => { if (e.value) throw new Error('izbor mora biti prazen, da lahko isto datoteko izbereš še enkrat'); });
  });

  test('podatki o telefonu: obseg, trajna shramba, zagon z ikone', async () => {
    const a = await prizgi('2026-12-29 7:00', { priprava: () => { navigator.storage.persisted = async () => false; } });
    await dan(a, ['7:00', 'Planiranje'], ['8:00', 'Konec dela'], ['2026-12-31 7:00', 'Sestanek', 'Kopija']);
    await a.stran.locator('.podatki dd', { hasText: /^[0-9a-f]+$/ }).waitFor(); // oznaka različice pride iz predpomnilnika
    const podatki = (await a.vrstice('.podatki')).slice(0, -1);
    assert.deepEqual(podatki, ['Podatki', '2 zapisa, od 29. 12. 2026 do 31. 12. 2026', 'Trajna shramba', 'ne', 'Odprta z ikone', 'ne', 'Različica']);
    await a.stran.getByText('Brez trajne shrambe lahko telefon ob pomanjkanju prostora podatke izbriše. Aplikacijo namesti in jo odpiraj z ikone. Kopijo naredi vsaj enkrat na teden.').waitFor();
  });

  test('ob trajni shrambi razlage o njej ni; z ikone aplikacije ne svetuje več namestitve', async () => {
    const trajna = await prizgi('2026-12-30 7:00', { priprava: () => { navigator.storage.persisted = async () => true; } });
    await trajna.tapni('Kopija');
    await trajna.stran.locator('.podatki dd', { hasText: /^da$/ }).waitFor();
    assert.equal(await trajna.stran.getByText('Brez trajne shrambe').count(), 0);
    const zIkone = await prizgi('2026-12-30 7:00', { priprava: () => {
      navigator.storage.persisted = async () => false;
      const pravi = window.matchMedia.bind(window);
      window.matchMedia = (pogoj) => (pogoj.includes('standalone') ? { matches: true } : pravi(pogoj));
    } });
    await zIkone.tapni('Kopija');
    await zIkone.stran.getByText('Brez trajne shrambe lahko telefon ob pomanjkanju prostora podatke izbriše. Kopijo naredi vsaj enkrat na teden.').waitFor();
  });

  test('uvoz čez obstoječe zapise opozori na novejše, zamenja vse in se da razveljaviti', async () => {
    const a = await prizgi('2026-12-30 7:00');
    await dan(a, ['7:00', 'Planiranje'], ['8:00', 'Konec dela']);
    const { vsebina } = await izvozi(a);
    await dan(a, ['9:00', 'Zdaj', 'Sestanek'], ['10:00', 'Konec dela']);
    await uvozi(a, vsebina);
    await a.okno().getByText('V telefonu so zapisi, novejši od te kopije. Z zamenjavo jih izgubiš.').waitFor();
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 8:00', '9:00 Sestanek', '→ 10:00']);
    await uvozi(a, vsebina);
    await a.tapni('Zamenjaj', 'V redu');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 8:00']);
    await a.tapni('Zdaj');
    assert.equal(await a.sporocilo(), 'Obnovitev iz kopije');
    await a.tapni('Razveljavi');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 8:00', '9:00 Sestanek', '→ 10:00']);
  });

  test('na kopijo, starejšo od 7 dni, opozori diskretno; nova kopija opozorilo odstrani', async () => {
    const a = await prizgi('2026-12-01 7:00', zIzborom);
    await dan(a, ['7:00', 'Planiranje'], ['8:00', 'Konec dela'], ['2026-12-08 6:59']);
    const opozorilo = a.stran.locator('#obvestila button');
    assert.equal(await opozorilo.count(), 0);
    await a.ob('2026-12-08 7:01');
    assert.equal(await opozorilo.innerText(), 'Varnostne kopije še ni. Naredi jo.');
    assert.ok((await a.gumb('Kopija').getAttribute('class')).includes('pika'));
    await opozorilo.tap();
    await a.tapni('Shrani kopijo');
    await a.stran.getByText('Vsebuje vse zapise.').waitFor();
    await dan(a, ['2026-12-20 7:02', 'Zdaj']);
    assert.equal(await opozorilo.count(), 0, 'brez novih zapisov stara kopija zadošča');
    await dan(a, ['7:02', 'Planiranje']);
    assert.equal(await opozorilo.innerText(), 'Zadnja kopija je stara 12 dni. Naredi novo.');
  });
});
