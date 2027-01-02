import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { novoStanje, uveljavi, razveljavi, lahkoRazveljavi, uvozi, potrdiKopijo, opozoriloKopije, razlike, sPredmetom } from '../js/stanje.js';
import { preklopi, konecDela, uredi, izbrisi, izbrisiPrisotnost } from '../js/prisotnost.js';
import { LJ, m, u, delo, opis, zamrzni, napaka } from './pomoc.js';

const dotik = (stanje, ura, kaj, ostalo) => zamrzni(uveljavi(
  stanje,
  (s) => ({ prisotnosti: kaj === 'konec' ? konecDela(s.prisotnosti, u(ura)) : preklopi(s.prisotnosti, delo(kaj, ostalo), u(ura), LJ) }),
  { zdaj: u(ura), opis: `${kaj} ${ura}` },
));
const dotiki = (...seznam) => seznam.reduce((s, d) => dotik(s, ...d), zamrzni(novoStanje()));
const id = (s, ura) => s.prisotnosti.flatMap((p) => p.odseki).find((o) => o.zacetek === u(ura)).id;

describe('novo stanje', () => {
  test('ima osem začetnih dejavnosti in nobenega zapisa', () => {
    const s = novoStanje();
    assert.deepEqual(s.dejavnosti.map((d) => d.ime), [
      'Vzdrževalna dela', 'Planiranje', 'Sestanek', 'Nadzor izvajalcev',
      'Tehnične rešitve', 'Nabava in ponudbe', 'Administracija in e-pošta', 'Vodenje in uvajanje ljudi',
    ]);
    assert.ok(s.dejavnosti.every((d) => d.skrita === false && /^[a-z]+$/.test(d.id)));
    assert.deepEqual([s.prisotnosti, s.predmeti, s.kopija, s.razveljavi], [[], [], null, null]);
  });
});

describe('uveljavi: vsaka sprememba gre skozi iste varovalke', () => {
  test('poveča različico in pusti izvirnik nedotaknjen', () => {
    const s0 = zamrzni(novoStanje());
    const s1 = dotik(s0, '7:00', 'admin');
    assert.ok(s1.razlicica > s0.razlicica);
    assert.deepEqual(opis(s1.prisotnosti), ['7:00 admin → …']);
    assert.deepEqual(s0.prisotnosti, []);
  });

  test('popravek, ki bi izbrisal drug zapis, ustavi in zapis imenuje', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'plan'], ['8:10', 'sest']);
    const prej = (st) => ({ prisotnosti: uredi(st.prisotnosti, id(s, '8:10'), { od: u('7:55') }, u('8:30')) });
    assert.throws(() => uveljavi(s, prej, { zdaj: u('8:30'), opis: '' }), (e) => {
      assert.equal(e.koda, 'POTRDI_IZBRIS');
      assert.deepEqual(e.podatki.izbrisani.map((z) => [z.odsek.dejavnost, z.od, z.do]), [['plan', u('8:00'), u('8:10')]]);
      return true;
    });
    const po = uveljavi(s, prej, { zdaj: u('8:30'), opis: '', dovoljeniIzbrisi: [id(s, '8:00')] });
    assert.deepEqual(opis(po.prisotnosti), ['7:00 admin · 7:55 sest → …']);
  });

  test('dovoljenje za en zapis ne velja za druge', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'plan'], ['8:10', 'sest'], ['8:20', 'nabava']);
    const prej = (st) => ({ prisotnosti: uredi(st.prisotnosti, id(s, '8:20'), { od: u('7:55') }, u('8:30')) });
    assert.throws(() => uveljavi(s, prej, { zdaj: u('8:30'), opis: '', dovoljeniIzbrisi: [id(s, '8:00')] }), (e) => e.podatki.izbrisani.length === 2);
  });

  test('izbris celega prihoda in odhoda prav tako zahteva potrditev', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    const brez = (st) => ({ prisotnosti: izbrisiPrisotnost(st.prisotnosti, s.prisotnosti[0].id) });
    assert.throws(() => uveljavi(s, brez, { zdaj: u('9:00'), opis: '' }), napaka('POTRDI_IZBRIS'));
  });

  test('opis je lahko izračunan iz novega stanja, da pove, kaj se je res zgodilo', () => {
    const s = dotiki(['7:00', 'plan'], ['9:00', 'sest']);
    const nazaj = uveljavi(s, (st) => ({ prisotnosti: preklopi(st.prisotnosti, delo('plan'), u('9:00'), LJ) }), { zdaj: u('9:00'), opis: (novo) => `od ${novo.prisotnosti[0].odseki.at(-1).zacetek}` });
    assert.equal(nazaj.razveljavi.opis, `od ${u('7:00')}`);
  });

  test('neveljavnega stanja ne spusti v shrambo', () => {
    const s = dotiki(['7:00', 'admin']);
    const pokvari = (st) => ({ prisotnosti: [{ ...st.prisotnosti[0], konec: u('6:00') }] });
    assert.throws(() => uveljavi(s, pokvari, { zdaj: u('8:00'), opis: '' }), napaka('NEVELJAVNO'));
  });
});

