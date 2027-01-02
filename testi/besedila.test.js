import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dnevov, zapisov, casi, kdaj, opisNapake, opisSpremembe, kajVelja, katera, opisZapisa, imeOdseka, podrobnosti, posledice, zakajVprasamo } from '../js/besedila.js';
import { Napaka, dodaj, izbrisi, konecDela, potrdi, preklopi, uredi, vprasanje } from '../js/prisotnost.js';
import { LJ, ODMOR, delo, u } from './pomoc.js';

const P = '\u00A0'; // presledek, ki se ne lomi

const dotiki = (...seznam) => seznam.reduce((ps, [ura, kaj]) => (kaj ? preklopi(ps, kaj === 'odmor' ? ODMOR : delo(kaj), u(ura), LJ) : konecDela(ps, u(ura))), []);
const IMENA = [['sest', 'Sestanek'], ['plan', 'Planiranje'], ['vzdr', 'Vzdrževalna dela']].map(([id, ime]) => ({ id, ime }));

describe('slovenska števna oblika', () => {
  for (const [n, zapis] of [[1, '1 zapis'], [2, '2 zapisa'], [3, '3 zapisi'], [4, '4 zapisi'], [5, '5 zapisov'], [0, '0 zapisov'], [11, '11 zapisov'], [101, '101 zapis'], [102, '102 zapisa'], [214, '214 zapisov']])
    test(zapis, () => assert.equal(zapisov(n), zapis));
  for (const [n, zapis] of [[1, '1 dan'], [2, '2 dneva'], [3, '3 dni'], [7, '7 dni'], [101, '101 dan']])
    test(zapis, () => assert.equal(dnevov(n), zapis));
});

describe('opisi', () => {
  const stanje = { dejavnosti: [{ id: 'sest', ime: 'Sestanek' }], predmeti: [{ id: 3, ime: 'Stroj A' }] };
  const odsek = { vrsta: 'delo', dejavnost: 'sest', izredno: true, predam: true, predmet: 3, opomba: 'x' };
  test('obdobje ima stični pomišljaj; tekoče nima konca', () => {
    assert.equal(casi(u('6:55'), u('15:05'), LJ), '6:55–15:05');
    assert.equal(casi(u('6:55'), null, LJ), 'od 6:55');
  });
  test('opis zapisa pove, kaj in kdaj', () => {
    const s = { prisotnosti: dotiki(['15:00', 'sest'], ['+1 7:00', 'plan']), dejavnosti: IMENA };
    const [sestanek, planiranje] = s.prisotnosti[0].odseki;
    assert.equal(opisZapisa(s, sestanek.id, u('+1 7:10')), `Sestanek, 15:00–7:00 (31.${P}12.)`);
    assert.equal(opisZapisa(s, planiranje.id, u('+1 7:10')), 'Planiranje, od 7:00');
  });
  test('datum se pripiše samo, kadar ni današnji', () => {
    assert.equal(kdaj(u('6:55'), null, u('23:59'), LJ), 'od 6:55');
    assert.equal(kdaj(u('6:55'), u('7:10'), u('+1 0:00'), LJ), `6:55–7:10 (31.${P}12.)`);
  });
  test('zapis, dolg vsaj 24 ur, pove trajanje: 6:55–7:00 bi bralo kot pet minut', () => {
    assert.equal(kdaj(u('6:55'), u('+1 6:54'), u('+3 8:00'), LJ), `6:55–6:54 (31.${P}12.)`);
    assert.equal(kdaj(u('6:55'), u('+3 7:00'), u('+3 8:00'), LJ), `72${P}h 5${P}min, od 6:55 (31.${P}12.)`);
  });
  test('sporočilo po popravku velja za popravljeni zapis, tudi če je medtem že končan', () => {
    const tece = { prisotnosti: dotiki(['7:00', 'plan'], ['8:00', 'sest']), dejavnosti: IMENA };
    const { id } = tece.prisotnosti[0].odseki[1];
    assert.equal(kajVelja(tece, id), 'Sestanek od 8:00');
    assert.equal(kajVelja({ ...tece, prisotnosti: konecDela(tece.prisotnosti, u('9:30')) }, id), 'Sestanek 8:00–9:30');
  });
  test('vrstica ob »Razveljavi« in »Ponovi«', () => {
    assert.equal(opisSpremembe({ ponovi: false, opis: 'Sestanek od 7:00' }), 'Sestanek od 7:00');
    assert.equal(opisSpremembe({ ponovi: true, opis: 'Sestanek od 7:00' }), 'Razveljavljeno: Sestanek od 7:00');
  });
  test('ime odseka', () => {
    assert.equal(imeOdseka(stanje, odsek), 'Sestanek');
    assert.equal(imeOdseka(stanje, { vrsta: 'odmor' }), 'Odmor');
    assert.equal(imeOdseka(stanje, { vrsta: 'prazno' }), 'Nezabeleženo');
  });
  test('podrobnosti naštejejo samo, kar je izpolnjeno', () => {
    assert.equal(podrobnosti(stanje, odsek), 'izredno, lahko predam, Stroj A, x');
    assert.equal(podrobnosti(stanje, { ...odsek, izredno: false, predam: false, predmet: null, opomba: '' }), '');
  });
});

