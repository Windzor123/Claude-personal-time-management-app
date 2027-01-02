// Okna: »Začel sem prej«, »Končal sem prej«, obrazec zapisa, razdelitev in vprašanja o pozabljenih dotikih.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { odpriAplikacijo, pripraviOkolje, zaPreizkuse } from './okolje.js';

const odpriZapis = (a, besedilo) => a.dotakni(a.stran.locator('.zapis', { hasText: besedilo }).first());
const vrednost = (a, polje) => a.stran.getByLabel(polje).inputValue();

describe('»Začel sem prej« in »Končal sem prej«', { timeout: 120_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();

  for (const [korak, ura] of [[5, '8:55'], [15, '8:45'], [30, '8:30'], [60, '8:00']]) {
    test(`»Začel sem prej« za ${korak} minut skrajša prejšnji zapis`, async (t) => {
      const a = await zacni(t);
      await a.dan(['7:00', 'Planiranje'], ['9:00', 'Sestanek'], ['9:10', 'Začel sem prej', new RegExp(`^${korak} min`)]);
      await a.zaprtoOkno();
      assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', `${ura} Sestanek`, '…']);
      assert.equal(await a.sporocilo(), `Sestanek od ${ura}`);
    });
  }

  test('»Začel sem prej« drugega zapisa ne izbriše brez vprašanja', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['8:50', 'Nadzor izvajalcev'], ['9:00', 'Sestanek', 'Začel sem prej']);
    assert.ok((await a.vrstice()).includes('Izbriše: Nadzor izvajalcev, 8:50–9:00.'), 'opozori že pred izbiro');
    await a.tapni(/^15 min/);
    await a.okno().getByText('S tem izbrišeš tudi:').waitFor();
    assert.ok((await a.vrstice()).includes('Nadzor izvajalcev, 8:50–9:00'));
    await a.tapni('Prekliči');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:50 Nadzor izvajalcev', '9:00 Sestanek', '…']);

    await a.tapni('Začel sem prej', /^15 min/, 'Izbriši in shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:45 Sestanek', '…']);
    await a.tapni('Razveljavi');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:50 Nadzor izvajalcev', '9:00 Sestanek', '…']);
  });

  test('točna ura se vpiše s številsko tipkovnico brez dvopičja', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['9:00', 'Sestanek'], ['9:05', 'Začel sem prej']);
    assert.ok((await a.vrstice()).includes('Zdaj velja: Sestanek od 9:00.'));
    await a.vpisi('Ob točni uri', '837');
    assert.equal(await vrednost(a, 'Ob točni uri'), '8:37');
    await a.okno().getByText('Planiranje: 7:00–8:37, prej 7:00–9:00.').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:37 Sestanek', '…']);
  });

  test('vpisano uro popraviš tako, da se polja še enkrat dotakneš in vpišeš novo', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['9:00', 'Sestanek'], ['9:05', 'Začel sem prej']);
    await a.vpisi('Ob točni uri', '837');
    await a.vpisi('Ob točni uri', '841');
    assert.equal(await vrednost(a, 'Ob točni uri'), '8:41');
  });

  test('ure v prihodnosti in nesmiselnega vnosa ne sprejme, pove pa, kaj je narobe', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje', 'Začel sem prej', 'Potrdi']);
    await a.okno().getByText('Vpiši uro med 0:00 in 23:59, na primer 15:05.').waitFor();
    await a.vpisi('Ob točni uri', '745');
    await a.tapni('Potrdi');
    await a.okno().getByText('Ta ura je še v prihodnosti.').waitFor();
    assert.equal(await a.stran.getByLabel('Ob točni uri').getAttribute('aria-invalid'), 'true');
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
  });

  test('koraka, ki bi segel v prejšnji prihod, ni mogoče izbrati', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:00', 'Planiranje'], ['6:50', 'Konec dela'], ['7:00', 'Sestanek'], ['7:05', 'Začel sem prej']);
    assert.deepEqual(await Promise.all([/^5 min/, /^15 min/].map((k) => a.gumb(k).isDisabled())), [false, true]);
    assert.match(await a.gumb(/^15 min/).innerText(), /Zapis bi segel v drug prihod–odhod\. Skrajna mogoča ura je 6:50\./);
  });

  test('začetek dolge, potrjene izmene popraviš tudi za nazaj čez polnoč', async (t) => {
    const a = await zacni(t, '2026-12-30 14:00');
    await a.dan(['14:00', 'Nadzor izvajalcev'], ['2026-12-31 7:10', 'Drži', 'Začel sem prej']);
    await a.vpisi('Ob točni uri', '1330');
    await a.okno().getByText('sreda, 30. 12. 2026').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.equal(await a.cas(), '17 h 40 min, od 13:30 (30. 12.)');
  });

  test('»Končal sem prej« premakne odhod, zapis po njem izbriše šele po vprašanju', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['14:50', 'Sestanek'], ['15:30', 'Konec dela'], ['15:40', 'Končal sem prej', /^30 min/]);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '14:50 Sestanek', '→ 15:00']);
    await a.tapni('Končal sem prej', /^15 min/, 'Izbriši in shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 14:45']);
    await a.tapni('Končal sem prej');
    await a.vpisi('Ob točni uri', '1420');
    await a.okno().getByText('Planiranje: 7:00–14:20, prej 7:00–14:45.').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 14:20']);
    assert.equal(await a.sporocilo(), 'Konec dela ob 14:20');
  });
});