describe('razveljavi', () => {
  test('vrne natanko prejšnje stanje, drugi dotik spremembo ponovi', () => {
    const s1 = dotiki(['7:00', 'admin'], ['8:00', 'plan']);
    const s2 = dotik(s1, '9:00', 'sest');
    const nazaj = razveljavi(s2, u('9:01'));
    assert.deepEqual(nazaj.prisotnosti, s1.prisotnosti);
    assert.equal(nazaj.razveljavi.ponovi, true);
    const ponovljeno = razveljavi(nazaj, u('9:02'));
    assert.deepEqual(ponovljeno.prisotnosti, s2.prisotnosti);
    assert.equal(ponovljeno.razveljavi.ponovi, false);
    assert.ok(ponovljeno.razlicica > nazaj.razlicica && nazaj.razlicica > s2.razlicica);
  });
  test('razveljavi prihod, odhod, izbris in nov projekt', () => {
    const s0 = zamrzni(novoStanje());
    const s1 = dotik(s0, '7:00', 'admin');
    assert.deepEqual(razveljavi(s1, u('7:01')).prisotnosti, []);
    const s2 = dotik(s1, '8:00', 'konec');
    assert.deepEqual(razveljavi(s2, u('8:01')).prisotnosti, s1.prisotnosti);
    const s3 = uveljavi(s2, (s) => ({ prisotnosti: izbrisi(s.prisotnosti, id(s2, '7:00')) }), { zdaj: u('9:00'), opis: '', dovoljeniIzbrisi: [id(s2, '7:00')] });
    assert.deepEqual(razveljavi(s3, u('9:01')).prisotnosti, s2.prisotnosti);
    const s4 = uveljavi(s2, (s) => {
      const { predmeti, id: predmet } = sPredmetom(s.predmeti, 'Stroj A');
      return { predmeti, prisotnosti: uredi(s.prisotnosti, id(s2, '7:00'), { lastnosti: { predmet } }, u('9:00')) };
    }, { zdaj: u('9:00'), opis: '' });
    assert.equal(s4.predmeti.length, 1);
    const nazaj = razveljavi(s4, u('9:01'));
    assert.deepEqual([nazaj.predmeti, nazaj.prisotnosti], [[], s2.prisotnosti]);
  });
  test('mogoče je eno uro; nato ne več', () => {
    const s = dotiki(['7:00', 'admin']);
    assert.equal(lahkoRazveljavi(s, u('8:00')), true);
    assert.equal(lahkoRazveljavi(s, u('8:01')), false);
    assert.throws(() => razveljavi(s, u('8:01')), napaka('NI_RAZVELJAVITVE'));
    assert.equal(lahkoRazveljavi(novoStanje(), u('8:00')), false);
  });
  test('ohrani vrstni red prisotnosti', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'konec'], ['10:00', 'plan'], ['11:00', 'konec']);
    const brez = uveljavi(s, (st) => ({ prisotnosti: izbrisiPrisotnost(st.prisotnosti, s.prisotnosti[0].id) }), { zdaj: u('12:00'), opis: '', dovoljeniIzbrisi: [id(s, '7:00')] });
    assert.deepEqual(razveljavi(brez, u('12:01')).prisotnosti, s.prisotnosti);
  });
});

describe('razlike: shramba zapiše samo, kar se je spremenilo', () => {
  test('sprememba ene prisotnosti ne piše drugih', () => {
    const s1 = dotiki(['7:00', 'admin'], ['8:00', 'konec'], ['10:00', 'plan']);
    const s2 = dotik(s1, '11:00', 'sest');
    assert.deepEqual(razlike(s1.prisotnosti, s2.prisotnosti), { shrani: [s2.prisotnosti[1]], odstrani: [] });
  });
  test('izbris našteje odstranjene', () => {
    const s1 = dotiki(['7:00', 'admin'], ['8:00', 'konec'], ['10:00', 'plan']);
    assert.deepEqual(razlike(s1.prisotnosti, [s1.prisotnosti[0]]), { shrani: [], odstrani: [s1.prisotnosti[1].id] });
  });
});

