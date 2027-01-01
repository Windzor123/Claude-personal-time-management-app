// Beleženje skozi vmesnik: vsak preizkus se dotika zaslona kot uporabnik in nato prebere bazo.
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { odpriAplikacijo, prizgiTelefon } from './okolje.js';

const P = '\u00A0'; // presledek med številom in enoto se ne lomi
let telefon;
let kontekst;
let a;
async function zacni(cas = '2026-12-31 6:55') {
  kontekst = await telefon.novTelefon();
  a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, cas);
}
/** ['7:00', 'Planiranje', 'Izredno'], … : ob uri se dotakne navedenih gumbov */
async function dan(...dogodki) {
  for (const [ura, ...gumbi] of dogodki) { await a.ob(ura); await a.tapni(...gumbi); }
}
const besedilaOkna = async () => (await a.okno().last().innerText()).split('\n').map((v) => v.trim()).filter(Boolean);
const vpisi = async (polje, stevke) => { await a.stran.getByLabel(polje).tap(); await a.stran.keyboard.type(stevke); };

describe('beleženje', { timeout: 120_000 }, () => {
  before(async () => { telefon = await prizgiTelefon(); });
  after(async () => { await telefon.pospravi(); });
  afterEach(async () => { const { napake } = a; await kontekst.close(); assert.deepEqual(napake, []); });

  test('preklop je en dotik, oznaka izredno še en', async () => {
    await zacni();
    await dan(['6:55', 'Planiranje'], ['7:10', 'Sestanek'], ['7:12', 'Izredno'], ['7:30']);
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '7:10 Sestanek izredno', '…']);
    assert.equal(await a.naslovZaslona(), 'Sestanek');
    assert.equal(await a.cas(), `20${P}min, od 7:10`);
    assert.equal(await a.gumb('Sestanek').getAttribute('aria-pressed'), 'true');
    assert.equal(await a.gumb('Planiranje').last().getAttribute('aria-pressed'), 'false');
  });

  test('prvi dotik je prihod, »Konec dela« odhod; brez prihoda Odmor in Konec dela nista mogoča', async () => {
    await zacni();
    assert.equal(await a.naslovZaslona(), 'Zdaj se nič ne beleži');
    assert.deepEqual([await a.gumb('Odmor').isDisabled(), await a.gumb('Konec dela').isDisabled()], [true, true]);
    await dan(['6:55', 'Vzdrževalna dela'], ['9:30', 'Odmor'], ['10:00', 'Vzdrževalna dela'], ['11:00', 'Konec dela']);
    assert.deepEqual(await a.zapisi(), ['6:55 Vzdrževalna dela', '9:30 odmor', '10:00 Vzdrževalna dela', '→ 11:00']);
    assert.equal(await a.naslovZaslona(), 'Konec dela ob 11:00');
    assert.match(await a.stran.locator('#tekoci').innerText(), new RegExp(`Ta dan 3${P}h 35${P}min dela\\.`));
    assert.deepEqual([await a.gumb('Odmor').isDisabled(), await a.gumb('Konec dela').isDisabled()], [true, true]);
  });

  test('na iPhonu v Safariju pred prvim zapisom napoti na začetni zaslon, ker ima aplikacija tam svojo shrambo', async () => {
    const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
    const naslovi = [];
    for (const izIkone of [false, true]) {
      kontekst = await telefon.novTelefon({ userAgent });
      if (izIkone) await kontekst.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
      a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, '2026-12-31 6:55');
      naslovi.push(await a.naslovZaslona());
      if (!izIkone) await kontekst.close();
    }
    assert.deepEqual(naslovi, ['Aplikacijo najprej dodaj na začetni zaslon', 'Zdaj se nič ne beleži']);
  });

  test('ploščice se v nobenem stanju ne premaknejo', async () => {
    await zacni();
    const lega = () => a.stran.evaluate(() => [...document.querySelectorAll('.ploscice button')].map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(' '); }).join('; '));
    const zacetna = await lega();
    const preveri = async (kdaj) => assert.equal(await lega(), zacetna, kdaj);
    let minuta = 0;
    for (const ime of await a.stran.locator('#ploscice button').allInnerTexts()) {
      await dan([`7:${String(++minuta).padStart(2, '0')}`, ime.replace('\n', ' ')]);
      await preveri(ime);
    }
    await dan(['7:20', 'Izredno']); await preveri('izredno');
    await dan(['7:21', 'Lahko predam']); await preveri('lahko predam');
    await dan(['7:22', 'Odmor']); await preveri('odmor');
    await dan(['7:30', 'Sestanek'], ['11:45']); await preveri('vprašanje po štirih urah');
    await dan(['11:46', 'Planiranje']); await preveri('vprašanje za končan zapis');
    await dan(['12:00', 'Konec dela']); await preveri('konec dela');
    await a.ob('2027-01-01 7:00'); await preveri('naslednje jutro');
  });

  test('dotik dejavnosti, ki že teče, samo odpre njen zapis', async () => {
    await zacni();
    await dan(['6:55', 'Planiranje'], ['7:30', 'Planiranje']);
    assert.equal(await a.okno().getByRole('heading').first().textContent(), 'Tekoči zapis');
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '…']);
  });

  test('»Nov zapis od zdaj« začne nov zapis iste dejavnosti', async () => {
    await zacni();
    await dan(['6:55', 'Sestanek'], ['7:30', 'Sestanek', 'Nov zapis od zdaj']);
    await a.stran.getByLabel('Opomba').fill('drugi sestanek');
    await a.tapni('Shrani');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['6:55 Sestanek', '7:30 Sestanek drugi sestanek', '…']);
  });

  for (const [korak, ura] of [[5, '8:55'], [15, '8:45'], [30, '8:30'], [60, '8:00']]) {
    test(`»Začel sem prej« za ${korak} minut skrajša prejšnji zapis`, async () => {
      await zacni();
      await dan(['7:00', 'Planiranje'], ['9:00', 'Sestanek'], ['9:10', 'Začel sem prej', new RegExp(`^${korak} min`)]);
      await a.okno().waitFor({ state: 'detached' });
      assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', `${ura} Sestanek`, '…']);
      assert.equal(await a.sporocilo(), `Sestanek od ${ura}`);
    });
  }

  test('»Začel sem prej« drugega zapisa ne izbriše brez vprašanja', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['8:50', 'Nadzor izvajalcev'], ['9:00', 'Sestanek', 'Začel sem prej']);
    assert.ok((await besedilaOkna()).includes('Izbriše: Nadzor izvajalcev, 8:50–9:00.'), 'opozori že pred izbiro');
    await a.tapni(/^15 min/);
    await a.okno().getByText('Popravek izbriše drug zapis').waitFor();
    assert.ok((await besedilaOkna()).includes('Nadzor izvajalcev, 8:50–9:00'));
    await a.tapni('Prekliči');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:50 Nadzor izvajalcev', '9:00 Sestanek', '…']);

    await a.tapni('Začel sem prej', /^15 min/, 'Izbriši in popravi');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:45 Sestanek', '…']);
    await a.tapni('Razveljavi');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:50 Nadzor izvajalcev', '9:00 Sestanek', '…']);
  });

  test('točna ura se vpiše s številsko tipkovnico brez dvopičja', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['9:00', 'Sestanek'], ['9:05', 'Začel sem prej']);
    await vpisi('Ob točni uri', '837');
    assert.equal(await a.stran.getByLabel('Ob točni uri').inputValue(), '8:37');
    await a.okno().getByText('Planiranje bo 7:00–8:37, prej 7:00–9:00.').waitFor();
    await a.tapni('Potrdi');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:37 Sestanek', '…']);
  });

  test('ure v prihodnosti in nesmiselnega vnosa ne sprejme, pove pa, kaj je narobe', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje', 'Začel sem prej', 'Potrdi']);
    await a.okno().getByText('Vpiši uro, na primer 15:05.').waitFor();
    await vpisi('Ob točni uri', '745');
    await a.tapni('Potrdi');
    await a.okno().getByText('Ta ura je še v prihodnosti.').waitFor();
    assert.equal(await a.stran.getByLabel('Ob točni uri').getAttribute('aria-invalid'), 'true');
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
  });

  test('»Končal sem prej« premakne odhod, zapis po njem izbriše šele po vprašanju', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['14:50', 'Sestanek'], ['15:30', 'Konec dela'], ['15:40', 'Končal sem prej', /^30 min/]);
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '14:50 Sestanek', '→ 15:00']);
    await a.tapni('Končal sem prej', /^15 min/, 'Izbriši in popravi');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 14:45']);
  });

  test('»Razveljavi« vrne stanje pred dotikom, »Ponovi« ga povrne; po eni uri ni več na voljo', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['7:30', 'Konec dela', 'Razveljavi']);
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
    assert.equal(await a.sporocilo(), 'Razveljavljeno: Konec dela ob 7:30');
    await a.tapni('Ponovi');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 7:30']);
    await a.ob('8:31');
    assert.equal(await a.gumb('Razveljavi').count(), 0);
    assert.equal(await a.sporocilo(), 'četrtek, 31. 12. 2026');
  });

  test('»Nadaljuj« z enim dotikom vrne prejšnje opravilo z oznako in strojem', async () => {
    await zacni();
    await dan(['7:00', 'Vzdrževalna dela', 'Izredno', 'Dodaj projekt, stroj ali opombo']);
    await a.stran.getByLabel('Projekt ali stroj').fill('Stroj A');
    await a.tapni('Shrani');
    await dan(['8:00', 'Sestanek'], ['8:30', 'Nadaljuj: Vzdrževalna dela, Stroj A, izredno']);
    assert.deepEqual(await a.zapisi(), ['7:00 Vzdrževalna dela izredno Stroj A', '8:00 Sestanek', '8:30 Vzdrževalna dela izredno Stroj A', '…']);
  });

  test('projekt ali stroj vpišeš enkrat, nato ga izbereš z dotikom', async () => {
    await zacni();
    await dan(['7:00', 'Vzdrževalna dela', 'Dodaj projekt, stroj ali opombo']);
    await a.stran.getByLabel('Projekt ali stroj').fill('Linija 1');
    await a.tapni('Shrani');
    await dan(['8:00', 'Nadzor izvajalcev', 'Dodaj projekt, stroj ali opombo', 'Linija 1', 'Shrani']);
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Vzdrževalna dela Linija 1', '8:00 Nadzor izvajalcev Linija 1', '…']);
    assert.equal((await a.stanje()).predmeti.length, 1);
    assert.equal(await a.stran.locator('.podrobnosti').innerText(), 'Linija 1');
  });

  test('»Šele od zdaj« pusti prejšnji del zapisa načrtovan', async () => {
    await zacni();
    await dan(['7:00', 'Sestanek'], ['7:40', 'Izredno', 'Šele od zdaj']);
    assert.deepEqual(await a.zapisi(), ['7:00 Sestanek', '7:40 Sestanek izredno', '…']);
    assert.equal(await a.gumb('Šele od zdaj').count(), 0);
  });

  test('čas teče tudi brez dotika in se po ponovnem zagonu ne spremeni', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['7:59']);
    assert.equal(await a.cas(), `59${P}min, od 7:00`);
    await a.stran.close();
    a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, '2026-12-31 10:12');
    assert.equal(await a.cas(), `3${P}h 12${P}min, od 7:00`);
    // Minutna osvežitev: ura v brskalniku teče, uporabnik se telefona ne dotakne.
    await a.stran.clock.setSystemTime(new Date('2026-12-31T10:25:30+01:00'));
    await a.stran.clock.runFor(61_000);
    assert.match(await a.cas(), new RegExp(`^3${P}h 2[56]${P}min, od 7:00$`));
  });

  test('sprememba v enem oknu se pokaže v drugem', async () => {
    await zacni();
    const drugo = await odpriAplikacijo(kontekst, telefon.streznik.naslov, '2026-12-31 7:00');
    await dan(['7:00', 'Planiranje']);
    await drugo.stran.locator('#tekoci h1', { hasText: 'Planiranje' }).waitFor();
    await drugo.tapni('Sestanek');
    assert.deepEqual(await a.zapisi(), ['7:00 Sestanek', '…'], 'dotik v isti minuti nadomesti prejšnjega');
    assert.deepEqual(drugo.napake, []);
  });

  test('ura telefona, nastavljena nazaj, ne pokvari zapisov', async () => {
    await zacni();
    await dan(['9:00', 'Planiranje'], ['8:00', 'Sestanek']);
    await a.okno().getByText('Ura telefona je pred zadnjim zapisom (9:00). Preveri uro telefona ali popravi zadnji zapis.').waitFor();
    await a.tapni('V redu');
    assert.deepEqual(await a.zapisi(), ['9:00 Planiranje', '…']);
  });
});

