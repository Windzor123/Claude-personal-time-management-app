import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { danPrisotnosti, prisotnostiDneva, privzetiDan, povzetekDneva, nadaljuj, predlaganiPredmeti } from '../js/povzetek.js';
import { preklopi, konecDela, izbrisi } from '../js/prisotnost.js';
import { LJ, DAN, m, u, delo, ODMOR, zamrzni } from './pomoc.js';

const NASLEDNJI = '2027-01-01';
function dotiki(...seznam) {
  return zamrzni(seznam.reduce((ps, [ura, kaj, ostalo]) => {
    if (kaj === 'konec') return konecDela(ps, u(ura));
    return preklopi(ps, kaj === 'odmor' ? ODMOR : delo(kaj, ostalo), u(ura), LJ);
  }, []));
}

describe('dan, ki mu prisotnost pripada', () => {
  test('nočna izmena je v celoti v dnevu začetka', () => {
    const ps = dotiki(['22:00', 'vzdr'], ['+1 1:30', 'admin'], ['+1 4:00', 'vzdr'], ['+1 6:00', 'konec']);
    assert.equal(danPrisotnosti(ps[0]), DAN);
    assert.equal(povzetekDneva(ps, DAN, u('+1 7:00')).prisotnost, 480);
    assert.equal(povzetekDneva(ps, NASLEDNJI, u('+1 7:00')).prisotnost, 0);
  });
  test('klic po polnoči spada k novemu dnevu', () => {
    const ps = dotiki(['12:00', 'vzdr'], ['15:00', 'konec'], ['+1 0:40', 'vzdr'], ['+1 2:00', 'konec']);
    assert.deepEqual([DAN, NASLEDNJI].map((d) => prisotnostiDneva(ps, d).length), [1, 1]);
  });
  test('datum velja po kraju prihoda, ne po uri telefona ob pregledu', () => {
    const [p] = preklopi([], delo('vzdr'), m('2026-12-31T23:30-05:00'), 'America/New_York');
    assert.equal(danPrisotnosti(p), '2026-12-31');
  });
  test('privzeti dan je dan odprte prisotnosti, sicer današnji', () => {
    const noc = dotiki(['22:00', 'vzdr']);
    assert.equal(privzetiDan(noc, u('+1 1:00'), LJ), DAN);
    assert.equal(privzetiDan([], u('9:00'), LJ), DAN);
  });
  test('po nočni izmeni velja njen dan, dokler ne mine današnji datum ali se ne začne nov prihod', () => {
    const noc = dotiki(['22:00', 'vzdr'], ['+1 6:00', 'konec']);
    assert.equal(privzetiDan(noc, u('+1 6:05'), LJ), DAN);
    assert.equal(privzetiDan(noc, u('+1 23:59'), LJ), DAN);
    assert.equal(privzetiDan(noc, u('+2 0:00'), LJ), '2027-01-02');
    assert.equal(privzetiDan(preklopi(noc, delo('plan'), u('+1 20:00'), LJ), u('+1 20:30'), LJ), NASLEDNJI);
    assert.equal(privzetiDan(dotiki(['7:00', 'vzdr'], ['15:00', 'konec']), u('+1 7:00'), LJ), NASLEDNJI);
  });
});

describe('povzetekDneva', () => {
  const ps = dotiki(
    ['7:00', 'admin', { predam: true }], ['8:00', 'vzdr', { izredno: true, predmet: 2 }], ['10:00', 'odmor'],
    ['10:30', 'vzdr'], ['11:00', 'sest', { izredno: true, predam: true }], ['11:45', 'konec'], ['20:00', 'vzdr', { izredno: true }], ['21:00', 'konec'],
  );
  const d = povzetekDneva(ps, DAN, u('22:00'));

  test('vsote', () => {
    assert.deepEqual(
      [d.dan, d.prisotnost, d.delo, d.odmor, d.prazno, d.izredno, d.predam],
      [DAN, 285 + 60, 60 + 120 + 30 + 45 + 60, 30, 0, 120 + 45 + 60, 60 + 45],
    );
  });
  test('po dejavnostih, padajoče po času', () => {
    assert.deepEqual(d.poDejavnosti, [
      { dejavnost: 'vzdr', minut: 210, izredno: 180, predam: 0, zapisov: 3, najdaljsi: 120 },
      { dejavnost: 'admin', minut: 60, izredno: 0, predam: 60, zapisov: 1, najdaljsi: 60 },
      { dejavnost: 'sest', minut: 45, izredno: 45, predam: 45, zapisov: 1, najdaljsi: 45 },
    ]);
  });
  test('prisotnosti z zapisi in njihovimi mejami', () => {
    assert.deepEqual(d.prisotnosti.map((p) => [p.id, p.pas, p.prihod, p.odhod, p.tece, p.minut]), [
      [ps[0].id, LJ, u('7:00'), u('11:45'), false, 285],
      [ps[1].id, LJ, u('20:00'), u('21:00'), false, 60],
    ]);
    const prvi = d.prisotnosti[0].odseki[1];
    assert.deepEqual([prvi.dejavnost, prvi.od, prvi.do, prvi.minut, prvi.tece], ['vzdr', u('8:00'), u('10:00'), 120, false]);
  });
  test('izbrisan zapis šteje v nezabeleženo, vsota se še vedno ujema', () => {
    const po = izbrisi(ps, ps[0].odseki[1].id);
    const e = povzetekDneva(po, DAN, u('22:00'));
    assert.equal(e.prazno, 120);
    assert.equal(e.delo + e.odmor + e.prazno, e.prisotnost);
    assert.equal(e.prisotnost, d.prisotnost);
  });
  test('tekoči zapis šteje do zdaj', () => {
    const e = povzetekDneva(dotiki(['7:00', 'admin'], ['8:00', 'vzdr']), DAN, u('8:25'));
    assert.deepEqual([e.prisotnost, e.delo, e.prisotnosti[0].tece, e.prisotnosti[0].odhod, e.prisotnosti[0].odseki[1].minut, e.prisotnosti[0].odseki[1].tece], [85, 85, true, null, 25, true]);
  });
  test('ura, ki je za hip nazaj, ne da negativnega trajanja', () => {
    assert.equal(povzetekDneva(dotiki(['7:00', 'admin']), DAN, u('6:59')).prisotnost, 0);
  });
  test('prazen dan', () => {
    assert.deepEqual(povzetekDneva([], DAN, u('9:00')), { dan: DAN, prisotnost: 0, delo: 0, odmor: 0, prazno: 0, izredno: 0, predam: 0, poDejavnosti: [], prisotnosti: [] });
  });
});

