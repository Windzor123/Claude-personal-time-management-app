import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { izdelajKopijo, preberiKopijo } from '../js/kopija.js';
import { preklopi, konecDela, izbrisi } from '../js/prisotnost.js';
import { LJ, u, delo, ODMOR, napaka } from './pomoc.js';

const dejavnosti = [{ id: 'vzdr', ime: 'Vzdrževalna dela', skrita: false }, { id: 'sest', ime: 'Sestanek', skrita: true }];
const predmeti = [{ id: 1, ime: 'Stroj A', skrit: false }, { id: 2, ime: 'Čistilna žaga »Š«; 2. del', skrit: true }];
function stanje() {
  let ps = preklopi([], delo('vzdr', { izredno: true, predam: true, predmet: 2, opomba: 'Žarnica, »đ«\nnova vrstica' }), u('7:00'), LJ);
  ps = preklopi(ps, ODMOR, u('9:00'), LJ);
  ps = preklopi(ps, delo('sest'), u('9:30'), LJ);
  ps = konecDela(ps, u('10:00'));
  ps = izbrisi(ps, ps[0].odseki[2].id);
  ps = preklopi(ps, delo('vzdr'), u('20:00'), LJ);
  return { prisotnosti: ps, dejavnosti, predmeti };
}
const KDAJ = Date.parse('2026-12-31T21:15:30Z');

describe('varnostna kopija', () => {
  test('uvoz vrne natanko enake podatke', () => {
    const { izdelana, ...podatki } = preberiKopijo(izdelajKopijo(stanje(), KDAJ));
    assert.deepEqual(podatki, stanje());
    assert.equal(izdelana, '2026-12-31T21:15:30.000Z');
  });
  test('prenese tudi prazno zbirko', () => {
    const prazno = { prisotnosti: [], dejavnosti, predmeti: [] };
    const { izdelana, ...podatki } = preberiKopijo(izdelajKopijo(prazno, KDAJ));
    assert.deepEqual(podatki, prazno);
  });
  test('zmoti je ne oznaka BOM na začetku, ki jo doda kak urejevalnik', () => {
    assert.deepEqual(preberiKopijo(`\uFEFF${izdelajKopijo(stanje(), KDAJ)}`).prisotnosti, stanje().prisotnosti);
  });
  test('zavrne, česar ne razume', () => {
    assert.throws(() => preberiKopijo('to ni kopija'), napaka('KOPIJA_NEBERLJIVA'));
    assert.throws(() => preberiKopijo(''), napaka('KOPIJA_NEBERLJIVA'));
    assert.throws(() => preberiKopijo(izdelajKopijo(stanje(), KDAJ).slice(0, 400)), napaka('KOPIJA_NEBERLJIVA'));
    for (const tuja of ['[]', 'null', '7', '{}', '{"aplikacija":"nekaj-drugega","oblika":1}']) assert.throws(() => preberiKopijo(tuja), napaka('KOPIJA_TUJA'));
  });
  const spremenjena = (f) => { const k = JSON.parse(izdelajKopijo(stanje(), KDAJ)); f(k); return JSON.stringify(k); };
  test('zavrne kopijo iz novejše različice', () => {
    assert.throws(() => preberiKopijo(spremenjena((k) => { k.oblika = 2; })), napaka('KOPIJA_NOVEJSA'));
  });
  for (const [opis, f] of [
    ['manjkajoč seznam', (k) => { delete k.prisotnosti; }],
    ['prekrivanje', (k) => { k.prisotnosti[1].odseki[0].zacetek = k.prisotnosti[0].konec - 1; }],
    ['neobstoječa dejavnost', (k) => { k.prisotnosti[0].odseki[0].dejavnost = 'ni-je'; }],
    ['neobstoječ projekt ali stroj', (k) => { k.prisotnosti[0].odseki[0].predmet = 99; }],
    ['dejavnost brez imena', (k) => { k.dejavnosti[0].ime = ''; }],
    ['dejavnost s praznim id-jem', (k) => { k.dejavnosti[1].id = ''; }],
    ['dejavnost s številom za id', (k) => { k.dejavnosti[1].id = 7; }],
    ['projekt ali stroj z id-jem 0', (k) => { k.predmeti[0].id = 0; }],
    ['projekt ali stroj z necelim id-jem', (k) => { k.predmeti[0].id = 1.5; }],
    ['podvojena dejavnost', (k) => { k.dejavnosti[1].id = 'vzdr'; }],
    ['podvojen predmet', (k) => { k.predmeti[1].id = 1; }],
    ['neznana oblika', (k) => { k.oblika = 'a'; }],
  ]) test(`zavrne pokvarjeno: ${opis}`, () => assert.throws(() => preberiKopijo(spremenjena(f)), napaka('KOPIJA_POKVARJENA')));
  test('neznanih polj ne prenese v podatke', () => {
    const k = preberiKopijo(spremenjena((x) => { x.prisotnosti[0].tuje = 1; x.prisotnosti[0].odseki[0].tuje = 1; x.dejavnosti[0].tuje = 1; x.tuje = 1; }));
    const { izdelana, ...podatki } = k;
    assert.deepEqual(podatki, stanje());
  });
});
