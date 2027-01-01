import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { stevno, dnevov, zapisov, casi, opisNapake, imeOdseka, podrobnosti } from '../js/besedila.js';
import { Napaka } from '../js/prisotnost.js';
import { LJ, u } from './pomoc.js';

describe('slovenska števna oblika', () => {
  for (const [n, zapis] of [[1, '1 zapis'], [2, '2 zapisa'], [3, '3 zapisi'], [4, '4 zapisi'], [5, '5 zapisov'], [0, '0 zapisov'], [11, '11 zapisov'], [101, '101 zapis'], [102, '102 zapisa'], [214, '214 zapisov']])
    test(zapis, () => assert.equal(zapisov(n), zapis));
  for (const [n, zapis] of [[1, '1 dan'], [2, '2 dneva'], [3, '3 dni'], [7, '7 dni'], [101, '101 dan']])
    test(zapis, () => assert.equal(dnevov(n), zapis));
  test('splošna oblika', () => assert.equal(stevno(2, ['ura', 'uri', 'ure', 'ur']), '2 uri'));
});

describe('opisi', () => {
  const stanje = { dejavnosti: [{ id: 'sest', ime: 'Sestanek' }], predmeti: [{ id: 3, ime: 'Stroj A' }] };
  const odsek = { vrsta: 'delo', dejavnost: 'sest', izredno: true, predam: true, predmet: 3, opomba: 'x' };
  test('obdobje ima stični pomišljaj', () => assert.equal(casi(u('6:55'), u('15:05'), LJ), '6:55–15:05'));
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

describe('opisNapake: vsaka napaka pove, kaj narediti', () => {
  test('znane napake imajo svoje besedilo', () => {
    const kode = ['URA_NAZAJ', 'PRIHODNOST', 'VRSTNI_RED', 'PREKRIVANJE', 'PREMIK', 'TEKOCI', 'PRAZNO', 'NI_PRISOTNOSTI', 'NI_ODSEKA', 'NI_RAZVELJAVITVE', 'NEVELJAVNO', 'SHRAMBA',
      'KOPIJA_NEBERLJIVA', 'KOPIJA_TUJA', 'KOPIJA_NOVEJSA', 'KOPIJA_POKVARJENA', 'oblika', 'ni-ure'];
    const besedila = kode.map((koda) => opisNapake({ koda, podatki: { zadnji: u('15:05'), meja: u('14:00'), razlog: 'r', vzrok: 'v' } }, LJ));
    assert.equal(new Set(besedila).size, kode.length, 'besedila se ne smejo ponavljati');
    for (const b of besedila) assert.match(b, /^[A-ZČŠŽ].*[.!]$/);
  });
  test('uro pokaže, kadar je znana', () => {
    assert.match(opisNapake(new Napaka('URA_NAZAJ', { zadnji: u('15:05') }), LJ), /15:05/);
    assert.match(opisNapake(new Napaka('PREKRIVANJE', { meja: u('14:00') }), LJ), /14:00/);
  });
  test('nepričakovana napaka ostane vidna', () => assert.match(opisNapake(new TypeError('x je y'), LJ), /x je y/));
});
