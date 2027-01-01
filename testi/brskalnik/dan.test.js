// Pregled dneva in popravki za nazaj.
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { odpriAplikacijo, prizgiTelefon } from './okolje.js';

let telefon;
let kontekst;
let a;
async function zacni(cas) {
  kontekst = await telefon.novTelefon();
  a = await odpriAplikacijo(kontekst, telefon.streznik.naslov, cas);
}
async function dan(...dogodki) {
  for (const [ura, ...gumbi] of dogodki) { await a.ob(ura); await a.tapni(...gumbi); }
}
/** Seznam zapisov na zaslonu: '7:10–8:00 Planiranje 50 min' */
const seznam = async () => (await a.stran.locator('.zapisi li').allInnerTexts()).map((v) => v.replace(/\s+/g, ' ').trim());
const odpriZapis = (besedilo) => a.stran.locator('.zapis', { hasText: besedilo }).first().tap();

/** Običajen dan; konča se na zaslonu Dan. */
async function obicajenDan() {
  await zacni('2026-12-30 6:55');
  await dan(['6:55', 'Administracija in e-pošta'], ['7:10', 'Planiranje'], ['8:00', 'Vzdrževalna dela', 'Izredno'], ['9:42', 'Sestanek'],
    ['10:30', 'Odmor'], ['11:00', 'Vzdrževalna dela'], ['14:00', 'Nabava in ponudbe'], ['15:05', 'Konec dela', 'Dan']);
}

