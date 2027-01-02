// Zaslon »Dan«: pregled, premikanje po dnevih in posledice popravkov.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { zaPreizkuse } from './okolje.js';

/** Seznam zapisov na zaslonu: '7:10–8:00 Planiranje 50 min' */
const seznam = async (a) => (await a.stran.locator('.zapisi li').allInnerTexts()).map((v) => v.replace(/\s+/g, ' ').trim());
const odpriZapis = (a, besedilo) => a.dotakni(a.stran.locator('.zapis', { hasText: besedilo }).first());
const datum = async (a) => (await a.stran.locator('.datum').innerText()).replaceAll('\u00A0', ' ');

describe('pregled dneva', { timeout: 180_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();

  /** Običajen dan; konča se na zaslonu Dan. */
  async function obicajenDan(t, nastavitve) {
    const a = await zacni(t, '2026-12-30 6:55', nastavitve);
    await a.dan(['6:55', 'Administracija in e-pošta'], ['7:10', 'Planiranje'], ['8:00', 'Vzdrževalna dela', 'Izredno'], ['9:42', 'Sestanek'],
      ['10:30', 'Odmor'], ['11:00', 'Vzdrževalna dela'], ['14:00', 'Nabava in ponudbe'], ['15:05', 'Konec dela', 'Dan']);
    return a;
  }

  test('ure po dejavnostih, delež in koliko je izrednega', async (t) => {
    const a = await obicajenDan(t);
    assert.deepEqual(await a.tabela('.vsote'), [['Prisotnost', '8:10', ''], ['Delo', '7:40', ''], ['od tega izredno', '1:42', '22 %'], ['Odmor', '0:30', '']]);
    assert.deepEqual(await a.tabela('.dejavnosti'), [
      ['Vzdrževalna dela', '1:42', '4:42', '61 %'], ['Nabava in ponudbe', '–', '1:05', '14 %'], ['Planiranje', '–', '0:50', '11 %'],
      ['Sestanek', '–', '0:48', '10 %'], ['Administracija in e-pošta', '–', '0:15', '3 %'],
    ]);
    const dolzine = await a.stran.locator('.stolpec div').evaluateAll((vrstice) => vrstice.map((v) => [...v.children].map((i) => `${i.className || 'načrtovano'} ${Math.round(parseFloat(i.style.width))}`)));
    assert.deepEqual(dolzine, [['načrtovano 64', 'izredno 36'], ['načrtovano 23'], ['načrtovano 18'], ['načrtovano 17'], ['načrtovano 5']], 'dolžina stolpca glede na najdaljšega');
    assert.deepEqual(await seznam(a), [
      '6:55–7:10 Administracija in e-pošta 15 min', '7:10–8:00 Planiranje 50 min', '8:00–9:42 Vzdrževalna dela izredno 1 h 42 min', '9:42–10:30 Sestanek 48 min',
      '10:30–11:00 Odmor 30 min', '11:00–14:00 Vzdrževalna dela 3 h', '14:00–15:05 Nabava in ponudbe 1 h 5 min',
    ]);
  });

  test('časovnica pokaže vse odseke na pravem mestu in v pravem razmerju', async (t) => {
    const a = await obicajenDan(t);
    const minute = (niz) => Math.round(parseFloat(niz) * 4.9); // 490 min = 100 %
    const odseki = await a.stran.locator('.trak .odsek').evaluateAll((e) => e.map((o) => [o.className.replace('odsek', '').trim(), o.style.left, o.style.width]));
    assert.deepEqual(odseki.map(([vrsta, od, sirina]) => [vrsta, minute(od), minute(sirina)]), [
      ['', 0, 15], ['', 15, 50], ['izredno', 65, 102], ['', 167, 48], ['odmor', 215, 30], ['', 245, 180], ['', 425, 65]]);
    const ure = await a.stran.locator('.trak .ure span').evaluateAll((e) => e.map((o) => [o.textContent, o.style.left]));
    assert.deepEqual(ure.map(([ura, mesto]) => [ura, minute(mesto)]), [['8', 65], ['10', 185], ['12', 305], ['14', 425]]);
    assert.deepEqual(await a.stran.locator('.legenda li').allInnerTexts(), ['načrtovano', 'izredno', 'odmor']);
    assert.equal(await a.stran.getByRole('img').getAttribute('aria-label'), 'Časovnica od 6:55 do 15:05; podrobnosti so v seznamu zapisov.');
  });

  test('tudi dveminutni zapis se na časovnici vidi in ga sosedje ne prekrijejo', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['10:00', 'Vzdrževalna dela', 'Izredno'], ['10:02', 'Planiranje'], ['15:00', 'Drži', 'Konec dela', 'Dan']);
    const vidno = await a.stran.locator('.trak .odsek').evaluateAll((e) => e.map((o) => {
      const r = o.getBoundingClientRect();
      let vidnih = 0;
      for (let x = r.left + 0.5; x < r.right; x += 1) if (document.elementFromPoint(x, r.top + r.height / 2) === o) vidnih += 1;
      return vidnih;
    }));
    assert.equal(vidno.length, 3);
    assert.ok(vidno.every((n) => n >= 2), `vidnih točk: ${vidno}`);
  });

  test('izbrisan čas ostane viden kot nezabeležen; z dotikom ga zapolniš', async (t) => {
    const a = await obicajenDan(t);
    await odpriZapis(a, 'Planiranje');
    await a.tapni('Izbriši zapis');
    assert.deepEqual((await a.vrstice()).slice(0, 3), ['Izbrišem zapis?', 'Planiranje, 7:10–8:00.', 'Ta čas bo ostal nezabeležen.']);
    await a.tapni('Izbriši');
    await a.zaprtoOkno();
    assert.ok((await seznam(a)).includes('7:10–8:00 Nezabeleženo 50 min'));
    assert.deepEqual((await a.tabela('.vsote')).filter(([ime]) => ['Prisotnost', 'Delo', 'Nezabeleženo'].includes(ime)), [['Prisotnost', '8:10', ''], ['Delo', '6:50', ''], ['Nezabeleženo', '0:50', '']]);

    await odpriZapis(a, 'Nezabeleženo');
    assert.deepEqual([await a.stran.getByLabel('Začetek').inputValue(), await a.stran.getByLabel('Konec').inputValue()], ['7:10', '8:00']);
    await a.tapni('Shrani');
    await a.okno().getByText('Izberi dejavnost.').waitFor();
    await a.izberi('Tehnične rešitve');
    await a.stran.getByLabel('Lahko predam').check();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.ok((await seznam(a)).includes('7:10–8:00 Tehnične rešitve lahko predam 50 min'));
    assert.deepEqual((await a.tabela('.vsote')).at(-2), ['od tega lahko predam', '0:50', '11 %']);
  });

  test('odhod med dvema zapisoma vpišeš za nazaj: vmes ostane nezabeleženo, »Od … do … nisem bil v službi« pa naredi dva prihoda', async (t) => {
    // ob 15:05 domov brez »Konec dela«, ob 18:20 klic
    const a = await zacni(t, '2026-12-30 6:55');
    await a.dan(['6:55', 'Planiranje'], ['10:30', 'Sestanek'], ['14:30', 'Administracija in e-pošta'], ['18:20', 'Vzdrževalna dela', 'Izredno'], ['19:30', 'Konec dela', 'Dan']);
    assert.deepEqual((await a.tabela('.vsote'))[0], ['Prisotnost', '12:35', '']);
    await odpriZapis(a, 'Administracija');
    await a.vpisi('Konec', '1505');
    await a.okno().getByText('Nezabeleženo: 15:05–18:20.').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    await odpriZapis(a, 'Nezabeleženo');
    await a.tapni(/^Od .* nisem bil v službi$/);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '10:30 Sestanek', '14:30 Administracija in e-pošta', '→ 15:05', '18:20 Vzdrževalna dela izredno', '→ 19:30']);
    assert.deepEqual((await a.tabela('.vsote')).slice(0, 2), [['Prisotnost', '9:20', ''], ['Delo', '9:20', '']]);
    assert.equal((await a.vrstice('#dan .sprememba'))[0], 'Odhod ob 15:05, prihod ob 18:20');
    await a.tapni('Razveljavi');
    assert.ok((await seznam(a)).includes('15:05–18:20 Nezabeleženo 3 h 15 min'));
  });

  test('»Od … do … nisem bil v službi« na robu premakne prihod ali odhod, sicer dan izprazni', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['9:00', 'Nadzor izvajalcev'], ['10:00', 'Konec dela', 'Dan']);
    const nisemBil = async (ime) => {
      await odpriZapis(a, ime);
      await a.tapni('Izbriši zapis', 'Izbriši');
      await a.zaprtoOkno();
      await odpriZapis(a, 'Nezabeleženo');
      await a.tapni(/^Od .* nisem bil v službi$/);
      await a.zaprtoOkno();
      return (await a.vrstice('#dan .sprememba'))[0];
    };
    assert.equal(await nisemBil('Planiranje'), 'Prihod ob 8:00');
    assert.equal(await nisemBil('Nadzor izvajalcev'), 'Odhod ob 9:00');
    assert.deepEqual(await a.zapisi(), ['8:00 Sestanek', '→ 9:00']);
    assert.equal(await nisemBil('Sestanek'), 'Izbrisan prihod–odhod 8:00–9:00');
    assert.deepEqual(await a.zapisi(), []);
  });

  test('razlaga vpisanih ur obrazca ne premakne, da dotik ne izbere napačne dejavnosti', async (t) => {
    const a = await obicajenDan(t);
    await a.tapni('Dodaj zapis');
    const mesto = async () => Math.round((await a.stran.getByRole('radio', { name: 'Tehnične rešitve', exact: true }).boundingBox()).y);
    const prej = await mesto();
    await a.vpisi('Začetek', '1000');
    await a.vpisi('Konec', '1015');
    await a.okno().getByText('Sestanek: 9:42–10:00 in 10:15–10:30, prej 9:42–10:30.').waitFor();
    assert.equal(await mesto(), prej);
  });

  test('popravek začetka premakne mejo s sosedom in to prej pove', async (t) => {
    const a = await obicajenDan(t);
    await a.dan(['2026-12-31 7:00', 'Prejšnji dan']);
    await odpriZapis(a, 'Sestanek');
    await a.vpisi('Začetek', '930');
    await a.okno().getByText('Vzdrževalna dela: 8:00–9:30, prej 8:00–9:42.').waitFor();
    assert.ok(!(await a.vrstice()).some((v) => v.startsWith('Sestanek:')), 'urejanega zapisa med posledicami ne našteva');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.ok((await seznam(a)).includes('8:00–9:30 Vzdrževalna dela izredno 1 h 30 min'));
    assert.ok((await seznam(a)).includes('9:30–10:30 Sestanek 1 h'));
    assert.equal(await datum(a), 'sreda, 30. 12. 2026', 'ostane na istem dnevu');
  });

  test('popravek, ki bi prekril drug zapis, najprej vpraša', async (t) => {
    const a = await obicajenDan(t);
    const prej = await a.zapisi();
    await odpriZapis(a, 'Sestanek');
    await a.vpisi('Konec', '1110');
    await a.okno().getByText('Izbriše: Odmor, 10:30–11:00.').waitFor();
    await a.tapni('Shrani');
    await a.okno().last().getByText('Odmor, 10:30–11:00', { exact: true }).waitFor();
    await a.dotakni(a.okno().last().getByRole('button', { name: 'Prekliči' }));
    assert.deepEqual(await a.zapisi(), prej);
    await a.tapni('Shrani', 'Izbriši in shrani');
    await a.zaprtoOkno();
    assert.deepEqual((await seznam(a)).slice(3, 5), ['9:42–11:10 Sestanek 1 h 28 min', '11:10–14:00 Vzdrževalna dela 2 h 50 min']);
  });

  test('prekrivanje z drugim prihodom zavrne in pove skrajno uro', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['10:00', 'Konec dela'], ['20:15', 'Vzdrževalna dela', 'Izredno'], ['21:00', 'Konec dela', 'Dan']);
    assert.deepEqual(await a.stran.locator('#dan p.tiho').allInnerTexts(), ['Prihod 7:00, odhod 10:00', 'Prihod 20:15, odhod 21:00']);
    assert.deepEqual((await a.tabela('.vsote'))[0], ['Prisotnost', '3:45', ''], 'čas med prihodoma ni prisotnost');
    await odpriZapis(a, 'Vzdrževalna dela');
    await a.vpisi('Začetek (prihod)', '930');
    await a.okno().getByText('Zapis bi segel v drug prihod–odhod. Skrajna mogoča ura je 10:00.').waitFor();
    await a.tapni('Shrani');
    assert.equal(await a.okno().count(), 1, 'okno ostane odprto');
  });

  test('po popravku lahko na istem zaslonu razveljaviš; ob vrnitvi na zavihek tega ni več', async (t) => {
    const a = await obicajenDan(t);
    const vrstica = a.stran.locator('#dan .sprememba');
    assert.equal(await vrstica.count(), 0, '»Konec dela« je bil na zaslonu Zdaj');
    await odpriZapis(a, 'Sestanek');
    await a.izberi('Planiranje');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.vrstice('#dan .sprememba'), ['Popravljen zapis Planiranje, 9:42–10:30', 'Razveljavi']);
    const [v, m] = await Promise.all([vrstica.boundingBox(), a.stran.locator('main').boundingBox()]);
    assert.ok(Math.abs(v.y + v.height - (m.y + m.height)) < 1, 'vrstica je vedno na dnu zaslona');
    await a.tapni('Razveljavi');
    assert.ok((await seznam(a)).includes('9:42–10:30 Sestanek 48 min'));
    assert.deepEqual(await a.vrstice('#dan .sprememba'), ['Razveljavljeno: Popravljen zapis Planiranje, 9:42–10:30', 'Ponovi']);
    await a.tapni('Zdaj', 'Dan');
    assert.equal(await vrstica.count(), 0);
  });

  test('cel prihod–odhod izbrišeš po vprašanju in ga lahko vrneš', async (t) => {
    const a = await obicajenDan(t);
    await a.tapni('Izbriši cel prihod–odhod');
    await a.okno().getByText('6:55–15:05, 7 zapisov. Ta čas ne bo več štel v prisotnost.').waitFor();
    await a.tapni('Izbriši');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), []);
    const [besedilo, gumb] = await Promise.all([a.stran.getByText('Ta dan ni zapisov.').boundingBox(), a.gumb('Dodaj zapis').boundingBox()]);
    assert.ok(gumb.y - (besedilo.y + besedilo.height) >= 8, 'gumb se ne sme dotikati besedila');
    await a.tapni('Razveljavi');
    assert.equal((await a.zapisi()).length, 8);
  });

  test('izbris prihoda, ki še teče, pove, da se beleženje ustavi', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['8:15', 'Dan']);
    assert.deepEqual(await a.stran.locator('#dan p.tiho').allInnerTexts(), ['Prihod 7:00, odhoda še ni']);
    await a.tapni('Izbriši cel prihod–odhod');
    await a.okno().getByText('Od 7:00, 1 zapis. Ta čas ne bo več štel v prisotnost, beleženje pa se bo ustavilo.').waitFor();
    await a.tapni('Izbriši');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), []);
  });

  test('nočna izmena 22–6 v celoti spada k dnevu prihoda; ta dan je prikazan še po njej', async (t) => {
    const a = await zacni(t, '2026-12-30 22:00');
    await a.dan(['22:00', 'Nadzor izvajalcev'], ['2026-12-31 1:30', 'Odmor'], ['2:15', 'Vzdrževalna dela', 'Izredno'], ['6:00', 'Konec dela'], ['6:05', 'Dan']);
    assert.equal(await datum(a), 'sreda, 30. 12. 2026');
    assert.deepEqual(await a.tabela('.vsote'), [['Prisotnost', '8:00', ''], ['Delo', '7:15', ''], ['od tega izredno', '3:45', '52 %'], ['Odmor', '0:45', '']]);
    assert.deepEqual(await seznam(a), ['22:00–1:30 Nadzor izvajalcev 3 h 30 min', 'Po polnoči, četrtek, 31. 12. 2026', '1:30–2:15 Odmor 45 min', '2:15–6:00 Vzdrževalna dela izredno 3 h 45 min']);
    await a.tapni('Naslednji dan');
    assert.match(await a.stran.locator('#dan').innerText(), /Ta dan ni zapisov\./, 'odhod ob 6h ne naredi zapisov na novem dnevu');
    assert.equal(await a.gumb('Naslednji dan').isDisabled(), true);
  });

  test('po popravku ostane na prikazanem dnevu, čeprav bi se sicer odprl drug', async (t) => {
    const a = await zacni(t, '2026-12-30 14:00');
    await a.dan(['14:00', 'Planiranje'], ['15:00', 'Sestanek'], ['2026-12-31 7:00', 'Dan']);
    assert.equal(await datum(a), 'sreda, 30. 12. 2026');
    await odpriZapis(a, 'Sestanek');
    await a.tapni('Odšel sem ob …');
    await a.vpisi('Ura odhoda', '1545');
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    assert.equal(await datum(a), 'sreda, 30. 12. 2026');
    assert.deepEqual(await seznam(a), ['14:00–15:00 Planiranje 1 h', '15:00–15:45 Sestanek 45 min']);
    await a.tapni('Izbriši cel prihod–odhod', 'Izbriši');
    await a.zaprtoOkno();
    assert.equal(await datum(a), 'sreda, 30. 12. 2026', 'tudi ko je dan prazen, da lahko zapis dodaš na novo');
    await a.tapni('Zdaj', 'Dan');
    assert.equal(await datum(a), 'četrtek, 31. 12. 2026');
  });

  test('po dodajanju pokaže dan, h kateremu zapis spada: nočni izmeni podaljšan konec je njen', async (t) => {
    const a = await zacni(t, '2026-12-29 22:00');
    await a.dan(['22:00', 'Nadzor izvajalcev'], ['2026-12-30 1:00', 'Vzdrževalna dela'], ['4:00', 'Planiranje'], ['6:00', 'Konec dela'], ['15:00', 'Dan', 'Naslednji dan']);
    const dodaj = async (od, do_) => {
      await a.tapni('Dodaj zapis');
      await a.vpisi('Začetek', od);
      await a.vpisi('Konec', do_);
      await a.izberi('Sestanek');
      await a.tapni('Shrani');
      await a.zaprtoOkno();
      return datum(a);
    };
    assert.equal(await dodaj('700', '1000'), 'sreda, 30. 12. 2026');
    assert.equal(await dodaj('600', '700'), 'torek, 29. 12. 2026');
    assert.deepEqual((await seznam(a)).slice(-2), ['6:00–7:00 Sestanek 1 h', '7:00–10:00 Sestanek 3 h']);
  });

  test('popravljenemu zapisu sledi na drug dan, čeprav drugi ostanejo na prikazanem', async (t) => {
    const a = await zacni(t, '2026-12-30 0:10');
    await a.dan(['0:10', 'Vzdrževalna dela'], ['1:00', 'Konec dela'], ['6:55', 'Planiranje'], ['9:00', 'Konec dela', 'Dan']);
    await odpriZapis(a, 'Vzdrževalna dela');
    await a.vpisi('Začetek (prihod)', '2350');
    await a.okno().getByText('torek, 29. 12. 2026, 1 h 10 min').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.equal(await datum(a), 'torek, 29. 12. 2026');
    assert.deepEqual(await seznam(a), ['23:50–1:00 Vzdrževalna dela 1 h 10 min']);
  });

  test('če popravljeni zapis preide na drug dan, pokaže tega', async (t) => {
    const a = await zacni(t, '2026-12-30 15:00');
    await a.dan(['15:00', 'Sestanek'], ['2026-12-31 7:05', 'Dan']);
    await odpriZapis(a, 'Sestanek');
    await a.tapni('Popravi zapis');
    await a.vpisi('Začetek (prihod)', '700');
    await a.okno().getByText('četrtek, 31. 12. 2026, 5 min').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.equal(await datum(a), 'četrtek, 31. 12. 2026');
    assert.deepEqual(await seznam(a), ['od 7:00 Sestanek 5 min']);
  });

  test('odgovor »Drži« se na seznamu pozna takoj', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek'], ['12:00', 'Dan']);
    assert.equal(await a.stran.getByText('čaka na potrditev').count(), 1);
    await odpriZapis(a, 'Sestanek');
    await a.tapni('Drži');
    await a.zaprtoOkno();
    assert.equal(await a.stran.getByText('čaka na potrditev').count(), 0);
  });

  test('nočna izmena ob premiku ure traja 7 oziroma 9 ur', async (t) => {
    const a = await zacni(t, '2026-03-28 22:00');
    await a.dan(['22:00', 'Nadzor izvajalcev'], ['2026-03-29 6:00 +02:00', 'Konec dela', 'Dan']);
    assert.equal((await a.tabela('.vsote'))[0][1], '7:00');
    await a.tapni('Zdaj');
    await a.dan(['2026-10-24 22:00 +02:00', 'Nadzor izvajalcev'], ['2026-10-25 6:00', 'Konec dela', 'Dan']);
    assert.equal((await a.tabela('.vsote'))[0][1], '9:00');
  });

  test('tekoči zapis je v pregledu do tega trenutka', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje'], ['8:15', 'Dan']);
    assert.deepEqual(await seznam(a), ['od 7:00 Planiranje 1 h 15 min']);
    await a.ob('8:45');
    assert.equal((await a.tabela('.vsote'))[0][1], '1:45');
  });

  test('po dnevih se premikaš s puščicama ali koledarjem, v prihodnost ne moreš', async (t) => {
    const a = await obicajenDan(t);
    assert.deepEqual([await datum(a), await a.gumb('Naslednji dan').isDisabled()], ['sreda, 30. 12. 2026', true]);
    await a.tapni('Prejšnji dan');
    assert.deepEqual([await datum(a), await a.gumb('Naslednji dan').isDisabled()], ['torek, 29. 12. 2026', false]);

    const koledar = a.stran.locator('.izbira-dne input');
    await koledar.evaluate((e) => { e.showPicker = () => { window.odprt = [e.value, e.max]; }; });
    await a.dotakni(a.stran.locator('.datum'));
    assert.deepEqual(await a.stran.evaluate(() => window.odprt), ['2026-12-29', '2026-12-30'], 'koledar se odpre na izbranem dnevu, zadnji mogoč je današnji');
    const izberiDatum = (d) => koledar.evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, d);
    await izberiDatum('2026-11-02');
    assert.equal(await datum(a), 'ponedeljek, 2. 11. 2026');
    await izberiDatum('2027-05-01');
    assert.equal(await datum(a), 'ponedeljek, 2. 11. 2026', 'datum v prihodnosti nima učinka');
    await a.tapni('Zdaj', 'Dan');
    assert.equal(await datum(a), 'sreda, 30. 12. 2026', 'zavihek se vedno odpre na današnjem dnevu');
  });

  test('pregled, pozabljen na današnjem dnevu, zjutraj pokaže nov dan', async (t) => {
    const a = await obicajenDan(t);
    await a.tapni('Prejšnji dan', 'Naslednji dan');
    await a.ob('2026-12-31 7:00');
    assert.equal(await datum(a), 'četrtek, 31. 12. 2026');
  });

  test('nazaj pelje na Zdaj, v oknu pa samo zapre okno', async (t) => {
    const a = await obicajenDan(t);
    await a.tapni('Kopija');
    await a.stran.goBack();
    assert.ok(await a.stran.locator('#zdaj').isVisible());
    await a.tapni('Dan');
    await odpriZapis(a, 'Sestanek');
    await a.stran.keyboard.press('Escape'); // na telefonu gesta nazaj
    await a.zaprtoOkno();
    assert.ok(await a.stran.locator('#dan').isVisible());
  });

  test('na ozkem zaslonu ima ime dejavnosti dovolj prostora', async (t) => {
    const a = await obicajenDan(t, { viewport: { width: 320, height: 700 } });
    const sirine = await a.stran.locator('.zapis .kaj').evaluateAll((e) => e.map((k) => Math.round(k.getBoundingClientRect().width)));
    assert.ok(Math.min(...sirine) > 200, `širine: ${sirine}`);
  });
});
