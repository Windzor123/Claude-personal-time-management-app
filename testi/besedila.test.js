import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dnevov, zapisov, casi, kdaj, opisNapake, opisSpremembe, opisZapisa, imeOdseka, podrobnosti, posledice, zakajVprasamo } from '../js/besedila.js';
import { Napaka, dodaj, konecDela, potrdi, preklopi, uredi, vprasanje } from '../js/prisotnost.js';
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
    assert.equal(zakaj(dotiki(['7:00', 'plan'], ['11:00', 'sest']), '11:01'), `Zapis traja 4${P}h brez vmesnega dotika.`);
  });
  test('krajši zapis, ki se je končal po 12 urah od prihoda', () => {
    assert.equal(zakaj(dotiki(['7:00', 'plan'], ['10:30', 'sest'], ['14:00', 'plan'], ['17:30', 'sest'], ['19:10', null]), '19:11'), `Zapis se konča 12${P}h 10${P}min po prihodu.`);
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
    assert.match(opisNapake(new Napaka('URA_NAZAJ', { zadnji: u('15:05') }), LJ), /15:05/);
    assert.match(opisNapake(new Napaka('PREKRIVANJE', { meja: u('14:00') }), LJ), /14:00/);
    assert.equal(opisNapake({ koda: 'izven', podatki: { od: u('8:00'), do: u('12:00') } }, LJ), 'Ura mora biti med 8:00 in 12:00.');
  });
  test('poln telefon ima svojo razlago', () => {
    assert.match(opisNapake(new Napaka('SHRAMBA', { vzrok: 'QuotaExceededError' }), LJ), /zmanjkalo prostora/);
    assert.match(opisNapake(new Napaka('SHRAMBA', { vzrok: 'TimeoutError' }), LJ), /TimeoutError/);
  });
  test('nepričakovana napaka ostane vidna', () => assert.match(opisNapake(new TypeError('x je y'), LJ), /x je y/));
});