describe('pregled dneva', { timeout: 120_000 }, () => {
  before(async () => { telefon = await prizgiTelefon(); });
  after(async () => { await telefon.pospravi(); });
  afterEach(async () => { const { napake } = a; await kontekst.close(); assert.deepEqual(napake, []); });

  test('ure po dejavnostih, delež in koliko je izrednega', async () => {
    await obicajenDan();
    assert.deepEqual(await a.tabela('.vsote'), [['Prisotnost', '8:10', ''], ['Delo', '7:40', ''], ['od tega izredno', '1:42', '22 %'], ['Odmor', '0:30', '']]);
    assert.deepEqual(await a.tabela('.dejavnosti'), [
      ['Vzdrževalna dela', '1:42', '4:42', '61 %'], ['Nabava in ponudbe', '–', '1:05', '14 %'], ['Planiranje', '–', '0:50', '11 %'],
      ['Sestanek', '–', '0:48', '10 %'], ['Administracija in e-pošta', '–', '0:15', '3 %'],
    ]);
    assert.deepEqual(await seznam(), [
      '6:55–7:10 Administracija in e-pošta 15 min', '7:10–8:00 Planiranje 50 min', '8:00–9:42 Vzdrževalna dela izredno 1 h 42 min', '9:42–10:30 Sestanek 48 min',
      '10:30–11:00 Odmor 30 min', '11:00–14:00 Vzdrževalna dela 3 h', '14:00–15:05 Nabava in ponudbe 1 h 5 min',
    ]);
  });

  test('časovnica pokaže vse odseke v pravem razmerju', async () => {
    await obicajenDan();
    const odseki = await a.stran.locator('.trak .odsek').evaluateAll((e) => e.map((o) => [o.className.replace('odsek', '').trim(), Math.round(parseFloat(o.style.width) * 4.9)]));
    assert.deepEqual(odseki, [['', 15], ['', 50], ['izredno', 102], ['', 48], ['odmor', 30], ['', 180], ['', 65]], 'širina je sorazmerna z minutami (490 min = 100 %)');
    assert.deepEqual(await a.stran.locator('.trak .ure span').allInnerTexts(), ['8', '10', '12', '14']);
    assert.deepEqual(await a.stran.locator('.legenda li').allInnerTexts(), ['načrtovano', 'izredno', 'odmor']);
  });

  test('izbrisan čas ostane viden kot nezabeležen; z dotikom ga zapolniš', async () => {
    await obicajenDan();
    await odpriZapis('Planiranje');
    await a.tapni('Izbriši zapis', 'Izbriši');
    await a.zaprtoOkno();
    assert.ok((await seznam()).includes('7:10–8:00 Nezabeleženo 50 min'));
    assert.deepEqual((await a.tabela('.vsote')).filter(([ime]) => ['Prisotnost', 'Delo', 'Nezabeleženo'].includes(ime)), [['Prisotnost', '8:10', ''], ['Delo', '6:50', ''], ['Nezabeleženo', '0:50', '']]);

    await odpriZapis('Nezabeleženo');
    assert.deepEqual([await a.stran.getByLabel('Začetek').inputValue(), await a.stran.getByLabel('Konec').inputValue()], ['7:10', '8:00']);
    await a.tapni('Shrani');
    await a.okno().getByText('Izberi dejavnost.').waitFor();
    await a.izberi('Tehnične rešitve');
    await a.stran.getByLabel('Lahko predam').check();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.ok((await seznam()).includes('7:10–8:00 Tehnične rešitve lahko predam 50 min'));
    assert.deepEqual((await a.tabela('.vsote')).at(-2), ['od tega lahko predam', '0:50', '11 %']);
  });

  test('popravek začetka premakne mejo s sosedom in to prej pove', async () => {
    await obicajenDan();
    await a.ob('2026-12-31 7:00');
    await a.tapni('Prejšnji dan');
    await odpriZapis('Sestanek');
    await a.vpisi('Začetek', '930');
    await a.okno().getByText('Vzdrževalna dela bo 8:00–9:30, prej 8:00–9:42.').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.ok((await seznam()).includes('8:00–9:30 Vzdrževalna dela izredno 1 h 30 min'));
    assert.ok((await seznam()).includes('9:30–10:30 Sestanek 1 h'));
    assert.equal(await a.stran.locator('.datum').innerText(), 'sreda, 30. 12. 2026', 'ostane na istem dnevu');
  });

  test('popravek, ki bi prekril drug zapis, najprej vpraša', async () => {
    await obicajenDan();
    const prej = await a.zapisi();
    await odpriZapis('Sestanek');
    await a.vpisi('Konec', '1110');
    await a.okno().getByText('Izbriše: Odmor, 10:30–11:00.').waitFor();
    await a.tapni('Shrani');
    await a.okno().last().getByText('Odmor, 10:30–11:00', { exact: true }).waitFor();
    await a.okno().last().getByRole('button', { name: 'Prekliči' }).tap();
    assert.deepEqual(await a.zapisi(), prej);
    await a.okno().first().getByRole('button', { name: 'Shrani' }).tap();
    await a.tapni('Izbriši in popravi');
    await a.zaprtoOkno();
    assert.deepEqual((await seznam()).slice(3, 5), ['9:42–11:10 Sestanek 1 h 28 min', '11:10–14:00 Vzdrževalna dela 2 h 50 min']);
  });

  test('prekrivanje z drugim prihodom zavrne in pove skrajno uro', async () => {
    await zacni('2026-12-30 7:00');
    await dan(['7:00', 'Planiranje'], ['10:00', 'Konec dela'], ['20:15', 'Vzdrževalna dela', 'Izredno'], ['21:00', 'Konec dela', 'Dan']);
    assert.deepEqual(await a.stran.locator('#dan p.tiho').allInnerTexts(), ['Prihod 7:00, odhod 10:00', 'Prihod 20:15, odhod 21:00']);
    assert.deepEqual((await a.tabela('.vsote'))[0], ['Prisotnost', '3:45', ''], 'čas med prihodoma ni prisotnost');
    await odpriZapis('Vzdrževalna dela');
    await a.vpisi('Začetek (prihod)', '930');
    await a.okno().getByText('Zapis bi segel v drug prihod–odhod. Skrajna mogoča ura je 10:00.').waitFor();
    await a.tapni('Shrani');
    assert.equal(await a.okno().count(), 1, 'okno ostane odprto');
  });

  test('zapis razdeliš in drugi del popraviš', async () => {
    await obicajenDan();
    await odpriZapis('11:00–14:00');
    await a.tapni('Razdeli ob …');
    await a.vpisi('Ura delitve', '1230');
    await a.okno().last().getByText('11:00–12:30 in 12:30–14:00.').waitFor();
    await a.tapni('Potrdi');
    await a.zaprtoOkno();
    await odpriZapis('12:30–14:00');
    await a.izberi('Nadzor izvajalcev');
    await a.stran.getByLabel('Izredno').check();
    await a.stran.getByLabel('Opomba').fill('menjava črpalke');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual((await seznam()).slice(5, 7), ['11:00–12:30 Vzdrževalna dela 1 h 30 min', '12:30–14:00 Nadzor izvajalcev izredno, menjava črpalke 1 h 30 min']);
  });

  test('pozabljen zapis dodaš tudi na dan brez prihoda', async () => {
    await zacni('2026-12-31 7:00');
    await a.tapni('Dan', 'Prejšnji dan', 'Prejšnji dan');
    assert.match(await a.stran.locator('#dan').innerText(), /Ta dan ni zapisov\./);
    await a.tapni('Dodaj zapis');
    await a.vpisi('Začetek', '2015');
    await a.vpisi('Konec', '2100');
    await a.izberi('Vzdrževalna dela');
    await a.okno().getByText('torek, 29. 12. 2026, 45\u00A0min').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await seznam(), ['20:15–21:00 Vzdrževalna dela 45 min']);
    assert.deepEqual(await a.zapisi(), ['20:15 Vzdrževalna dela', '→ 21:00']);
  });

  test('dodan zapis sredi drugega ga razdeli, in to prej pove', async () => {
    await obicajenDan();
    await a.tapni('Dodaj zapis');
    await a.vpisi('Začetek', '1200');
    await a.vpisi('Konec', '1220');
    await a.izberi('Odmor');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual((await seznam()).slice(5, 8), ['11:00–12:00 Vzdrževalna dela 1 h', '12:00–12:20 Odmor 20 min', '12:20–14:00 Vzdrževalna dela 1 h 40 min']);
    assert.equal((await a.tabela('.vsote'))[0][1], '8:10', 'prisotnost se ne spremeni');
  });

  test('cel prihod–odhod izbrišeš po vprašanju in ga lahko vrneš', async () => {
    await obicajenDan();
    await a.tapni('Izbriši cel prihod–odhod');
    await a.okno().getByText('6:55–15:05, 7 zapisov. Ta čas ne bo več štel v prisotnost.').waitFor();
    await a.tapni('Izbriši');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), []);
    await a.tapni('Zdaj', 'Razveljavi');
    assert.equal((await a.zapisi()).length, 8);
  });

  test('nočna izmena 22–6 v celoti spada k dnevu prihoda', async () => {
    await zacni('2026-12-30 22:00');
    await dan(['22:00', 'Nadzor izvajalcev'], ['2026-12-31 1:30', 'Odmor'], ['2:15', 'Vzdrževalna dela', 'Izredno'], ['6:00', 'Konec dela', 'Dan']);
    assert.match(await a.stran.locator('#dan').innerText(), /Ta dan ni zapisov\./, 'odhod ob 6h ne naredi zapisov na novem dnevu');
    await a.tapni('Prejšnji dan');
    assert.deepEqual(await a.tabela('.vsote'), [['Prisotnost', '8:00', ''], ['Delo', '7:15', ''], ['od tega izredno', '3:45', '52 %'], ['Odmor', '0:45', '']]);
    assert.deepEqual(await seznam(), ['22:00–1:30 Nadzor izvajalcev 3 h 30 min', 'Po polnoči, četrtek, 31. 12. 2026', '1:30–2:15 Odmor 45 min', '2:15–6:00 Vzdrževalna dela izredno 3 h 45 min']);
  });

  test('nočna izmena ob premiku ure traja 7 oziroma 9 ur', async () => {
    await zacni('2026-03-28 22:00');
    await dan(['22:00', 'Nadzor izvajalcev'], ['2026-03-29 6:00 +02:00', 'Konec dela', 'Dan', 'Prejšnji dan']);
    assert.equal((await a.tabela('.vsote'))[0][1], '7:00');
    await a.tapni('Zdaj');
    await dan(['2026-10-24 22:00 +02:00', 'Nadzor izvajalcev'], ['2026-10-25 6:00', 'Konec dela', 'Dan', 'Prejšnji dan']);
    assert.equal((await a.tabela('.vsote'))[0][1], '9:00');
  });

  test('ura, ki je v noči premika dvakrat, zahteva izbiro', async () => {
    await zacni('2026-10-24 22:00 +02:00');
    await dan(['22:00 +02:00', 'Nadzor izvajalcev'], ['2026-10-25 6:00', 'Konec dela', 'Dan', 'Prejšnji dan']);
    await odpriZapis('Nadzor izvajalcev');
    await a.tapni('Razdeli ob …');
    await a.vpisi('Ura delitve', '230');
    await a.tapni('Po premiku ure', 'Potrdi');
    await a.zaprtoOkno();
    assert.deepEqual(await seznam(), ['22:00–2:30 Nadzor izvajalcev 5 h 30 min', 'Po polnoči, nedelja, 25. 10. 2026', '2:30–6:00 Nadzor izvajalcev 3 h 30 min']);
  });

  test('tekoči zapis je v pregledu do tega trenutka', async () => {
    await zacni('2026-12-30 7:00');
    await dan(['7:00', 'Planiranje'], ['8:15', 'Dan']);
    assert.deepEqual(await seznam(), ['od 7:00 Planiranje 1 h 15 min']);
    await a.ob('8:45');
    assert.equal((await a.tabela('.vsote'))[0][1], '1:45');
  });

  test('zapis, ki čaka na potrditev, je označen; shranitev ga potrdi', async () => {
    await zacni('2026-12-30 7:00');
    await dan(['7:00', 'Planiranje'], ['12:00', 'Konec dela', 'Dan']);
    assert.deepEqual(await seznam(), ['7:00–12:00 Planiranje čaka na potrditev 5 h']);
    await odpriZapis('Planiranje');
    await a.okno().getByText('Zapis traja 5\u00A0h brez vmesnega dotika.').waitFor();
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await seznam(), ['7:00–12:00 Planiranje 5 h']);
  });

  test('po dnevih se premikaš s puščicama ali koledarjem, v prihodnost ne moreš', async () => {
    await obicajenDan();
    const datum = () => a.stran.locator('.datum').innerText();
    assert.deepEqual([await datum(), await a.gumb('Naslednji dan').isDisabled()], ['sreda, 30. 12. 2026', true]);
    await a.tapni('Prejšnji dan');
    assert.deepEqual([await datum(), await a.gumb('Naslednji dan').isDisabled()], ['torek, 29. 12. 2026', false]);
    const izberiDatum = (d) => a.stran.locator('.izbira-dne input').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, d);
    await izberiDatum('2026-11-02');
    assert.equal(await datum(), 'ponedeljek, 2. 11. 2026');
    await izberiDatum('2027-05-01');
    assert.equal(await datum(), 'ponedeljek, 2. 11. 2026', 'datum v prihodnosti nima učinka');
    await a.tapni('Dan');
    await a.tapni('Zdaj', 'Dan');
    assert.equal(await datum(), 'sreda, 30. 12. 2026', 'zavihek se vedno odpre na današnjem dnevu');
  });

  test('nazaj pelje na Zdaj, v oknu pa samo zapre okno', async () => {
    await obicajenDan();
    await a.tapni('Kopija');
    await a.stran.goBack();
    assert.ok(await a.stran.locator('#zdaj').isVisible());
    await a.tapni('Dan');
    const prej = await a.zapisi();
    await odpriZapis('Sestanek');
    await a.izberi('Planiranje');
    await a.stran.keyboard.press('Escape'); // na telefonu gesta nazaj
    await a.zaprtoOkno();
    assert.ok(await a.stran.locator('#dan').isVisible());
    assert.deepEqual(await a.zapisi(), prej);
  });
});