describe('zakajVprasamo: vprašanje o zapisu pove razlog z resničnimi številkami', () => {
  const zakaj = (ps, zdaj) => zakajVprasamo(ps, vprasanje(ps, u(zdaj)).odsekId, u(zdaj));
  test('tekoči zapis brez dotika šteje od zadnje potrditve', () => {
    const ps = dotiki(['8:00', 'sest']);
    assert.equal(zakaj(ps, '12:05'), `Brez dotika že 4${P}h 5${P}min.`);
    assert.equal(zakaj(potrdi(ps, ps[0].odseki[0].id, u('12:05')), '16:30'), `Brez dotika že 4${P}h 25${P}min.`);
  });
  test('tekoči zapis po 12 urah od prihoda', () => {
    assert.equal(zakaj(dotiki(['7:00', 'plan'], ['10:30', 'sest'], ['14:00', 'plan'], ['17:30', 'sest']), '19:10'), `Od prihoda že 12${P}h 10${P}min.`);
  });
  test('končan zapis, ki je trajal vsaj 4 ure', () => {
    assert.equal(zakaj(dotiki(['7:00', 'plan'], ['11:00', 'sest']), '11:01'), `Zapis traja 4${P}h.`);
  });
  test('krajši zapis, ki se je končal po 12 urah od prihoda', () => {
    assert.equal(zakaj(dotiki(['7:00', 'plan'], ['10:30', 'sest'], ['14:00', 'plan'], ['17:30', 'sest'], ['19:10', null]), '19:11'), `Zapis se konča 12${P}h 10${P}min po prihodu.`);
  });
});

describe('katera: vprašanje, kadar vpisana ura ni enolična', () => {
  const OKTOBER = Date.UTC(2026, 9, 25, 0, 30) / 60000; // nedelja, 25. 10. 2026, prvič 2:30
  test('v noči premika ure', () => {
    assert.deepEqual(katera([OKTOBER, OKTOBER + 60], LJ), { vprasanje: 'To noč je bila ta ura dvakrat. Katera velja?', napisi: ['Pred premikom ure', 'Po premiku ure'] });
  });
  test('ista ura na dveh ali več dnevih', () => {
    assert.deepEqual(katera([u('6:00'), u('+1 6:00')], LJ), { vprasanje: 'Kateri dan?', napisi: [`Četrtek, 31.${P}12.`, `Petek, 1.${P}1.`] });
    assert.equal(katera([u('-1 6:00'), u('6:00'), u('+1 6:00')], LJ).napisi.length, 3);
  });
  test('na dveh dnevih, na enem od njih dvakrat', () => {
    assert.deepEqual(katera([OKTOBER - 1440, OKTOBER, OKTOBER + 60], LJ).napisi,
      [`Sobota, 24.${P}10.`, `Nedelja, 25.${P}10., pred premikom ure`, `Nedelja, 25.${P}10., po premiku ure`]);
  });
});