describe('nadaljuj: vrnitev po prekinitvi', () => {
  test('ponudi prejšnje opravilo z oznakama in strojem', () => {
    const ps = dotiki(['7:00', 'vzdr', { predmet: 4, izredno: true, predam: true, opomba: 'x' }], ['8:00', 'sest']);
    assert.deepEqual(nadaljuj(ps, u('8:10')), [{ dejavnost: 'vzdr', izredno: true, predam: true, predmet: 4 }]);
  });
  test('največ dve različni, najnovejše prvo, brez tekočega opravila', () => {
    const ps = dotiki(['7:00', 'admin'], ['7:30', 'plan'], ['8:00', 'sest'], ['8:30', 'plan'], ['9:00', 'nabava'], ['9:30', 'sest']);
    assert.deepEqual(nadaljuj(ps, u('9:40')).map((o) => o.dejavnost), ['nabava', 'plan']);
  });
  test('ista dejavnost z drugim strojem je drugo opravilo', () => {
    const ps = dotiki(['7:00', 'vzdr', { predmet: 1 }], ['8:00', 'vzdr', { predmet: 2 }], ['9:00', 'vzdr', { predmet: 1 }]);
    assert.deepEqual(nadaljuj(ps, u('9:10')).map((o) => o.predmet), [2]);
  });
  test('med odmorom in po odhodu ponudi zadnje opravilo', () => {
    assert.deepEqual(nadaljuj(dotiki(['7:00', 'plan'], ['9:00', 'odmor']), u('9:10')).map((o) => o.dejavnost), ['plan']);
    assert.deepEqual(nadaljuj(dotiki(['7:00', 'plan'], ['9:00', 'konec']), u('20:00')).map((o) => o.dejavnost), ['plan']);
  });
  test('po 24 urah ne ponuja več ničesar', () => {
    const ps = dotiki(['7:00', 'plan'], ['9:00', 'konec']);
    assert.equal(nadaljuj(ps, u('+1 9:00')).length, 1);
    assert.equal(nadaljuj(ps, u('+1 9:01')).length, 0);
  });
});

describe('predlaganiPredmeti: izbira projekta ali stroja brez tipkanja', () => {
  const predmeti = [
    { id: 1, ime: 'Stroj A', skrit: false }, { id: 2, ime: 'Stroj B', skrit: false }, { id: 3, ime: 'Čistilna linija', skrit: false },
    { id: 4, ime: 'Odpisan stroj', skrit: true }, { id: 5, ime: 'Arhiv', skrit: false },
  ];
  const ps = dotiki(['7:00', 'vzdr', { predmet: 1 }], ['8:00', 'sest', { predmet: 2 }], ['9:00', 'vzdr', { predmet: 1 }], ['10:00', 'vzdr', { predmet: 4 }], ['11:00', 'plan']);
  const imena = (...x) => predlaganiPredmeti(ps, predmeti, ...x).map((p) => p.ime);
  test('nazadnje uporabljeni najprej; skriti in nikjer uporabljeni (napačno vpisani) nikoli', () => {
    assert.deepEqual(imena(''), ['Stroj A', 'Stroj B']);
  });
  test('tipkanje seznam zoži ne glede na velikost črk', () => {
    assert.deepEqual(imena('STROJ'), ['Stroj A', 'Stroj B']);
    assert.deepEqual(imena(' oj b'), ['Stroj B']);
    assert.deepEqual(imena('čist'), []);
  });
  test('že vpisanega imena ne ponudi še enkrat, druga pa', () => {
    assert.deepEqual(imena('', 'stroj a'), ['Stroj B']);
    assert.deepEqual(imena('stroj a', 'stroj a'), []);
  });
  test('omejitev števila', () => assert.deepEqual(imena('', '', 1), ['Stroj A']));
});
