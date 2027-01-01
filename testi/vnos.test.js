import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { razresiObdobje, razresiOdhod, oblikujUro, oblikujMedTipkanjem } from '../js/vnos.js';
import { LJ, DAN, m, u } from './pomoc.js';

/** Urejanje zapisa [od, do]; do = null pomeni tekočega. */
const uredi = (od, do_, vnos, zdaj) => {
  const staro = { od: u(od), do: do_ === null ? null : u(do_) };
  return razresiObdobje({ ...staro, ...vnos }, { blizu: staro.od, staroTrajanje: (staro.do ?? u(zdaj)) - staro.od, zdaj: u(zdaj) }, LJ);
};
const obdobje = (od, do_) => ({ od: u(od), do: do_ === null ? null : u(do_) });

describe('urejanje: vtipkana ura dobi pravi datum', () => {
  test('sprememba začetka ali konca na isti dan', () => {
    assert.deepEqual(uredi('8:00', '9:00', { od: '7:50' }, '12:00'), obdobje('7:50', '9:00'));
    assert.deepEqual(uredi('8:00', '9:00', { do: '930' }, '12:00'), obdobje('8:00', '9:30'));
  });
  test('premik zapisa z jutra na večer ostane na istem datumu', () => {
    assert.deepEqual(uredi('6:00', '7:00', { od: '19:00', do: '20:00' }, '21:00'), obdobje('19:00', '20:00'));
  });
  test('nočna izmena: začetek po polnoči je naslednji dan', () => {
    assert.deepEqual(uredi('22:00', '+1 6:00', { od: '0:30' }, '+1 7:00'), obdobje('+1 0:30', '+1 6:00'));
  });
  test('nočna izmena: konec pred polnočjo ostane na dan začetka', () => {
    assert.deepEqual(uredi('22:00', '+1 6:00', { do: '22:30' }, '+1 7:00'), obdobje('22:00', '22:30'));
  });
  test('zapis po polnoči: začetek pred polnočjo je prejšnji dan', () => {
    assert.deepEqual(uredi('+1 1:30', '+1 3:00', { od: '23:45' }, '+1 7:00'), obdobje('23:45', '+1 3:00'));
  });
  test('konec pred začetkom ni zapis čez noč, ampak napaka', () => {
    assert.deepEqual(uredi('8:00', '9:00', { do: '7:00' }, '+2 12:00'), { napaka: 'VRSTNI_RED', polje: 'do' });
    assert.deepEqual(uredi('8:00', '9:00', { od: '9:30' }, '+2 12:00'), { napaka: 'VRSTNI_RED', polje: 'od' });
  });
  test('ura, ki je še ni bilo', () => {
    assert.deepEqual(uredi('8:00', '9:00', { do: '12:30' }, '12:00'), { napaka: 'PRIHODNOST', polje: 'do' });
  });
  test('neberljiv vnos pove, katero polje', () => {
    assert.deepEqual(uredi('8:00', '9:00', { do: '9.7' }, '12:00'), { napaka: 'oblika', polje: 'do' });
    assert.deepEqual(uredi('8:00', '9:00', { od: '' }, '12:00'), { napaka: 'oblika', polje: 'od' });
  });
});

describe('tekoči zapis: »Začel sem prej ob …«', () => {
  test('danes, včeraj zvečer in malo kasneje', () => {
    assert.deepEqual(uredi('10:05', null, { od: '9:50' }, '10:20'), obdobje('9:50', null));
    assert.deepEqual(uredi('10:05', null, { od: '10:15' }, '10:20'), obdobje('10:15', null));
    assert.deepEqual(uredi('+1 0:20', null, { od: '23:50' }, '+1 0:40'), obdobje('23:50', null));
    assert.deepEqual(uredi('22:00', null, { od: '0:30' }, '+1 1:00'), obdobje('+1 0:30', null));
  });
  test('ura v prihodnosti ne pomeni včerajšnje ure', () => {
    assert.deepEqual(uredi('10:05', null, { od: '10:30' }, '10:20'), { napaka: 'PRIHODNOST', polje: 'od' });
  });
  test('pozabljen zapis, ki teče že dva dni', () => {
    assert.deepEqual(uredi('14:20', null, { od: '14:00' }, '+2 7:00'), obdobje('14:00', null));
  });
});