describe('obrazec zapisa', { timeout: 120_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();
  const PODROBNOSTI = 'Dodaj projekt, stroj ali opombo';

  test('ob odprtju pokaže datum in trajanje, fokus pa je na naslovu, da se tipkovnica ne odpre', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['8:30', PODROBNOSTI]);
    await a.okno().getByText('četrtek, 31. 12. 2026, 1 h 30 min').waitFor();
    assert.equal(await a.stran.evaluate(() => document.activeElement.textContent), 'Tekoči zapis');
    assert.equal(await a.stran.getByLabel('Konec').isDisabled(), true, 'tekoči zapis nima konca');
    assert.deepEqual(await a.okno().getByRole('button', { name: /^(Izbriši|Razdeli)/ }).allInnerTexts(), ['Razdeli ob …'], 'tekočega zapisa ni mogoče izbrisati');
  });

  test('nov zapis ne kaže napake, dokler uporabnik česa ne vpiše', async (t) => {
    const a = await zacni(t, '2026-12-31 9:00');
    const izid = a.okno().locator('.izid');
    await a.tapni('Dan', 'Dodaj zapis');
    assert.equal(await izid.textContent(), '');
    await a.vpisi('Začetek', '700');
    await a.izberi('Planiranje');
    assert.equal(await izid.textContent(), '');
    await a.tapni('Shrani');
    await a.okno().getByText('Vpiši uro med 0:00 in 23:59, na primer 15:05.').waitFor();
    assert.deepEqual(await Promise.all(['Začetek', 'Konec'].map((p) => a.stran.getByLabel(p).getAttribute('aria-invalid'))), [null, 'true']);
  });

  test('odmor nima oznak in stroja; dotik napisa preklopi kljukico', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['8:00', PODROBNOSTI]);
    const izredno = a.stran.getByLabel('Izredno');
    await a.dotakni(a.okno().getByText('Izredno', { exact: true }));
    assert.equal(await izredno.isChecked(), true);
    await a.izberi('Odmor');
    assert.deepEqual([await izredno.isVisible(), await a.stran.getByLabel('Projekt ali stroj').isVisible()], [false, false]);
    await a.izberi('Sestanek');
    assert.equal(await izredno.isVisible(), true);
    await a.izberi('Odmor');
    await a.tapni('Shrani', 'Dodaj opombo');
    assert.equal(await izredno.isVisible(), false, 'tudi ob ponovnem odprtju');
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['7:00 odmor', '…']);
  });

  test('polje za uro: samo »7« postane 7:00, popravek sredi ure ne premakne kazalca, Enter zapre tipkovnico', async (t) => {
    const a = await zacni(t, '2026-12-31 9:00');
    await a.tapni('Dan', 'Dodaj zapis');
    await a.vpisi('Začetek', '7');
    await a.stran.keyboard.press('Enter');
    assert.deepEqual([await vrednost(a, 'Začetek'), await a.stran.evaluate(() => document.activeElement.tagName)], ['7:00', 'BODY']);
    await a.vpisi('Konec', '1505');
    const poPopravku = await a.stran.getByLabel('Konec').evaluate((e) => {
      e.setSelectionRange(3, 4); // 15:05 → 15:5 → 15:35
      document.execCommand('delete');
      document.execCommand('insertText', false, '3');
      return [e.value, e.selectionStart];
    });
    assert.deepEqual(poPopravku, ['15:35', 4]);
  });

  test('gesta nazaj v obrazcu s popravki najprej vpraša', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['8:00', PODROBNOSTI]);
    await a.stran.keyboard.press('Escape'); // na telefonu gesta nazaj
    await a.zaprtoOkno();
    await a.tapni(PODROBNOSTI);
    await a.stran.getByLabel('Opomba').fill('pomembno');
    await a.stran.keyboard.press('Escape');
    await a.okno().getByText('Zavržem popravke?').waitFor();
    await a.tapni('Nadaljuj urejanje');
    assert.equal(await vrednost(a, 'Opomba'), 'pomembno');
    await a.stran.keyboard.press('Escape');
    await a.tapni('Zavrzi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
  });

  test('tudi izbira predloga z dotikom je popravek, ki ga gesta nazaj ne zavrže brez vprašanja', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje', PODROBNOSTI]);
    await a.stran.getByLabel('Projekt ali stroj').fill('Linija 1');
    await a.tapni('Shrani');
    await a.dan(['8:00', 'Sestanek', PODROBNOSTI, 'Linija 1']);
    await a.stran.keyboard.press('Escape');
    await a.okno().getByText('Zavržem popravke?').waitFor();
  });

  test('predlog izbereš z enim dotikom tudi, ko si del imena že vtipkal', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje', PODROBNOSTI]);
    await a.vpisi('Projekt ali stroj', 'Stroj A');
    await a.tapni('Shrani');
    await a.dan(['8:00', 'Sestanek', PODROBNOSTI]);
    await a.vpisi('Projekt ali stroj', 'str');
    await a.tapni('Stroj A');
    assert.equal(await vrednost(a, 'Projekt ali stroj'), 'Stroj A');
    await a.tapni('Shrani');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje Stroj A', '8:00 Sestanek Stroj A', '…']);
  });

  test('napaka se ob »Shrani« pomakne v pogled', async (t) => {
    const a = await zacni(t, '2026-12-31 9:00', { viewport: { width: 407, height: 480 } }); // odprta tipkovnica
    await a.tapni('Dan', 'Dodaj zapis');
    await a.dotakni(a.stran.getByLabel('Opomba'));
    await a.tapni('Shrani');
    const [napaka, glava] = await Promise.all(['.izid .napaka', '.glava-okna'].map((i) => a.okno().locator(i).boundingBox()));
    assert.ok(napaka.y >= glava.y + glava.height && napaka.y + napaka.height <= 480, JSON.stringify({ napaka, glava }));
  });

  test('zapis razdeliš in drugi del popraviš', async (t) => {
    const a = await zacni(t);
    await a.dan(['11:00', 'Vzdrževalna dela'], ['14:00', 'Konec dela', 'Dan']);
    await odpriZapis(a, '11:00–14:00');
    await a.tapni('Razdeli ob …');
    await a.vpisi('Ura delitve', '1230');
    await a.okno().last().getByText('11:00–12:30 in 12:30–14:00.').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    await odpriZapis(a, '12:30–14:00');
    await a.izberi('Nadzor izvajalcev');
    await a.stran.getByLabel('Izredno').check();
    await a.stran.getByLabel('Opomba').fill('menjava črpalke');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['11:00 Vzdrževalna dela', '12:30 Nadzor izvajalcev izredno menjava črpalke', '→ 14:00']);
  });

  test('»Razdeli« upošteva popravke v obrazcu; preklic delitve jih pusti v njem', async (t) => {
    const a = await zacni(t);
    await a.dan(['11:00', 'Vzdrževalna dela'], ['14:00', 'Konec dela'], ['15:00', 'Dan']);
    await odpriZapis(a, '11:00–14:00');
    await a.vpisi('Začetek (prihod)', '1030');
    await a.vpisi('Konec (odhod)', '1430');
    await a.izberi('Tehnične rešitve');
    await a.tapni('Razdeli ob …');
    assert.ok((await a.vrstice()).some((v) => v.startsWith('Tehnične rešitve, 10:30–14:30.')));
    await a.vpisi('Ura delitve', '900');
    await a.okno().last().getByText('Ura mora biti po 10:30 in najpozneje ob 14:29.').waitFor();
    await a.dotakni(a.okno().last().getByRole('button', { name: 'Prekliči' }));
    assert.deepEqual([await a.okno().count(), await vrednost(a, 'Začetek (prihod)')], [1, '10:30']);
    await a.tapni('Razdeli ob …');
    await a.vpisi('Ura delitve', '1045');
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['10:30 Tehnične rešitve', '10:45 Tehnične rešitve', '→ 14:30']);
  });

  test('razdeliš lahko tudi tekoči zapis', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['9:00', PODROBNOSTI, 'Razdeli ob …']);
    await a.vpisi('Ura delitve', '815');
    await a.okno().last().getByText('7:00–8:15 in od 8:15.').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:15 Planiranje', '…']);
    assert.equal(await a.sporocilo(), 'Razdeljen zapis Planiranje ob 8:15');
  });

  test('dodan zapis sredi drugega ga razdeli, in to prej pove', async (t) => {
    const a = await zacni(t);
    await a.dan(['11:00', 'Vzdrževalna dela'], ['14:00', 'Konec dela', 'Dan', 'Dodaj zapis']);
    await a.vpisi('Začetek', '1200');
    await a.vpisi('Konec', '1220');
    await a.izberi('Odmor');
    await a.okno().getByText('Vzdrževalna dela: 11:00–12:00 in 12:20–14:00, prej 11:00–14:00.').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['11:00 Vzdrževalna dela', '12:00 odmor', '12:20 Vzdrževalna dela', '→ 14:00']);
  });

  test('v nočno izmeno dodan zapis po polnoči dobi pravi datum', async (t) => {
    const a = await zacni(t, '2026-12-30 22:00');
    await a.dan(['22:00', 'Nadzor izvajalcev'], ['2026-12-31 6:00', 'Konec dela', 'Dan', 'Dodaj zapis']);
    await a.vpisi('Začetek', '130');
    await a.vpisi('Konec', '200');
    await a.izberi('Odmor');
    await a.okno().getByText('četrtek, 31. 12. 2026, 30 min').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['22:00 Nadzor izvajalcev', '1:30 odmor', '2:00 Nadzor izvajalcev', '→ 6:00']);
  });

  for (const [dan, zapisi] of [
    ['Sreda, 30. 12.', ['6:00 Planiranje', '→ 7:00', '22:00 Nadzor izvajalcev', '→ 6:00']],
    ['Četrtek, 31. 12.', ['22:00 Nadzor izvajalcev', '6:00 Planiranje', '→ 7:00']],
  ]) {
    test(`dodan zapis ob uri, ko se nočna izmena konča, je lahko pred njo ali po njej; izbereš »${dan}«`, async (t) => {
      const a = await zacni(t, '2026-12-30 22:00');
      await a.dan(['22:00', 'Nadzor izvajalcev'], ['2026-12-31 6:00', 'Konec dela'], ['9:00', 'Dan', 'Dodaj zapis']);
      await a.vpisi('Začetek', '600');
      await a.vpisi('Konec', '700');
      await a.izberi('Planiranje');
      await a.tapni('Shrani');
      await a.okno().getByText('Kateri dan?').waitFor();
      await a.tapni(dan);
      await a.okno().getByText(`${dan.toLowerCase()} 2026, 1 h`).waitFor();
      await a.tapni('Shrani');
      await a.zaprtoOkno();
      assert.deepEqual(await a.zapisi(), zapisi);
    });
  }

  test('pozabljen zapis dodaš tudi na dan brez prihoda', async (t) => {
    const a = await zacni(t, '2026-12-31 7:00');
    await a.tapni('Dan', 'Prejšnji dan', 'Prejšnji dan', 'Dodaj zapis');
    await a.vpisi('Začetek', '2015');
    await a.vpisi('Konec', '2100');
    await a.izberi('Vzdrževalna dela');
    await a.okno().getByText('torek, 29. 12. 2026, 45 min').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['20:15 Vzdrževalna dela', '→ 21:00']);
  });

  for (const [napis, trajanje] of [['Pred premikom ure', '4 h 30 min'], ['Po premiku ure', '5 h 30 min']]) {
    test(`ura, ki je v noči premika dvakrat, zahteva izbiro: »${napis}«`, async (t) => {
      const a = await zacni(t, '2026-10-24 22:00 +02:00');
      await a.dan(['22:00 +02:00', 'Nadzor izvajalcev'], ['2026-10-25 6:00', 'Drži', 'Konec dela', 'Dan']);
      await odpriZapis(a, 'Nadzor izvajalcev');
      await a.vpisi('Konec (odhod)', '230');
      await a.okno().getByText('To noč je bila ta ura dvakrat. Katera velja?').waitFor();
      await a.tapni(napis);
      await a.okno().getByText(`sobota, 24. 10. 2026, ${trajanje}`).waitFor();
      await a.dotakni(a.okno().getByRole('button', { name: 'Prekliči' }));
      await odpriZapis(a, 'Nadzor izvajalcev');
      await a.tapni('Razdeli ob …');
      await a.vpisi('Ura delitve', '230');
      await a.tapni(napis, 'Potrdi');
      await a.zaprtoOkno();
      assert.ok((await a.vrstice('.zapis >> nth=0')).includes(trajanje));
    });
  }

  test('popravek dneva, zabeleženega v tujini, velja po uri tistega kraja', async () => {
    const okolje = await pripraviOkolje({ timezoneId: 'America/New_York' });
    try {
      let a = await odpriAplikacijo(okolje.kontekst, okolje.naslov, '2026-12-30 9:00 -05:00');
      await a.dan(['9:00 -05:00', 'Nadzor izvajalcev'], ['12:00 -05:00', 'Konec dela']);
      await okolje.zapriBrskalnik();
      await okolje.odpriBrskalnik({ timezoneId: 'Europe/Ljubljana' });
      a = await odpriAplikacijo(okolje.kontekst, okolje.naslov, '2026-12-31 7:00');
      await a.tapni('Dan', 'Prejšnji dan', 'Dodaj zapis');
      await a.vpisi('Začetek', '1000');
      await a.vpisi('Konec', '1030');
      await a.izberi('Odmor');
      await a.tapni('Shrani');
      await a.zaprtoOkno();
      assert.deepEqual((await a.vrstice('.zapisi')).filter((v) => v.includes('–')), ['9:00–10:00', '10:00–10:30', '10:30–12:00']);
      assert.deepEqual(a.napake, []);
    } finally { await okolje.pospravi(); }
  });
});