describe('posledice: kaj bo popravek naredil z drugimi zapisi', () => {
  const ps = dotiki(['8:00', 'vzdr'], ['9:42', 'sest'], ['10:30', 'odmor'], ['11:00', 'vzdr']);
  const id = (ura) => ps[0].odseki.find((o) => o.zacetek === u(ura)).id;
  const opis = (potem, brezId) => posledice({ prisotnosti: ps, dejavnosti: IMENA }, potem, u('14:00'), LJ, brezId).map((v) => `${v.izbris ? '! ' : ''}${v.besedilo}`);
  test('našteje izbrisane in spremenjene, urejanega pa ne', () => {
    const potem = uredi(ps, id('9:42'), { od: u('9:30'), do: u('11:10') }, u('14:00'));
    assert.deepEqual(opis(potem, id('9:42')), ['! Izbriše: Odmor, 10:30–11:00.', 'Vzdrževalna dela: 8:00–9:30, prej 8:00–9:42.', 'Vzdrževalna dela: od 11:10, prej od 11:00.']);
    assert.ok(opis(potem).includes('Sestanek: 9:30–11:10, prej 9:42–10:30.'));
  });
  test('zapis, ki ga dodani razdeli, ostane na obeh straneh', () => {
    assert.deepEqual(opis(dodaj(ps, ODMOR, u('8:30'), u('8:45'), u('14:00'), LJ)), ['Vzdrževalna dela: 8:00–8:30 in 8:45–9:42, prej 8:00–9:42.']);
    assert.deepEqual(opis(dodaj(ps, ODMOR, u('12:00'), u('12:20'), u('14:00'), LJ)), ['Vzdrževalna dela: 11:00–12:00 in od 12:20, prej od 11:00.']);
    assert.deepEqual(opis(dodaj(ps, delo('vzdr'), u('9:00'), u('9:42'), u('14:00'), LJ)), ['Vzdrževalna dela: 8:00–9:00, prej 8:00–9:42.'], 'dodani zapis z isto dejavnostjo ni ostanek starega');
  });
  test('čas, ki zaradi popravka ostane prazen, našteje; že prej praznega pa ne', () => {
    const potem = uredi(ps, id('8:00'), { do: u('8:30') }, u('14:00'));
    assert.deepEqual(opis(potem, id('8:00')), ['Nezabeleženo: 8:30–9:42.']);
    const prazen = { prisotnosti: izbrisi(ps, id('9:42')), dejavnosti: IMENA };
    const besedila = (novi) => posledice(prazen, novi, u('14:00'), LJ).map((v) => v.besedilo);
    assert.deepEqual(besedila(uredi(prazen.prisotnosti, id('8:00'), { od: u('7:55') }, u('14:00'))), ['Vzdrževalna dela: 7:55–9:42, prej 8:00–9:42.']);
    assert.deepEqual(besedila(uredi(prazen.prisotnosti, id('8:00'), { do: u('8:30') }, u('14:00'))), ['Vzdrževalna dela: 8:00–8:30, prej 8:00–9:42.', 'Nezabeleženo: 8:30–10:30.']);
    assert.deepEqual(besedila(dodaj(prazen.prisotnosti, delo('plan'), u('9:50'), u('10:00'), u('14:00'), LJ)), [], 'krajši ostanek praznega ni novost');
  });
  test('obdobje, dolgo vsaj 24 ur, pove trajanje in datum', () => {
    const vikend = dotiki(['14:30', 'vzdr'], ['+3 16:05', 'plan']);
    const potem = uredi(vikend, vikend[0].odseki[0].id, { do: u('16:00') }, u('+3 16:10'));
    assert.deepEqual(posledice({ prisotnosti: vikend, dejavnosti: IMENA }, potem, u('+3 16:10'), LJ).map((v) => v.besedilo), [
      `Vzdrževalna dela: 14:30–16:00, prej 73${P}h 35${P}min, od 14:30 (31.${P}12.).`,
      `Nezabeleženo: 72${P}h 5${P}min, od 16:00 (31.${P}12.).`,
    ]);
  });
  test('brez vpliva na druge ni vrstic', () => assert.deepEqual(opis(dodaj(ps, ODMOR, u('7:00'), u('7:30'), u('14:00'), LJ)), []));
});