describe('uvoz in starost varnostne kopije', () => {
  const DAN_MIN = 1440;
  test('uvoz zamenja vse podatke in ga je mogoče razveljaviti', () => {
    const moje = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    const tuje = dotiki(['10:00', 'plan'], ['11:00', 'sest', { predmet: 1 }]);
    const kopija = { prisotnosti: tuje.prisotnosti, dejavnosti: [{ id: 'plan', ime: 'Plan', skrita: false }], predmeti: [{ id: 1, ime: 'Stroj A', skrit: false }], izdelana: '2026-12-30T10:00:00.000Z' };
    const po = uvozi(moje, kopija, u('12:00'));
    assert.deepEqual([po.prisotnosti, po.dejavnosti, po.predmeti], [kopija.prisotnosti, kopija.dejavnosti, kopija.predmeti]);
    assert.equal(opozoriloKopije(po, u('12:00')), null);
    const nazaj = razveljavi(po, u('12:10'));
    assert.deepEqual([nazaj.prisotnosti, nazaj.dejavnosti, nazaj.predmeti, nazaj.kopija], [moje.prisotnosti, moje.dejavnosti, moje.predmeti, null]);
  });
  test('po obnovitvi velja datum iz kopije: vsebuje vse do tedaj, za novejše spremembe pa je stara', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    const po = uvozi(s, { ...s, izdelana: '2026-12-01T09:00:30.000Z' }, u('12:00'));
    assert.deepEqual(po.kopija, { ob: m('2026-12-01T09:00Z'), sprememb: po.sprememb });
    assert.deepEqual(opozoriloKopije(dotik(po, '13:00', 'plan'), u('13:00')), { dni: 30 });
    assert.equal(uvozi(s, { ...s, izdelana: null }, u('12:00')).kopija.ob, u('12:00'), 'datum kopije ni znan');
  });
  test('uvoz pokvarjenih zapisov ustavi, preden karkoli zamenja', () => {
    const s = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    const kopija = { prisotnosti: [{ ...s.prisotnosti[0], konec: u('6:00') }], dejavnosti: s.dejavnosti, predmeti: [], izdelana: null };
    assert.throws(() => uvozi(s, kopija, u('12:00')), napaka('NEVELJAVNO'));
  });
  test('brez zapisov ne opozarja; brez kopije začne opozarjati po 7 dneh od prvega zapisa', () => {
    assert.equal(opozoriloKopije(novoStanje(), u('7:00')), null);
    const s = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    assert.equal(opozoriloKopije(s, u('7:00') + 7 * DAN_MIN), null);
    assert.deepEqual(opozoriloKopije(s, u('7:00') + 7 * DAN_MIN + 1), { dni: null });
  });
  test('kopija, starejša od 7 dni, opozori samo, če so od takrat nove spremembe', () => {
    const s1 = dotiki(['7:00', 'admin'], ['8:00', 'konec']);
    const s2 = potrdiKopijo(s1, { ob: u('8:05'), sprememb: s1.sprememb });
    assert.equal(opozoriloKopije(s2, u('8:05') + 30 * DAN_MIN), null);
    const s3 = dotik(s2, '9:00', 'plan');
    assert.equal(opozoriloKopije(s3, u('8:05') + 7 * DAN_MIN), null);
    assert.deepEqual(opozoriloKopije(s3, u('8:05') + 7 * DAN_MIN + 1), { dni: 7 });
    assert.deepEqual(opozoriloKopije(s3, u('8:05') + 12 * DAN_MIN + 5), { dni: 12 });
  });
  test('zapis, narejen med pripravo in potrditvijo kopije, ne velja za shranjenega', () => {
    const s1 = dotiki(['7:00', 'admin']);
    const s2 = dotik(s1, '8:00', 'plan');
    const s3 = potrdiKopijo(s2, { ob: u('7:59'), sprememb: s1.sprememb });
    assert.deepEqual(opozoriloKopije(s3, u('7:59') + 8 * DAN_MIN), { dni: 8 });
  });
  test('potrditev kopije ne odvzame možnosti razveljavitve', () => {
    const s1 = dotiki(['7:00', 'admin'], ['8:00', 'plan']);
    const s2 = potrdiKopijo(s1, { ob: u('8:01'), sprememb: s1.sprememb });
    assert.equal(lahkoRazveljavi(s2, u('8:02')), true);
    assert.ok(s2.razlicica > s1.razlicica);
  });
});

describe('sPredmetom: projekt ali stroj vpišeš enkrat', () => {
  test('doda novega in vrne njegov id', () => {
    const { predmeti, id: novi } = sPredmetom([{ id: 4, ime: 'Stroj A', skrit: false }], '  Projekt   B ');
    assert.deepEqual(predmeti, [{ id: 4, ime: 'Stroj A', skrit: false }, { id: 5, ime: 'Projekt B', skrit: false }]);
    assert.equal(novi, 5);
  });
  test('isto ime z drugimi črkami in presledki je isti predmet', () => {
    const seznam = [{ id: 4, ime: 'Žaga 2', skrit: false }];
    const r = sPredmetom(seznam, ' žAGA  2');
    assert.equal(r.id, 4);
    assert.equal(r.predmeti, seznam);
  });
  test('prazno ime pomeni brez predmeta', () => {
    assert.deepEqual(sPredmetom([], '   '), { predmeti: [], id: null });
  });
  test('skriti predmet se ob ponovni uporabi spet pokaže', () => {
    assert.deepEqual(sPredmetom([{ id: 4, ime: 'Stroj A', skrit: true }], 'stroj a').predmeti, [{ id: 4, ime: 'Stroj A', skrit: false }]);
  });
});