describe('pozabljen dotik', { timeout: 120_000 }, () => {
  before(async () => { telefon = await prizgiTelefon(); });
  after(async () => { await telefon.pospravi(); });
  afterEach(async () => { const { napake } = a; await kontekst.close(); assert.deepEqual(napake, []); });

  const pozabljen = async () => { await zacni(); await dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['12:00']); };

  test('po štirih urah vpraša in ne predlaga ure; »Drži« vprašanje odstrani', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['11:59']);
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('12:00');
    assert.match(await a.stran.locator('#tekoci').innerText(), new RegExp(`Brez dotika že 4${P}h\\. Ali zapis še drži\\?`));
    await a.tapni('Drži');
    await a.gumb('Začel sem prej').waitFor();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '…']);
    await a.ob('15:59');
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('16:00');
    assert.equal(await a.gumb('Drži').count(), 1);
  });

  test('»Odšel sem ob …« konča prihod ob vpisani uri', async () => {
    await pozabljen();
    await a.tapni('Odšel sem ob …');
    assert.equal(await a.stran.getByLabel('Ura odhoda').inputValue(), '', 'aplikacija ure ne ugiba');
    await vpisi('Ura odhoda', '930');
    await a.tapni('Potrdi');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '→ 9:30']);
  });

  test('»Vmes drugo delo« konča zapis in nadaljuje z drugim', async () => {
    await pozabljen();
    await a.tapni('Vmes drugo delo', 'Shrani');
    await a.okno().getByText('Vpiši uro, na primer 15:05.').waitFor();
    await vpisi('Od ure', '915');
    await a.tapni('Shrani');
    await a.okno().getByText('Izberi, kaj si delal potem.').waitFor();
    await a.izberi('Tehnične rešitve');
    await a.tapni('Shrani');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '9:15 Tehnične rešitve', '…']);
    assert.equal(await a.gumb('Drži').count(), 0);
  });

  test('čez noč pozabljen zapis: nov dotik ne čaka, vprašanje ostane', async () => {
    await zacni('2026-12-30 14:00');
    await dan(['14:00', 'Planiranje'], ['15:00', 'Sestanek'], ['2026-12-31 7:00']);
    assert.equal(await a.cas(), `16${P}h, od 15:00 (30. 12.)`);
    await a.tapni('Nadzor izvajalcev');
    await a.tapni('Ali drži: Sestanek, 15:00–7:00?', 'Odšel sem ob …');
    await vpisi('Ura odhoda', '1545');
    await a.okno().getByText('sreda, 30. 12. 2026', { exact: true }).waitFor();
    await a.tapni('Potrdi');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '→ 15:45', '7:00 Nadzor izvajalcev', '…']);
  });

  test('za končan zapis lahko poveš, da ne veš: čas ostane nezabeležen', async () => {
    await pozabljen();
    await a.tapni('Planiranje', 'Ali drži: Sestanek, 8:00–12:00?', 'Vmes sem delal kaj drugega');
    await vpisi('Od ure', '900');
    await a.izberi('Ne vem, pusti nezabeleženo');
    await a.tapni('Shrani');
    await a.okno().waitFor({ state: 'detached' });
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '9:00 prazno', '12:00 Planiranje', '…']);
  });

  test('po 12 urah od prihoda vpraša tudi ob rednih dotikih', async () => {
    await zacni();
    await dan(['7:00', 'Planiranje'], ['10:30', 'Sestanek'], ['14:00', 'Planiranje'], ['17:30', 'Sestanek'], ['18:59']);
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('19:00');
    assert.match(await a.stran.locator('#tekoci').innerText(), new RegExp(`Od prihoda že 12${P}h\\. Ali zapis še drži\\?`));
  });
});