describe('premik ure', () => {
  const noc = (od, do_, vnos) => razresiObdobje({ od: m(od), do: m(do_), ...vnos }, { blizu: m(od), staroTrajanje: m(do_) - m(od), zdaj: m('2026-12-01T00:00+01:00') }, LJ);
  test('ure, ki je spomladi ni, ne zamenja z uro drugega dne', () => {
    assert.deepEqual(noc('2026-03-29T01:00+01:00', '2026-03-29T04:00+02:00', { od: '2:30' }), { napaka: 'ni-ure', polje: 'od' });
    assert.deepEqual(noc('2026-03-29T01:00+01:00', '2026-03-29T04:00+02:00', { do: '2:30' }), { napaka: 'ni-ure', polje: 'do' });
    assert.deepEqual(noc('2026-03-28T22:00+01:00', '2026-03-29T06:00+02:00', { od: '2:30' }), { napaka: 'ni-ure', polje: 'od' });
  });
  test('uro, ki je jeseni dvakrat, ponudi v izbiro', () => {
    const [prva, druga] = [m('2026-10-25T02:30+02:00'), m('2026-10-25T02:30+01:00')];
    const r = noc('2026-10-24T22:00+02:00', '2026-10-25T06:00+01:00', { od: '2:30' });
    assert.deepEqual(r, { izbira: [prva, druga], polje: 'od' });
    assert.deepEqual(noc('2026-10-24T22:00+02:00', '2026-10-25T06:00+01:00', { do: '2:30' }), { izbira: [prva, druga], polje: 'do' });
    assert.deepEqual(noc('2026-10-24T22:00+02:00', '2026-10-25T06:00+01:00', { od: druga }), { od: druga, do: m('2026-10-25T06:00+01:00') });
  });
  test('če je mogoča samo ena od dveh, ne sprašuje', () => {
    const druga = m('2026-10-25T02:30+01:00');
    assert.deepEqual(noc('2026-10-25T02:10+01:00', '2026-10-25T06:00+01:00', { do: '2:30' }), { od: m('2026-10-25T02:10+01:00'), do: druga });
  });
});

describe('dodajanje zapisa na izbrani dan', () => {
  const dodaj = (vnos, znotraj = [], zdaj = '+2 12:00') => razresiObdobje(vnos, { dan: DAN, znotraj, zdaj: u(zdaj) }, LJ);
  test('prazen dan', () => {
    assert.deepEqual(dodaj({ od: '8', do: '9:15' }), obdobje('8:00', '9:15'));
    assert.deepEqual(dodaj({ od: '23:00', do: '1:00' }), obdobje('23:00', '+1 1:00'));
  });
  test('ura po polnoči znotraj nočne izmene tega dne je naslednji datum', () => {
    const izmena = [[u('22:00'), u('+1 6:00')]];
    assert.deepEqual(dodaj({ od: '1:30', do: '2:00' }, izmena), obdobje('+1 1:30', '+1 2:00'));
    assert.deepEqual(dodaj({ od: '12:00', do: '13:00' }, izmena), obdobje('12:00', '13:00'));
  });
  test('danes še ni mogoče dodati kasnejše ure', () => {
    assert.deepEqual(dodaj({ od: '13:00', do: '14:00' }, [], '12:00'), { napaka: 'PRIHODNOST', polje: 'od' });
  });
});

describe('razresiOdhod: »Končal sem prej ob …«', () => {
  const prisotnost = (...zacetki) => ({ pas: LJ, konec: u(zacetki.pop()), odseki: zacetki.map((z) => ({ zacetek: u(z) })) });
  test('najprej po začetku zadnjega zapisa', () => {
    assert.deepEqual(razresiOdhod('15:00', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { minuta: u('15:00') });
  });
  test('pred začetkom zadnjega zapisa', () => {
    assert.deepEqual(razresiOdhod('14:40', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { minuta: u('14:40') });
  });
  test('odhod, pozabljen čez vikend, pripada dnevu zadnjega dotika', () => {
    assert.deepEqual(razresiOdhod('15:05', prisotnost('7:00', '14:20', '+3 7:00'), u('+3 7:05')), { minuta: u('15:05') });
  });
  test('odhod pred prihodom je napaka', () => {
    assert.deepEqual(razresiOdhod('6:30', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { napaka: 'VRSTNI_RED', polje: 'do' });
  });
});

describe('oblikujUro: dvopičje doda polje samo', () => {
  for (const [vnos, zapis] of [['1505', '15:05'], ['705', '7:05'], ['7', '7:00'], ['15.05', '15:05'], ['', ''], ['9x', '9x'], ['2560', '2560']])
    test(`»${vnos}« → »${zapis}«`, () => assert.equal(oblikujUro(vnos), zapis));
});

describe('oblikujMedTipkanjem: številska tipkovnica brez dvopičja', () => {
  for (const [vnos, zapis] of [['1', '1'], ['15', '15'], ['150', '1:50'], ['1:505', '15:05'], ['1505', '15:05'], ['7:', '7'], ['15:0', '1:50'], ['150599', '15:05'], ['', ''], ['a7', '7']])
    test(`»${vnos}« → »${zapis}«`, () => assert.equal(oblikujMedTipkanjem(vnos), zapis));
});