describe('pozabljen dotik', { timeout: 120_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();
  const pozabljen = async (t) => { const a = await zacni(t); await a.dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['12:00']); return a; };
  /** Včeraj ob 15h začet zapis, danes ob 7h še vedno teče. */
  const cezNoc = async (t) => { const a = await zacni(t, '2026-12-30 14:00'); await a.dan(['14:00', 'Planiranje'], ['15:00', 'Sestanek'], ['2026-12-31 7:00']); return a; };

  test('po štirih urah vpraša in ne predlaga ure; »Drži« vprašanje odstrani', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['11:59']);
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('12:00');
    assert.ok((await a.vrstice('#tekoci')).includes('Brez dotika že 4 h. Ali drži?'));
    await a.tapni('Drži');
    await a.gumb('Začel sem prej').waitFor();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '…']);
    await a.ob('15:59');
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('16:00');
    assert.equal(await a.gumb('Drži').count(), 1);
  });

  test('po 12 urah od prihoda vpraša tudi ob rednih dotikih', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['10:30', 'Sestanek'], ['14:00', 'Planiranje'], ['17:30', 'Sestanek'], ['18:59']);
    assert.equal(await a.gumb('Drži').count(), 0);
    await a.ob('19:00');
    assert.ok((await a.vrstice('#tekoci')).includes('Od prihoda že 12 h. Ali drži?'));
  });

  test('»Odšel sem ob …« konča prihod ob vpisani uri', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Odšel sem ob …');
    assert.equal(await vrednost(a, 'Ura odhoda'), '', 'aplikacija ure ne ugiba');
    await a.vpisi('Ura odhoda', '1300');
    await a.okno().getByText('Ura mora biti po 8:00 in najpozneje ob 12:00.').waitFor();
    await a.stran.getByLabel('Ura odhoda').fill('');
    await a.vpisi('Ura odhoda', '930');
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '→ 9:30']);
    assert.equal(await a.sporocilo(), 'Odhod ob 9:30');
  });

  test('»Drugo delo od …« konča zapis in nadaljuje z drugim', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Drugo delo od …', 'Shrani');
    await a.okno().getByText('Vpiši uro med 0:00 in 23:59, na primer 15:05.').waitFor();
    assert.equal(await a.okno().getByRole('group', { name: 'Kaj sem delal od takrat do zdaj' }).count(), 1);
    assert.equal(await a.okno().getByText('Ne vem, pusti nezabeleženo').count(), 0, 'tekoči čas ne more biti nezabeležen');
    await a.vpisi('Od ure', '915');
    await a.okno().getByText('Sestanek: 8:00–9:15.').waitFor();
    await a.tapni('Shrani');
    await a.okno().getByText('Izberi, kaj si delal od takrat.').waitFor();
    await a.izberi('Tehnične rešitve');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '9:15 Tehnične rešitve', '…']);
    assert.equal(await a.gumb('Drži').count(), 0);
  });

  test('razlaga vpisane ure dejavnosti pod prstom ne premakne', async (t) => {
    const a = await cezNoc(t);
    await a.stran.setViewportSize({ width: 407, height: 480 }); // odprta tipkovnica
    await a.tapni('Drugo delo od …');
    const mesto = async () => Math.round((await a.stran.getByRole('radio', { name: 'Sestanek', exact: true }).boundingBox()).y);
    const prej = await mesto();
    await a.vpisi('Od ure', '1600');
    await a.okno().getByText('Sestanek: 15:00–16:00.').waitFor();
    assert.equal(await mesto(), prej);
  });

  test('čez noč pozabljen zapis: nov dotik ne čaka, vprašanje z datumom ostane, »Nadaljuj« tudi', async (t) => {
    const a = await cezNoc(t);
    assert.equal(await a.cas(), '16 h, od 15:00 (30. 12.)');
    await a.tapni('Nadzor izvajalcev');
    assert.deepEqual(await a.vrstice('#prehod'), ['Ali drži? 15:00–7:00 (30. 12.)', 'Sestanek', 'Nadaljuj', 'Sestanek']);
    await a.tapni('Ali drži? Sestanek, 15:00–7:00 (30. 12.)');
    assert.deepEqual((await a.vrstice()).slice(0, 2), ['Sestanek, 15:00–7:00 (30. 12.)', 'Zapis traja 16 h. Ali drži?']);
    await a.tapni('Odšel sem ob …');
    await a.vpisi('Ura odhoda', '1545');
    await a.okno().getByText('sreda, 30. 12. 2026', { exact: true }).waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '→ 15:45', '7:00 Nadzor izvajalcev', '…']);
  });

  test('dotik iste dejavnosti, medtem ko aplikacija sprašuje, začne nov zapis', async (t) => {
    const a = await cezNoc(t);
    await a.tapni('Sestanek');
    assert.equal(await a.okno().count(), 0);
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '7:00 Sestanek', '…']);
    assert.equal(await a.gumb(/^Ali drži/).count(), 1);
  });

  test('»Začel sem prej« zjutraj vprašanja o pozabljenem zapisu ne skrije', async (t) => {
    const a = await cezNoc(t);
    await a.dan(['7:05', 'Planiranje', 'Začel sem prej', /^5 min/]);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '7:00 Planiranje', '…']);
    assert.equal(await a.gumb('Ali drži? Sestanek, 15:00–7:00 (30. 12.)').count(), 1);
  });

  test('odgovor za končan zapis: »Drži« vprašanje odstrani', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Planiranje', /^Ali drži/, 'Drži');
    await a.zaprtoOkno();
    assert.equal(await a.gumb(/^Ali drži/).count(), 0);
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '12:00 Planiranje', '…']);
  });

  test('odgovor za končan zapis: odhod po njegovem koncu ni mogoč', async (t) => {
    const a = await pozabljen(t);
    await a.dan(['12:00', 'Planiranje'], ['12:30', /^Ali drži/, 'Odšel sem ob …']);
    await a.vpisi('Ura odhoda', '1215');
    await a.tapni('Potrdi');
    await a.okno().getByText('Ura mora biti po 8:00 in najpozneje ob 12:00.').waitFor();
  });

  test('odgovor za končan zapis: lahko poveš, da ne veš, in čas ostane nezabeležen', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Planiranje', /^Ali drži/, 'Začel sem drugo delo ob …');
    assert.equal(await a.okno().getByRole('group', { name: 'Kaj sem delal od takrat do 12:00' }).count(), 1);
    await a.vpisi('Od ure', '900');
    await a.izberi('Ne vem, pusti nezabeleženo');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '9:00 prazno', '12:00 Planiranje', '…']);
  });

  test('na zaslonu Dan dotik takega zapisa odpre vprašanje; »Popravi zapis« odpre obrazec, shranitev pa je odgovor', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['12:00', 'Konec dela', 'Dan']);
    await odpriZapis(a, 'Planiranje');
    assert.deepEqual(await a.vrstice(), ['Planiranje, 7:00–12:00', 'Zapis traja 5 h. Ali drži?', 'Drži', 'Odšel sem ob …', 'Začel sem drugo delo ob …', 'Popravi zapis', 'Odgovorim pozneje']);
    await a.tapni('Odgovorim pozneje');
    await a.zaprtoOkno();
    await a.stran.getByText('čaka na potrditev').waitFor();
    await odpriZapis(a, 'Planiranje');
    await a.tapni('Popravi zapis');
    await a.okno().getByText('Zapis traja 5 h. Popravi zapis ali ga shrani, če drži.').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.equal(await a.stran.getByText('čaka na potrditev').count(), 0);
  });

  test('z odprto tipkovnico je vidno vse, kar bo vpisana ura spremenila', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['9:30', 'Odmor'], ['10:00', 'Sestanek'], ['10:05', 'Začel sem prej']);
    await a.stran.setViewportSize({ width: 407, height: 480 }); // tipkovnica vzame spodnji del zaslona
    await a.vpisi('Ob točni uri', '900');
    const razlaga = a.okno().locator('.izid');
    await razlaga.getByText('Izbriše: Odmor, 9:30–10:00.').waitFor();
    const zadnja = razlaga.getByText('Planiranje: 7:00–9:00, prej 7:00–9:30.');
    const r = await zadnja.boundingBox();
    assert.ok(r.y + r.height <= 480, `zadnja vrstica se konča pri ${r.y + r.height}`);
  });

  test('okno, odprto že nekaj časa, sprejme tudi uro, ki je medtem minila', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Drugo delo od …');
    await a.ob('12:30');
    await a.vpisi('Od ure', '1220');
    await a.izberi('Nadzor izvajalcev');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '8:00 Sestanek', '12:20 Nadzor izvajalcev', '…']);
  });

  test('odgovor za končan zapis: drugo delo se mora začeti pred njegovim koncem', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Planiranje', /^Ali drži/, 'Začel sem drugo delo ob …');
    await a.vpisi('Od ure', '1200');
    await a.okno().getByText('Ura mora biti po 8:00 in najpozneje ob 11:59.').waitFor();
  });

  test('»Razdeli ob …« v obrazcu ne potrdi dela, ki je ostal čez noč', async (t) => {
    const a = await cezNoc(t);
    await a.tapni('Planiranje', /^Ali drži/, 'Popravi zapis', 'Razdeli ob …');
    await a.vpisi('Ura delitve', '1545');
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '15:45 Sestanek', '7:00 Planiranje', '…']);
    assert.equal(await a.gumb('Ali drži? Sestanek, 15:45–7:00 (30. 12.)').count(), 1);
  });

  test('»Nov zapis od zdaj« v obrazcu vprašanja o predolgem zapisu ne odgovori', async (t) => {
    const a = await cezNoc(t);
    await a.tapni('Dan');
    await odpriZapis(a, 'Sestanek');
    await a.tapni('Popravi zapis', 'Nov zapis od zdaj', 'Prekliči', 'Zdaj');
    assert.deepEqual(await a.zapisi(), ['14:00 Planiranje', '15:00 Sestanek', '7:00 Sestanek', '…']);
    assert.equal(await a.gumb('Ali drži? Sestanek, 15:00–7:00 (30. 12.)').count(), 1);
  });

  test('obrazec ali »Začel sem prej«, pozabljen čez noč: shrani se, vprašanje pa ostane', async (t) => {
    const a = await zacni(t, '2026-12-30 15:00');
    await a.dan(['15:00', 'Sestanek'], ['15:05', 'Dodaj projekt, stroj ali opombo']);
    await a.stran.getByLabel('Opomba').fill('zapisnik');
    await a.dan(['2026-12-31 7:00', 'Shrani']);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['15:00 Sestanek zapisnik', '…']);
    assert.ok((await a.vrstice('#tekoci')).includes('Brez dotika že 16 h. Ali drži?'));

    await a.dan(['2026-12-31 7:00', 'Drži'], ['7:05', 'Začel sem prej'], ['2027-01-01 6:00', /^5 min/]);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['14:55 Sestanek zapisnik', '…']);
    assert.ok((await a.vrstice('#tekoci')).includes('Brez dotika že 23 h. Ali drži?'));
  });

  test('tekoči zapis, o katerem aplikacija sprašuje, na zaslonu Dan odpre isto vprašanje', async (t) => {
    const a = await pozabljen(t);
    await a.tapni('Dan');
    await odpriZapis(a, 'Sestanek');
    assert.deepEqual((await a.vrstice()).slice(0, 3), ['Sestanek, od 8:00', 'Brez dotika že 4 h. Ali drži?', 'Drži']);
  });
});
