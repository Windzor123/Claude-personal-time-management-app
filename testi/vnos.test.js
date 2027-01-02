import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { razresiObdobje, razresiOdhod, oblikujUro, oblikujMedTipkanjem } from '../js/vnos.js';
import { LJ, DAN, m, u } from './pomoc.js';

/** Urejanje zapisa [od, do]; do = null pomeni tekočega. */
const uredi = (od, do_, vnos, zdaj) => {
  const staro = { od: u(od), do: do_ === null ? null : u(do_) };
  return razresiObdobje({ ...staro, ...vnos }, { stari: [staro.od, staro.do ?? u(zdaj)], zdaj: u(zdaj) }, LJ);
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
  test('obe uri okoli polnoči ostaneta ob starem zapisu, ne skočita za cel dan', () => {
    assert.deepEqual(uredi('23:30', '+1 0:20', { od: '0:05', do: '0:40' }, '+2 12:00'), obdobje('+1 0:05', '+1 0:40'));
    assert.deepEqual(uredi('+1 0:20', '+1 1:00', { od: '23:50', do: '0:40' }, '+3 12:00'), obdobje('23:50', '+1 0:40'));
    assert.deepEqual(uredi('+1 0:20', '+1 1:00', { od: '23:10', do: '0:10' }, '+3 12:00'), obdobje('23:10', '+1 0:10'));
    assert.deepEqual(uredi('22:00', '+1 6:00', { od: '5:00', do: '5:30' }, '+2 12:00'), obdobje('+1 5:00', '+1 5:30'));
  });
  test('k staremu zapisu sodi, kar je od njega oddaljeno največ 3 ure', () => {
    assert.deepEqual(uredi('+1 3:30', '+1 4:30', { od: '23:30', do: '0:30' }, '+3 12:00'), obdobje('23:30', '+1 0:30'));
    assert.deepEqual(uredi('+1 3:30', '+1 4:30', { od: '23:30', do: '0:29' }, '+3 12:00'), obdobje('+1 23:30', '+2 0:29'));
  });
  test('če bi zapis sodil k staremu na dveh dnevih, ostane na istem datumu', () => {
    assert.deepEqual(uredi('8:00', '23:00', { od: '23:30', do: '5:30' }, '+3 12:00'), obdobje('23:30', '+1 5:30'));
  });
  test('ura daleč od starega zapisa ostane na istem datumu', () => {
    assert.deepEqual(uredi('+1 6:00', '+1 7:00', { od: '19:00', do: '20:00' }, '+3 12:00'), obdobje('+1 19:00', '+1 20:00'));
  });
  test('zapis, ki je že prej trajal dlje od izmene, se sme še podaljšati, kratek pa ne čez 16 ur', () => {
    assert.deepEqual(uredi('15:00', '+1 8:00', { od: '9:00' }, '+1 12:00'), obdobje('9:00', '+1 8:00'));
    assert.deepEqual(uredi('16:00', '+1 7:00', { od: '14:00' }, '+1 12:00'), obdobje('14:00', '+1 7:00'));
    assert.deepEqual(uredi('15:00', '16:00', { do: '7:00' }, '+1 12:00'), obdobje('15:00', '+1 7:00'));
    assert.deepEqual(uredi('15:00', '16:00', { do: '7:01' }, '+1 12:00'), { napaka: 'VRSTNI_RED', polje: 'do' });
  });
  test('najprej velja bližnja razlaga, zelo dolg zapis šele, če druge ni', () => {
    // ob 15:00 začet zapis je tekel do jutra; 7:00 je danes zjutraj, ne včeraj
    assert.deepEqual(uredi('15:00', null, { od: '7:00' }, '+1 7:05'), obdobje('+1 7:00', null));
    assert.deepEqual(uredi('15:00', '+1 7:05', { od: '6:30' }, '+1 12:00'), obdobje('+1 6:30', '+1 7:05'));
    assert.deepEqual(uredi('15:00', null, { od: '14:45' }, '+1 7:05'), obdobje('14:45', null));
  });
  test('ura, ki je nisi vtipkal, ne more biti napačna, tudi če telefon medtem popravi uro za minuto nazaj', () => {
    assert.deepEqual(uredi('8:00', '9:00', {}, '8:59'), obdobje('8:00', '9:00'));
    assert.deepEqual(uredi('8:00', null, {}, '7:59'), obdobje('8:00', null));
    assert.deepEqual(uredi('8:00', '9:00', { od: '7:50' }, '8:59'), obdobje('7:50', '9:00'));
    assert.deepEqual(uredi('8:00', '9:00', { do: '9:00' }, '8:59'), { napaka: 'PRIHODNOST', polje: 'do' });
  });
  test('konec pred začetkom ni zapis čez noč, ampak napaka', () => {
    for (const ura of ['7:00', '8:00']) assert.deepEqual(uredi('8:00', '9:00', { do: ura }, '+2 12:00'), { napaka: 'VRSTNI_RED', polje: 'do' });
    assert.deepEqual(uredi('8:00', '9:00', { od: '9:30' }, '+2 12:00'), { napaka: 'VRSTNI_RED', polje: 'od' });
  });
  test('ura, ki je še ni bilo', () => {
    assert.deepEqual(uredi('8:00', '9:00', { do: '12:30' }, '12:00'), { napaka: 'PRIHODNOST', polje: 'do' });
  });
  test('popravek obeh ur, ki sega nekaj minut v prihodnost, ne postane včerajšnji zapis', () => {
    const PRIHODNOST = { napaka: 'PRIHODNOST', polje: 'do' };
    assert.deepEqual(uredi('20:22', '21:05', { od: '2010', do: '2115' }, '21:08'), PRIHODNOST);
    assert.deepEqual(uredi('13:40', '14:40', { od: '13:30', do: '15:00' }, '14:50'), PRIHODNOST);
    assert.deepEqual(uredi('7:00', '9:00', { od: '8:00', do: '10:00' }, '9:58'), PRIHODNOST);
    assert.deepEqual(uredi('6:00', '7:00', { od: '19:00', do: '20:00' }, '12:00'), { napaka: 'PRIHODNOST', polje: 'od' });
  });
  test('ponoči: konec, ki bo šele čez nekaj minut, je v prihodnosti, in ne pred začetkom', () => {
    assert.deepEqual(uredi('21:56', '+1 4:16', { do: '4:44' }, '+1 4:16'), { napaka: 'PRIHODNOST', polje: 'do' });
    assert.deepEqual(uredi('15:00', '16:00', { do: '6:00' }, '17:00'), { napaka: 'VRSTNI_RED', polje: 'do' }, 'jutrišnja ura ni mišljena');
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
  test('enako po polnoči, ko je zapis začel teči že prejšnji dan', () => {
    for (const od of ['2:30', '6:00']) assert.deepEqual(uredi('23:45', null, { od }, '+1 2:10'), { napaka: 'PRIHODNOST', polje: 'od' });
  });
  test('pozabljen zapis, ki teče že dva dni', () => {
    assert.deepEqual(uredi('14:20', null, { od: '14:00' }, '+2 7:00'), obdobje('14:00', null));
  });
});

describe('premik ure', () => {
  const noc = (od, do_, vnos) => razresiObdobje({ od: m(od), do: m(do_), ...vnos }, { stari: [m(od), m(do_)], zdaj: m('2026-12-01T00:00+01:00') }, LJ);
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
    const [od, staro, prva, zdaj] = ['01:00', '02:10', '02:30', '02:40'].map((ura) => m(`2026-10-25T${ura}+02:00`));
    assert.deepEqual(razresiObdobje({ od, do: '2:30' }, { stari: [od, staro], zdaj }, LJ), { od, do: prva }, 'druge še ni bilo');
  });
  test('dodan zapis, ki pade v uro, ki je spomladi ni, ne pristane na prejšnjem dnevu', () => {
    const [prihod, odhod, zdaj] = ['2027-03-27T22:00+01:00', '2027-03-28T06:00+02:00', '2027-03-28T15:00+02:00'].map(m);
    const dodaj = (od, do_) => razresiObdobje({ od, do: do_ }, { dan: '2027-03-27', znotraj: [[prihod, odhod]], zdaj }, LJ);
    assert.deepEqual(dodaj('1:00', '2:00'), { napaka: 'ni-ure', polje: 'do' });
    assert.deepEqual(dodaj('2:30', '4:00'), { napaka: 'ni-ure', polje: 'od' });
    assert.deepEqual(dodaj('2:10', '2:40'), { napaka: 'ni-ure', polje: 'od' });
    assert.deepEqual(dodaj('1:00', '3:00'), { od: m('2027-03-28T01:00+01:00'), do: m('2027-03-28T03:00+02:00') });
  });
  test('ure, ki je spomladi ni, ne ponudi v izbiro', () => {
    const znotraj = [['2027-03-27T22:00+01:00', '2027-03-28T01:59+01:00'].map(m)];
    const r = razresiObdobje({ od: '2:30', do: '4:00' }, { dan: '2027-03-27', znotraj, zdaj: m('2027-03-28T15:00+02:00') }, LJ);
    assert.deepEqual(r, { napaka: 'ni-ure', polje: 'od' });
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
  test('zapis, ki se na izbrani dan dotika prihoda ali odhoda ali pa se ne dotika ničesar, je na izbrani dan', () => {
    const izmena = [[u('22:00'), u('+1 6:00')]];
    assert.deepEqual(dodaj({ od: '21:00', do: '22:00' }, izmena), obdobje('21:00', '22:00'), 'pred prihodom');
    assert.deepEqual(dodaj({ od: '6:01', do: '7:00' }, izmena), obdobje('6:01', '7:00'), 'brez stika velja izbrani dan');
  });
  test('kadar bi zapis na sosednjem dnevu podaljšal prisotnost, mogoč pa je tudi na izbranem, izbere uporabnik', () => {
    const izbira = (...casi) => ({ izbira: casi.map(u), polje: 'od' });
    const izmena = [[u('22:00'), u('+1 6:00')]];
    assert.deepEqual(dodaj({ od: '6:00', do: '7:00' }, izmena), izbira('6:00', '+1 6:00'));
    assert.deepEqual(dodaj({ od: '6:00', do: '14:00' }, izmena), izbira('6:00', '+1 6:00'), 'dnevna izmena pred nočno ali po njej');
    assert.deepEqual(dodaj({ od: '5:00', do: '6:30' }, izmena), izbira('5:00', '+1 5:00'));
    const zgodnji = [[u('5:55'), u('14:00')]];
    assert.deepEqual(dodaj({ od: '22:00', do: '6:00' }, zgodnji), izbira('-1 22:00', '22:00'), 'nočna izmena pred prihodom ali po odhodu');
    assert.deepEqual(dodaj({ od: u('22:00'), do: '6:00' }, zgodnji), obdobje('22:00', '+1 6:00'), 'po izbiri');
    assert.deepEqual(dodaj({ od: u('-1 22:00'), do: '6:00' }, zgodnji), obdobje('-1 22:00', '6:00'), 'po izbiri');
    assert.deepEqual(dodaj({ od: '5:00', do: '6:55' }, [[u('6:55'), u('15:05')], ...izmena]), izbira('5:00', '+1 5:00'), 'dotika se dveh prisotnosti');
  });
  test('kadar je mogoč samo en dan, ne sprašuje', () => {
    const klic = [[u('0:40'), u('2:00')]];
    assert.deepEqual(dodaj({ od: '23:30', do: '0:40' }, klic, '8:00'), obdobje('-1 23:30', '0:40'), 'nocoj še ni bilo');
    assert.deepEqual(dodaj({ od: '23:30', do: '0:40' }, klic, '+1 8:00'), { izbira: [u('-1 23:30'), u('23:30')], polje: 'od' });
  });
  test('ob vrzeli sredi izmene se spremeni samo vtipkano polje', () => {
    const izmena = [[u('22:00'), u('+1 6:00')]];
    assert.deepEqual(dodaj({ od: u('+1 1:00'), do: '1:30' }, izmena), obdobje('+1 1:00', '+1 1:30'));
    assert.deepEqual(dodaj({ od: '1:15', do: u('+1 2:00') }, izmena), obdobje('+1 1:15', '+1 2:00'));
  });
  test('danes še ni mogoče dodati kasnejše ure', () => {
    assert.deepEqual(dodaj({ od: '13:00', do: '14:00' }, [], '12:00'), { napaka: 'PRIHODNOST', polje: 'od' });
  });
  test('med nočno izmeno konec, ki bo šele čez dve minuti, zapisa ne prestavi na prejšnjo noč', () => {
    assert.deepEqual(dodaj({ od: '1:00', do: '2:00' }, [[u('22:00'), u('+1 1:58')]], '+1 1:58'), { napaka: 'PRIHODNOST', polje: 'do' });
  });
  test('med nočno izmeno zapis, ki naj bi se šele začel, ne pristane brez vprašanja na prejšnji noči', () => {
    const tece = [[u('22:00'), u('+1 1:58')]];
    assert.deepEqual(dodaj({ od: '2:00', do: '2:30' }, tece, '+1 1:58'), { izbira: [u('2:00'), u('+1 2:00')], polje: 'od' });
    assert.deepEqual(dodaj({ od: u('+1 2:00'), do: '2:30' }, tece, '+1 1:58'), { napaka: 'PRIHODNOST', polje: 'do' }, 'po izbiri');
    assert.deepEqual(dodaj({ od: '6:00', do: '7:00' }, tece, '+1 1:58'), obdobje('6:00', '7:00'), 'jutro pred izmeno');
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
  test('če je bila ura pred zadnjim zapisom že dvakrat, velja poznejša', () => {
    assert.deepEqual(razresiOdhod('8:00', prisotnost('7:00', '+1 14:50', '+1 15:05'), u('+1 15:10')), { minuta: u('+1 8:00') });
  });
  test('odhod, pozabljen čez vikend, pripada dnevu zadnjega dotika', () => {
    assert.deepEqual(razresiOdhod('15:05', prisotnost('7:00', '14:20', '+3 7:00'), u('+3 7:05')), { minuta: u('15:05') });
  });
  test('odhod pred prihodom ali ob njem je napaka', () => {
    for (const ura of ['6:30', '7:00']) assert.deepEqual(razresiOdhod(ura, prisotnost('7:00', '14:50', '15:05'), u('15:10')), { napaka: 'VRSTNI_RED', polje: 'do' });
    assert.deepEqual(razresiOdhod('7:01', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { minuta: u('7:01') });
  });
  test('ura po tem trenutku je še v prihodnosti', () => {
    assert.deepEqual(razresiOdhod('15:30', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { napaka: 'PRIHODNOST', polje: 'do' });
  });
  test('v noči premika ure: pred zadnjim zapisom je bila ura enkrat, dvakrat ali nikoli', () => {
    const noc = (prihod, zadnji, konec) => ({ pas: LJ, konec: m(konec), odseki: [{ zacetek: m(prihod) }, { zacetek: m(zadnji) }] });
    const odhod = (p) => razresiOdhod('2:30', p, p.konec + 5);
    assert.deepEqual(odhod(noc('2027-03-26T22:00+01:00', '2027-03-27T04:00+01:00', '2027-03-27T06:00+01:00')), { minuta: m('2027-03-27T02:30+01:00') }, 'noč pred premikom');
    assert.deepEqual(odhod(noc('2027-03-27T22:00+01:00', '2027-03-28T04:00+02:00', '2027-03-28T06:00+02:00')), { napaka: 'ni-ure', polje: 'do' });
    assert.deepEqual(odhod(noc('2026-10-24T22:00+02:00', '2026-10-25T04:00+01:00', '2026-10-25T06:00+01:00')),
      { izbira: ['2026-10-25T02:30+02:00', '2026-10-25T02:30+01:00'].map(m), polje: 'do' });
  });
  test('začetek zadnjega zapisa je mogoč odhod: ta zapis odpade', () => {
    assert.deepEqual(razresiOdhod('14:50', prisotnost('7:00', '14:50', '15:05'), u('15:10')), { minuta: u('14:50') });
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