describe('opisNapake: vsaka napaka pove, kaj narediti', () => {
  test('znane napake imajo svoje besedilo', () => {
    const kode = ['URA_NAZAJ', 'PRIHODNOST', 'VRSTNI_RED', 'PREKRIVANJE', 'PREMIK', 'TEKOCI', 'PRAZNO', 'NI_PRISOTNOSTI', 'NI_ODSEKA', 'NI_RAZVELJAVITVE', 'NEVELJAVNO', 'SHRAMBA',
      'KOPIJA_NEBERLJIVA', 'KOPIJA_TUJA', 'KOPIJA_NOVEJSA', 'KOPIJA_POKVARJENA', 'oblika', 'ni-ure', 'izven'];
    const besedila = kode.map((koda) => opisNapake({ koda, podatki: { zadnji: u('15:05'), meja: u('14:00'), od: u('8:00'), do: u('12:00'), razlog: 'r', vzrok: 'v' } }, LJ));
    assert.equal(new Set(besedila).size, kode.length, 'besedila se ne smejo ponavljati');
    for (const b of besedila) assert.match(b, /^[A-ZČŠŽ].*[.!]$/);
  });
  test('uro pokaže, kadar je znana', () => {
    assert.match(opisNapake(new Napaka('URA_NAZAJ', { zadnji: u('15:05') }), LJ), /\(31\.\u00A012\. ob 15:05\)/, 'z datumom, ker je ura telefona lahko napačna za cel dan');
    assert.match(opisNapake(new Napaka('PREKRIVANJE', { meja: u('14:00') }), LJ), /14:00/);
    assert.equal(opisNapake({ koda: 'izven', podatki: { od: u('8:00'), do: u('12:00') } }, LJ), 'Ura mora biti po 8:00 in najpozneje ob 12:00.');
  });
  test('ura 24:00 in druge nemogoče povedo, kaj je mogoče', () => {
    assert.equal(opisNapake({ koda: 'oblika' }, LJ), 'Vpiši uro med 0:00 in 23:59, na primer 15:05.');
  });
  test('poln telefon ima svojo razlago', () => {
    assert.match(opisNapake(new Napaka('SHRAMBA', { vzrok: 'QuotaExceededError' }), LJ), /zmanjkalo prostora/);
    assert.match(opisNapake(new Napaka('SHRAMBA', { vzrok: 'TimeoutError' }), LJ), /TimeoutError/);
  });
  test('nepričakovana napaka ostane vidna in pove, kaj narediti', () => {
    assert.equal(opisNapake(new TypeError('x je y'), LJ), 'Nepričakovana napaka (x je y). Zapri aplikacijo in jo znova odpri.');
  });
  test('zavrnjena kopija pove, kaj narediti', () => {
    const kopija = (koda) => opisNapake(new Napaka(koda, { razlog: 'r' }), LJ);
    assert.match(kopija('KOPIJA_NEBERLJIVA'), /Izberi drugo/);
    assert.match(kopija('KOPIJA_TUJA'), /Izberi drugo/);
    assert.match(kopija('KOPIJA_POKVARJENA'), /Poskusi s starejšo/);
    assert.match(kopija('KOPIJA_NOVEJSA'), /»Posodobi«/);
  });
});
