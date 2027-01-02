// Posebni primeri iz uporabnikovih zahtev, preizkušeni od zunaj.
//
// Edina podlaga je pogodba v docs/zasnova.md (razdelki 2, 3 in 4). Avtor testov kode v js/ ni bral,
// zato test, ki pade, kaže na razliko med pogodbo in izvedbo.
//
// - Pričakovane vrednosti so izračunane na roko in zapisane z izrecnim odmikom od UTC, zato izid
//   ni odvisen od časovnega pasu računalnika.
// - Kjer pogodba dopušča več razlag, test preverja samo tisto, kar drži pri vseh.
// - Vhodni podatki so globoko zamrznjeni: funkcija, ki bi spremenila argument, sproži TypeError.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { lokalno, minutaZdaj, minuteZaUro, razresiUro } from '../js/cas.js';
import {
  Napaka, dodaj, izbrisi, izbrisiPrisotnost, izvzemi, konecDela, najdi, odprta, odselOb, potrdi, preklopi,
  premakniOdhod, preveri, primerjaj, razdeli, tekoci, uredi, vmesOb, vprasanje,
} from '../js/prisotnost.js';
import {
  danPrisotnosti, nadaljuj, povzetekDneva, prisotnostiDneva, privzetiDan,
} from '../js/povzetek.js';
import { izdelajKopijo, preberiKopijo } from '../js/kopija.js';

// ---------------------------------------------------------------------------------------------
// Pomožne funkcije
// ---------------------------------------------------------------------------------------------

const PAS = 'Europe/Ljubljana';
const STROJ_A = 501;
const PROJEKT_B = 502;

/** Trenutek z izrecnim odmikom od UTC, npr. '2026-10-24T22:00+02:00' → minuta. */
function m(cas) {
  const ms = Date.parse(cas);
  if (!Number.isFinite(ms)) throw new Error(`Napaka v testu: »${cas}« ni čas.`);
  return Math.floor(ms / 60000);
}

/** Ura na navaden delovni dan: torek, 10. marca 2026, zimski čas. */
const DAN = '2026-03-10';
const t = (ura) => m(`${DAN}T${ura}+01:00`);

/** Dotik ploščice in dotik gumba »Odmor«. */
const delo = (dejavnost, lastnosti = {}) => ({ vrsta: 'delo', dejavnost, ...lastnosti });
const ODMOR = Object.freeze({ vrsta: 'odmor' });

function zamrzni(vrednost) {
  if (vrednost !== null && typeof vrednost === 'object') {
    Object.freeze(vrednost);
    Object.values(vrednost).forEach(zamrzni);
  }
  return vrednost;
}

const PRIVZETO = { izredno: false, predam: false, predmet: null, opomba: '' };

/** »Kaj teče« v podatkih testa: 'odmor', 'prazno' (nezabeleženo) ali id dejavnosti. */
const opravilo = (ime) => (ime === 'odmor' || ime === 'prazno'
  ? { vrsta: ime, dejavnost: null }
  : { vrsta: 'delo', dejavnost: ime });

let zadnjiId = 0;

/**
 * Prisotnost, sestavljena naravnost iz podatkov, torej brez funkcij, ki jih preizkušamo.
 * Zapisi so [[začetek, kaj, lastnosti], …]; konec = null pomeni, da zadnji še teče.
 */
function prisotnost(zapisi, konec, dodatno = {}) {
  const odseki = zapisi.map(([zacetek, ime, lastnosti]) => (
    { id: ++zadnjiId, zacetek, ...opravilo(ime), ...PRIVZETO, ...lastnosti }));
  return { id: ++zadnjiId, pas: PAS, konec, potrjeno: odseki.at(-1).zacetek, odseki, ...dodatno };
}

const seznam = (...prisotnosti) => zamrzni(prisotnosti);

/** Id edinega zapisa s to dejavnostjo (ali odmora oziroma nezabeleženega časa). */
function idZapisa(prisotnosti, ime) {
  const najdeni = prisotnosti.flatMap(({ odseki }) => odseki).filter((o) => (o.dejavnost ?? o.vrsta) === ime);
  assert.equal(najdeni.length, 1, `zapis »${ime}« mora biti v podatkih testa natanko eden`);
  return najdeni[0].id;
}

/** Minuta kot berljiv čas UTC, da je razlika v izpisu testa razumljiva. */
const utc = (minuta) => (Number.isInteger(minuta)
  ? `${new Date(minuta * 60000).toISOString().slice(0, 16)}Z`
  : minuta);

/** Vsota iz razdelka 2 in enoličnost id-jev iz razdelka 3, po katerikoli spremembi. */
function preveriPravila(prisotnosti, zdaj) {
  preveri(prisotnosti);

  const idji = prisotnosti.flatMap((p) => [p.id, ...p.odseki.map(({ id }) => id)]);
  assert.ok(idji.every((id) => Number.isInteger(id) && id > 0), 'vsak id je naravno število');
  assert.equal(new Set(idji).size, idji.length, 'vsi id-ji so različni');

  // Dan izračunamo z Intl, ne s funkcijo, ki jo preizkušamo ('sv-SE' zapiše datum kot 2026-03-10).
  const poDnevih = Map.groupBy(prisotnosti, ({ pas, odseki }) => (
    new Intl.DateTimeFormat('sv-SE', { timeZone: pas, dateStyle: 'short' }).format(odseki[0].zacetek * 60000)));
  for (const [dan, tegaDne] of poDnevih) {
    const povzetek = povzetekDneva(prisotnosti, dan, zdaj);
    const odPrihodaDoOdhoda = tegaDne.map((p) => (p.konec ?? zdaj) - p.odseki[0].zacetek);
    assert.deepEqual(povzetek.prisotnosti.map(({ minut }) => minut), odPrihodaDoOdhoda, `prisotnosti dne ${dan}`);
    assert.deepEqual(
      povzetek.prisotnosti.map(({ odseki }) => odseki.reduce((vsota, { minut }) => vsota + minut, 0)),
      odPrihodaDoOdhoda,
      `zapisi in nezabeležen čas dne ${dan} se morajo sešteti v čas od prihoda do odhoda`,
    );
    const skupaj = odPrihodaDoOdhoda.reduce((vsota, minut) => vsota + minut, 0);
    assert.equal(povzetek.prisotnost, skupaj, `prisotnost dne ${dan}`);
    assert.equal(povzetek.delo + povzetek.odmor + povzetek.prazno, skupaj, `vsota po vrstah dne ${dan}`);
  }
}

/**
 * Stanje mora biti natanko tako: za vsako prisotnost [[od, do, kaj, lastnosti], …], kjer do = null
 * pomeni, da zapis teče. Hkrati preveri vsoto. Vrne zamrznjen seznam za naslednji korak.
 */
function preveriStanje(prisotnosti, zdaj, pricakovano) {
  const dejansko = prisotnosti.map(({ odseki, konec }) => odseki.map((o, i) => ({
    od: utc(o.zacetek),
    do: utc(i + 1 < odseki.length ? odseki[i + 1].zacetek : konec),
    vrsta: o.vrsta,
    dejavnost: o.dejavnost,
    izredno: o.izredno,
    predam: o.predam,
    predmet: o.predmet,
    opomba: o.opomba,
    ...('nepotrjeno' in o && { nepotrjeno: o.nepotrjeno }),
  })));
  assert.deepEqual(dejansko, pricakovano.map((zapisi) => zapisi.map(([od, do_, ime, lastnosti]) => (
    { od: utc(od), do: utc(do_), ...opravilo(ime), ...PRIVZETO, ...lastnosti }))));
  preveriPravila(prisotnosti, zdaj);
  return zamrzni(prisotnosti);
}

/** Zapis v seznamu, ki ga vrne primerjaj: ime in čas. */
const zapis = (ime, od, do_) => ({ ime, od: utc(od), do: utc(do_) });
const popis = (vnosi) => vnosi.toSorted((a, b) => a.od - b.od)
  .map(({ odsek, od, do: do_ }) => zapis(odsek.dejavnost ?? odsek.vrsta, od, do_));

/** Zapisi, ki bi jih popravek izbrisal in zaradi katerih mora aplikacija prej vprašati. */
const izbrisani = (prej, potem, zdaj) => popis(primerjaj(prej, potem, zdaj).izbrisani);

/** Klic mora biti zavrnjen s to kodo (ali z eno od naštetih). Vrne podatke napake. */
function zavrne(koda, klic, opis = '') {
  let napaka;
  try {
    klic();
  } catch (ujeta) {
    napaka = ujeta;
  }
  assert.ok(napaka, `${opis} pričakovana je napaka ${koda}, klic pa je uspel`);
  if (napaka.koda === undefined) throw napaka; // navadno sesutje naj se pokaže s svojo sledjo
  assert.ok([koda].flat().includes(napaka.koda), `${opis} pričakovana je napaka ${koda}, prišla pa je ${napaka.koda}`);
  return napaka.podatki;
}

// ---------------------------------------------------------------------------------------------
// Beleženje
// ---------------------------------------------------------------------------------------------

describe('Dotik ploščice, prihod in odhod', () => {
  test('prvi dotik je prihod in začne edini zapis', () => {
    const p = preklopi(seznam(), delo('planiranje'), t('07:00'), PAS);

    preveriStanje(p, t('07:00'), [[[t('07:00'), null, 'planiranje']]]);
    assert.equal(p[0].pas, PAS);
    assert.equal(p[0].potrjeno, t('07:00'));
  });

  test('dotik druge ploščice konča prejšnji zapis in začne novega brez njegovih oznak, stroja in opombe', () => {
    const lastnosti = { izredno: true, predam: true, predmet: STROJ_A, opomba: 'menjava tesnila' };
    const prej = seznam(prisotnost([[t('07:00'), 'vzdrzevanje', lastnosti]], null));

    const potem = preklopi(prej, delo('sestanek'), t('08:30'), PAS);

    preveriStanje(potem, t('08:30'), [[
      [t('07:00'), t('08:30'), 'vzdrzevanje', lastnosti],
      [t('08:30'), null, 'sestanek'],
    ]]);
    assert.equal(idZapisa(potem, 'vzdrzevanje'), idZapisa(prej, 'vzdrzevanje'));
    assert.equal(potem[0].potrjeno, t('08:30'));
  });

  test('po vsakem dotiku teče natanko en zapis, po »Konec dela« nobeden', () => {
    const tecejo = (p, zdaj) => povzetekDneva(p, DAN, zdaj).prisotnosti
      .flatMap(({ odseki }) => odseki).filter(({ tece }) => tece).map(({ od }) => od);

    let p = seznam();
    for (const [ura, novo] of [
      ['07:00', delo('vzdrzevanje')],
      ['07:20', delo('sestanek', { izredno: true })],
      ['09:30', ODMOR],
      ['10:00', delo('planiranje')],
    ]) {
      p = zamrzni(preklopi(p, novo, t(ura), PAS));
      assert.deepEqual(tecejo(p, t(ura)), [t(ura)]);
      assert.equal(tekoci(p).zacetek, t(ura));
    }
    p = konecDela(p, t('13:40'));

    assert.deepEqual(tecejo(p, t('13:40')), []);
    assert.equal(tekoci(p), null);
    assert.equal(odprta(p), null);
    preveriStanje(p, t('13:40'), [[
      [t('07:00'), t('07:20'), 'vzdrzevanje'],
      [t('07:20'), t('09:30'), 'sestanek', { izredno: true }],
      [t('09:30'), t('10:00'), 'odmor'],
      [t('10:00'), t('13:40'), 'planiranje'],
    ]]);
  });

  test('brez prihoda ni ne odmora ne odhoda', () => {
    const poOdhodu = seznam(prisotnost([[t('07:00'), 'planiranje']], t('15:00')));

    for (const p of [seznam(), poOdhodu]) {
      zavrne('NI_PRISOTNOSTI', () => preklopi(p, ODMOR, t('15:30'), PAS));
      zavrne('NI_PRISOTNOSTI', () => konecDela(p, t('15:30')));
    }
    assert.throws(() => konecDela(poOdhodu, t('15:30')), Napaka);
  });
});

describe('Dva dotika v isti minuti', () => {
  test('velja drugi dotik, napačni ne pusti sledi', () => {
    const prej = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('08:00'), 'sestanek']], null));
    const potem = preklopi(prej, delo('nadzor'), t('08:00'), PAS);

    preveriStanje(potem, t('08:00'), [[
      [t('07:00'), t('08:00'), 'planiranje'],
      [t('08:00'), null, 'nadzor'],
    ]]);
    // Napačni dotik ni trajal niti minute, zato ni izbrisan zapis in aplikacija ne sprašuje.
    assert.deepEqual(izbrisani(prej, potem, t('08:00')), []);

    // Enako pri prihodu: zamenja se dejavnost, ura prihoda ostane.
    const prihod = seznam(prisotnost([[t('07:00'), 'planiranje']], null));
    preveriStanje(preklopi(prihod, delo('nadzor'), t('07:00'), PAS), t('07:00'), [[
      [t('07:00'), null, 'nadzor'],
    ]]);
  });

  test('po vrnitvi na prejšnje opravilo njegov zapis teče naprej, kot da napačnega dotika ni bilo', () => {
    const lastnosti = { izredno: true, predmet: STROJ_A, opomba: 'menjava tesnila' };
    const prej = seznam(prisotnost([
      [t('07:00'), 'vzdrzevanje', lastnosti],
      [t('08:00'), 'sestanek'],
    ], null));

    for (const novo of [
      delo('vzdrzevanje'), // dotik ploščice
      delo('vzdrzevanje', { izredno: true, predam: false, predmet: STROJ_A }), // »Nadaljuj«
    ]) {
      const potem = preklopi(prej, novo, t('08:00'), PAS);
      preveriStanje(potem, t('08:00'), [[[t('07:00'), null, 'vzdrzevanje', lastnosti]]]);
      assert.equal(tekoci(potem).id, idZapisa(prej, 'vzdrzevanje'));
    }

    // Napačen dotik med odmorom.
    const medOdmorom = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('09:00'), 'odmor'],
      [t('09:20'), 'sestanek'],
    ], null));
    preveriStanje(preklopi(medOdmorom, ODMOR, t('09:20'), PAS), t('09:20'), [[
      [t('07:00'), t('09:00'), 'planiranje'],
      [t('09:00'), null, 'odmor'],
    ]]);
  });

  test('ista dejavnost z drugačno oznako ni vrnitev, ampak nov zapis', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'vzdrzevanje', { izredno: true }],
      [t('08:00'), 'sestanek'],
    ], null));

    const potem = preklopi(prej, delo('vzdrzevanje', { izredno: false }), t('08:00'), PAS);

    preveriStanje(potem, t('08:00'), [[
      [t('07:00'), t('08:00'), 'vzdrzevanje', { izredno: true }],
      [t('08:00'), null, 'vzdrzevanje'],
    ]]);

    // Pravilo o vrnitvi velja samo v isti minuti: poznejši dotik iste ploščice je nov zapis.
    const tece = seznam(prisotnost([[t('07:00'), 'planiranje']], null));
    preveriStanje(preklopi(tece, delo('planiranje'), t('07:30'), PAS), t('07:30'), [[
      [t('07:00'), t('07:30'), 'planiranje'],
      [t('07:30'), null, 'planiranje'],
    ]]);

    // Tudi nezabeležen čas ni opravilo, h kateremu bi se odmor lahko vrnil.
    const poBrisanju = seznam(prisotnost([[t('07:00'), 'prazno'], [t('08:00'), 'sestanek']], null));
    preveriStanje(preklopi(poBrisanju, ODMOR, t('08:00'), PAS), t('08:00'), [[
      [t('07:00'), t('08:00'), 'prazno'],
      [t('08:00'), null, 'odmor'],
    ]]);
  });

  test('dotik v minuti odhoda odhod prekliče, minuto pozneje je nov prihod', () => {
    const prej = seznam(prisotnost([[t('12:00'), 'planiranje']], t('15:00')));

    const ob15 = preklopi(prej, delo('sestanek'), t('15:00'), PAS);
    preveriStanje(ob15, t('15:00'), [[
      [t('12:00'), t('15:00'), 'planiranje'],
      [t('15:00'), null, 'sestanek'],
    ]]);
    assert.equal(ob15[0].id, prej[0].id);

    // Ista ploščica: opravilo teče naprej v isti prisotnosti. Ali je to en zapis ali dva, pogodba ne pove.
    const nazaj = preklopi(prej, delo('planiranje'), t('15:00'), PAS);
    assert.deepEqual(nazaj.map(({ id, konec }) => [id, konec]), [[prej[0].id, null]]);
    assert.equal(tekoci(nazaj).dejavnost, 'planiranje');
    preveriPravila(nazaj, t('15:10'));

    preveriStanje(preklopi(prej, delo('sestanek'), t('15:01'), PAS), t('15:01'), [
      [[t('12:00'), t('15:00'), 'planiranje']],
      [[t('15:01'), null, 'sestanek']],
    ]);
  });

  test('»Konec dela« v minuti zadnjega dotika ne pusti zapisa brez trajanja', () => {
    const dvaZapisa = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('10:00'), 'sestanek']], null));
    preveriStanje(konecDela(dvaZapisa, t('10:00')), t('10:00'), [[
      [t('07:00'), t('10:00'), 'planiranje'],
    ]]);

    // Prihod in »Konec dela« v isti minuti: prisotnosti ni bilo.
    const samoPrihod = seznam(prisotnost([[t('07:00'), 'planiranje']], null));
    assert.deepEqual(konecDela(samoPrihod, t('07:00')), []);
  });
});

describe('Ura telefona skoči nazaj', () => {
  const tece = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('08:00'), 'sestanek']], null));

  test('dotik 1 ali 2 minuti pred začetkom zapisa velja za isto minuto, 3 minute so napaka', () => {
    for (const ura of ['07:59', '07:58']) {
      preveriStanje(preklopi(tece, delo('nadzor'), t(ura), PAS), t('08:00'), [[
        [t('07:00'), t('08:00'), 'planiranje'],
        [t('08:00'), null, 'nadzor'],
      ]]);
    }
    zavrne('URA_NAZAJ', () => preklopi(tece, delo('nadzor'), t('07:57'), PAS));
  });

  test('enako velja za »Konec dela« in za dotik po odhodu', () => {
    const poOdhodu = seznam(prisotnost([[t('07:00'), 'planiranje']], t('08:00')));

    for (const ura of ['07:59', '07:58']) {
      preveriStanje(konecDela(tece, t(ura)), t('08:00'), [[
        [t('07:00'), t('08:00'), 'planiranje'],
      ]]);
      preveriStanje(preklopi(poOdhodu, delo('nadzor'), t(ura), PAS), t('08:00'), [[
        [t('07:00'), t('08:00'), 'planiranje'],
        [t('08:00'), null, 'nadzor'],
      ]]);
    }
    zavrne('URA_NAZAJ', () => konecDela(tece, t('07:57')));
    zavrne('URA_NAZAJ', () => preklopi(poOdhodu, delo('nadzor'), t('07:57'), PAS));
  });
});

describe('Trajanje iz shranjenega začetka', () => {
  test('zapis pravilno teče naprej, tudi če je bila aplikacija zaprta ali telefon ugasnjen', () => {
    // Sekunde se odrežejo: dotik ob 7:00:40 je 7:00, pogled ob 9:47:59 je 9:47.
    const prihod = minutaZdaj(Date.parse('2026-03-10T07:00:40+01:00'));
    const pogled = minutaZdaj(Date.parse('2026-03-10T09:47:59.999+01:00'));
    assert.deepEqual([prihod, pogled], [t('07:00'), t('09:47')]);

    // Med shranjevanjem in ponovnim zagonom se ne izvede ničesar.
    const shranjeno = JSON.stringify(preklopi(seznam(), delo('planiranje'), prihod, PAS));
    const poZagonu = zamrzni(JSON.parse(shranjeno));

    const [danes] = povzetekDneva(poZagonu, DAN, pogled).prisotnosti;
    assert.equal(danes.minut, 167); // od 7:00 do 9:47 je 2 h 47 min
    assert.equal(danes.odseki[0].minut, 167);
    assert.equal(danes.prihod, t('07:00'));
    assert.equal(danes.odhod, null);
    assert.equal(danes.tece, true);

    preveriStanje(preklopi(poZagonu, delo('sestanek'), pogled, PAS), pogled, [[
      [t('07:00'), t('09:47'), 'planiranje'],
      [t('09:47'), null, 'sestanek'],
    ]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Dnevi, noči in časovni pasovi
// ---------------------------------------------------------------------------------------------

describe('Nočna izmena od 22. do 6. ure', () => {
  for (const noc of [
    {
      ime: 'navadna noč traja 8 ur',
      dan: '2026-03-10',
      naslednji: '2026-03-11',
      dotiki: ['2026-03-10T22:00+01:00', '2026-03-11T01:30+01:00', '2026-03-11T02:30+01:00'],
      odhod: '2026-03-11T06:00+01:00',
      minute: [210, 60, 210],
      skupaj: 480,
    },
    {
      ime: 'noč na 29. marec 2026 (premik na poletni čas) traja 7 ur',
      dan: '2026-03-28',
      naslednji: '2026-03-29',
      dotiki: [
        '2026-03-28T22:00+01:00', '2026-03-29T01:30+01:00', '2026-03-29T01:59+01:00', '2026-03-29T03:00+02:00',
      ],
      odhod: '2026-03-29T06:00+02:00',
      minute: [210, 29, 1, 180], // od 1:59 do 3:00 mine samo 1 minuta
      skupaj: 420,
    },
    {
      ime: 'noč na 25. oktober 2026 (premik na zimski čas) traja 9 ur',
      dan: '2026-10-24',
      naslednji: '2026-10-25',
      dotiki: [
        '2026-10-24T22:00+02:00', '2026-10-25T01:30+02:00', '2026-10-25T02:30+02:00', '2026-10-25T02:30+01:00',
      ],
      odhod: '2026-10-25T06:00+01:00',
      minute: [210, 60, 60, 210], // od prve do druge 2:30 mine cela ura
      skupaj: 540,
    },
  ]) {
    test(`${noc.ime} in v celoti spada k dnevu prihoda`, () => {
      const dejavnosti = ['nadzor', 'vzdrzevanje', 'planiranje', 'administracija'];
      const odhod = m(noc.odhod);
      let p = seznam();
      noc.dotiki.forEach((dotik, i) => {
        p = zamrzni(preklopi(p, delo(dejavnosti[i]), m(dotik), PAS));
      });
      p = zamrzni(konecDela(p, odhod));

      assert.equal(p.length, 1);
      assert.equal(danPrisotnosti(p[0]), noc.dan);
      const povzetek = povzetekDneva(p, noc.dan, odhod);
      assert.deepEqual(povzetek.prisotnosti[0].odseki.map(({ minut }) => minut), noc.minute);
      assert.equal(povzetek.prisotnost, noc.skupaj);
      assert.equal(povzetek.delo, noc.skupaj);

      assert.deepEqual(prisotnostiDneva(p, noc.naslednji), []);
      assert.equal(povzetekDneva(p, noc.naslednji, odhod).prisotnost, 0);
      preveriPravila(p, odhod);
    });
  }

  test('izmena čez konec meseca in čez novo leto ostane v dnevu prihoda', () => {
    const p = seznam(
      prisotnost([[m('2026-01-31T22:00+01:00'), 'nadzor']], m('2026-02-01T06:00+01:00')),
      prisotnost([[m('2026-12-31T22:00+01:00'), 'nadzor']], m('2027-01-01T06:00+01:00')),
    );
    const zdaj = m('2027-01-02T12:00+01:00');

    assert.deepEqual(p.map(danPrisotnosti), ['2026-01-31', '2026-12-31']);
    assert.deepEqual(
      ['2026-01-31', '2026-02-01', '2026-12-31', '2027-01-01'].map((dan) => povzetekDneva(p, dan, zdaj).prisotnost),
      [480, 0, 480, 0],
    );
  });

  test('dokler izmena teče in še do konca dneva, ko se konča, je prikazan dan prihoda', () => {
    const prihod = m('2026-03-10T22:00+01:00');
    const poPolnoci = m('2026-03-11T02:15+01:00');
    const tece = seznam(prisotnost([[prihod, 'nadzor']], null));
    const koncana = seznam(prisotnost([[prihod, 'nadzor']], m('2026-03-11T06:00+01:00')));

    assert.equal(privzetiDan(tece, poPolnoci, PAS), '2026-03-10');
    assert.equal(povzetekDneva(tece, '2026-03-10', poPolnoci).prisotnost, 255); // 4 h 15 min
    assert.equal(privzetiDan(koncana, m('2026-03-11T06:05+01:00'), PAS), '2026-03-10');
    assert.equal(privzetiDan(koncana, m('2026-03-12T06:05+01:00'), PAS), '2026-03-12');
  });
});

describe('Vpis ure', () => {
  test('2:30 v noči na 29. marec 2026 ne obstaja', () => {
    const izmena = { od: m('2026-03-28T22:00+01:00'), do: m('2026-03-29T06:00+02:00') };

    assert.deepEqual(minuteZaUro('2026-03-29', 2, 30, PAS), []);
    assert.deepEqual(razresiUro('2:30', izmena, PAS), { napaka: 'ni-ure' });
    // Zadnja minuta pred premikom in prva po njem obstajata.
    assert.deepEqual(razresiUro('1:59', izmena, PAS), { minuta: m('2026-03-29T01:59+01:00') });
    assert.deepEqual(razresiUro('3:00', izmena, PAS), { minuta: m('2026-03-29T03:00+02:00') });
  });

  test('2:30 v noči na 25. oktober 2026 se zgodi dvakrat, zato je treba izbrati', () => {
    const od = m('2026-10-24T22:00+02:00');
    const do_ = m('2026-10-25T06:00+01:00');
    const prva = m('2026-10-25T02:30+02:00');
    const druga = m('2026-10-25T02:30+01:00');

    assert.deepEqual(minuteZaUro('2026-10-25', 2, 30, PAS), [prva, druga]);
    assert.deepEqual(razresiUro('2:30', { od, do: do_ }, PAS), { izbira: [prva, druga] });
    assert.deepEqual(razresiUro('2:30', { od, do: do_, blizu: druga }, PAS), { izbira: [prva, druga] });

    // 1:59 pred podvojeno uro in 3:00 po njej se zgodita samo enkrat.
    assert.deepEqual(razresiUro('1:59', { od, do: do_ }, PAS), { minuta: m('2026-10-25T01:59+02:00') });
    assert.deepEqual(razresiUro('3:00', { od, do: do_ }, PAS), { minuta: m('2026-10-25T03:00+01:00') });
    // Če je v dovoljenem času samo ena od obeh 2:30, izbira ni potrebna.
    assert.deepEqual(razresiUro('2:30', { od, do: m('2026-10-25T02:10+01:00') }, PAS), { minuta: prva });
    assert.deepEqual(razresiUro('2:30', { od: m('2026-10-25T02:50+02:00'), do: do_ }, PAS), { minuta: druga });
  });

  test('v nočni izmeni ura po polnoči pomeni naslednji dan, ura zunaj izmene pa je zavrnjena', () => {
    const izmena = { od: m('2026-03-10T22:00+01:00'), do: m('2026-03-11T06:00+01:00') };

    assert.deepEqual(razresiUro('22', izmena, PAS), { minuta: m('2026-03-10T22:00+01:00') });
    assert.deepEqual(razresiUro('23:15', izmena, PAS), { minuta: m('2026-03-10T23:15+01:00') });
    assert.deepEqual(razresiUro('1:15', izmena, PAS), { minuta: m('2026-03-11T01:15+01:00') });
    assert.deepEqual(razresiUro('6', izmena, PAS), { minuta: m('2026-03-11T06:00+01:00') });
    assert.deepEqual(razresiUro('6:01', izmena, PAS), { napaka: 'izven' });
    assert.deepEqual(razresiUro('zjutraj', izmena, PAS), { napaka: 'oblika' });

    // Če dovoljeni čas obsega 7:00 dveh dni, velja prva oziroma tista, ki je bliže popravljanemu času.
    const dolgoOkno = { od: m('2026-03-10T20:00+01:00'), do: m('2026-03-12T10:00+01:00') };
    const blizu = m('2026-03-12T08:00+01:00');
    assert.deepEqual(razresiUro('7:00', dolgoOkno, PAS), { minuta: m('2026-03-11T07:00+01:00') });
    assert.deepEqual(razresiUro('7:00', { ...dolgoOkno, blizu }, PAS), { minuta: m('2026-03-12T07:00+01:00') });
  });

  test('v drugem časovnem pasu velja tamkajšnji premik ure', () => {
    // V Londonu isto noč manjka 1:30, 2:30 pa obstaja; jeseni se dvakrat zgodi 1:30.
    assert.deepEqual(minuteZaUro('2026-03-29', 1, 30, 'Europe/London'), []);
    assert.deepEqual(minuteZaUro('2026-03-29', 2, 30, 'Europe/London'), [m('2026-03-29T02:30+01:00')]);
    assert.deepEqual(
      minuteZaUro('2026-10-25', 1, 30, 'Europe/London'),
      [m('2026-10-25T01:30+01:00'), m('2026-10-25T01:30+00:00')],
    );
    // V New Yorku se ura premakne teden dni pozneje.
    const izmena = { od: m('2026-10-31T22:00-04:00'), do: m('2026-11-01T06:00-05:00') };
    assert.deepEqual(
      razresiUro('1:30', izmena, 'America/New_York'),
      { izbira: [m('2026-11-01T01:30-04:00'), m('2026-11-01T01:30-05:00')] },
    );
  });
});

describe('Drug časovni pas', () => {
  test('o dnevu odloča krajevni čas prihoda, tudi če naslednji dotik pride iz drugega pasu', () => {
    const prihod = m('2026-03-10T23:30+00:00'); // v Londonu 23:30, v Ljubljani že 0:30 naslednjega dne
    const vLondonu = zamrzni(preklopi(seznam(), delo('sestanek'), prihod, 'Europe/London'));
    const vLjubljani = preklopi(seznam(), delo('sestanek'), prihod, 'Europe/Ljubljana');

    assert.equal(danPrisotnosti(vLondonu[0]), '2026-03-10');
    assert.equal(danPrisotnosti(vLjubljani[0]), '2026-03-11');

    const poVrnitvi = preklopi(vLondonu, delo('planiranje'), m('2026-03-11T02:00+01:00'), 'Europe/Ljubljana');
    assert.equal(poVrnitvi.length, 1);
    assert.equal(poVrnitvi[0].pas, 'Europe/London');
    assert.equal(danPrisotnosti(poVrnitvi[0]), '2026-03-10');
  });

  test('izid ni odvisen od pasu, na katerega je nastavljena naprava', (okolje) => {
    const prvotni = process.env.TZ;
    okolje.after(() => {
      if (prvotni === undefined) delete process.env.TZ;
      else process.env.TZ = prvotni;
    });
    const izmena = zamrzni(prisotnost([[m('2026-10-24T22:00+02:00'), 'nadzor']], m('2026-10-25T06:00+01:00')));

    for (const pasNaprave of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      process.env.TZ = pasNaprave;
      assert.equal(danPrisotnosti(izmena), '2026-10-24', pasNaprave);
      assert.deepEqual(
        lokalno(m('2026-10-25T02:30+01:00'), PAS),
        { leto: 2026, mesec: 10, dan: 25, ura: 2, minuta: 30 },
        pasNaprave,
      );
      assert.deepEqual(minuteZaUro('2026-03-29', 2, 30, PAS), [], pasNaprave);
      assert.deepEqual(
        minuteZaUro('2026-10-25', 2, 30, PAS),
        [m('2026-10-25T02:30+02:00'), m('2026-10-25T02:30+01:00')],
        pasNaprave,
      );
    }
  });
});

describe('Več prihodov v enem dnevu', () => {
  test('klic zvečer je nov prihod istega dne, čas med prisotnostma ni nezabeležen', () => {
    const poOdhodu = seznam(prisotnost([[t('07:00'), 'vzdrzevanje']], t('15:00')));
    const klic = zamrzni(preklopi(poOdhodu, delo('vzdrzevanje', { izredno: true }), t('19:40'), PAS));
    const potem = konecDela(klic, t('20:25'));

    preveriStanje(potem, t('21:00'), [
      [[t('07:00'), t('15:00'), 'vzdrzevanje']],
      [[t('19:40'), t('20:25'), 'vzdrzevanje', { izredno: true }]],
    ]);
    const povzetek = povzetekDneva(potem, DAN, t('21:00'));
    assert.equal(povzetek.prisotnosti.length, 2);
    assert.equal(povzetek.prisotnost, 525); // 480 + 45
    assert.equal(povzetek.prazno, 0);
    assert.deepEqual(povzetek.poDejavnosti, [
      { dejavnost: 'vzdrzevanje', minut: 525, izredno: 45, predam: 0, zapisov: 2, najdaljsi: 480 },
    ]);
  });

  test('klic, začet pred polnočjo, v celoti spada k staremu dnevu, klic ob polnoči pa k novemu', () => {
    const p = seznam(
      prisotnost([[t('07:00'), 'planiranje']], t('15:00')),
      prisotnost([[t('23:30'), 'vzdrzevanje']], m('2026-03-11T00:45+01:00')),
      prisotnost([[m('2026-03-12T00:00+01:00'), 'vzdrzevanje']], m('2026-03-12T00:40+01:00')),
    );
    const zdaj = m('2026-03-12T08:00+01:00');

    const poDnevih = ['2026-03-10', '2026-03-11', '2026-03-12'].map((dan) => (
      [prisotnostiDneva(p, dan).map(({ id }) => id), povzetekDneva(p, dan, zdaj).prisotnost]));
    assert.deepEqual(poDnevih, [
      [[p[0].id, p[1].id], 555], // 480 + 75
      [[], 0],
      [[p[2].id], 40],
    ]);
    assert.deepEqual(
      lokalno(m('2026-03-12T00:00+01:00'), PAS),
      { leto: 2026, mesec: 3, dan: 12, ura: 0, minuta: 0 },
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Pozabljeni dotiki
// ---------------------------------------------------------------------------------------------

describe('Vprašanje ob pozabljenem dotiku', () => {
  // Uporabnikov primer: zadnji dotik ob 14:20, odhod ob 15:05 brez »Konec dela«, klic ob 19:40.
  const oznake = { predam: true, predmet: PROJEKT_B, opomba: 'poročilo' };
  const brezOdhoda = seznam(prisotnost([
    [t('07:00'), 'planiranje'],
    [t('10:30'), 'sestanek'],
    [t('14:20'), 'administracija', oznake],
  ], null));
  const poKlicu = seznam(prisotnost([
    [t('07:00'), 'planiranje'],
    [t('10:30'), 'sestanek'],
    [t('14:20'), 'administracija', { ...oznake, nepotrjeno: true }],
    [t('19:40'), 'vzdrzevanje', { izredno: true }],
  ], null));
  const doZadnjegaDotika = [
    [t('07:00'), t('10:30'), 'planiranje'],
    [t('10:30'), t('14:20'), 'sestanek'],
  ];

  // Zapis, ki je sledil nepotrjenemu, je bil izbrisan.
  const zIzbrisanim = seznam(prisotnost([
    [t('07:00'), 'administracija', { nepotrjeno: true }],
    [t('12:00'), 'prazno'],
    [t('13:00'), 'nadzor'],
    [t('13:30'), 'planiranje'],
  ], t('14:00')));

  // Dolg dan s svežimi dotiki: 12 ur po prihodu je 18:00.
  const dolgDan = seznam(prisotnost([
    [t('06:00'), 'planiranje'],
    [t('09:30'), 'sestanek'],
    [t('13:00'), 'nadzor'],
    [t('16:30'), 'administracija'],
  ], null));

  test('pride natanko 4 ure po zadnjem dotiku in ne predlaga ure', () => {
    assert.equal(vprasanje(brezOdhoda, t('18:19')), null);
    assert.deepEqual(vprasanje(brezOdhoda, t('18:20')), {
      vrsta: 'tece',
      razlog: 'dotik',
      prisotnostId: brezOdhoda[0].id,
      odsekId: idZapisa(brezOdhoda, 'administracija'),
      od: t('14:20'),
      do: null,
    });
    // Ista meja odloči, ali naslednji dotik prejšnji zapis označi kot nepotrjen.
    const oznaka = (ura) => preklopi(brezOdhoda, delo('nadzor'), t(ura), PAS)[0].odseki[2].nepotrjeno;
    assert.deepEqual([oznaka('18:19'), oznaka('18:20')], [undefined, true]);

    const pozabljenOdmor = seznam(prisotnost([[t('08:00'), 'planiranje'], [t('11:00'), 'odmor']], null));
    assert.equal(vprasanje(pozabljenOdmor, t('15:00')).odsekId, idZapisa(pozabljenOdmor, 'odmor'));
  });

  test('pride natanko 12 ur po prihodu, čeprav je zadnji dotik svež', () => {
    assert.equal(vprasanje(dolgDan, t('17:59')), null);
    assert.deepEqual(vprasanje(dolgDan, t('18:00')), {
      vrsta: 'tece',
      razlog: 'prihod',
      prisotnostId: dolgDan[0].id,
      odsekId: idZapisa(dolgDan, 'administracija'),
      od: t('16:30'),
      do: null,
    });
    const oznaka = (ura) => preklopi(dolgDan, ODMOR, t(ura), PAS)[0].odseki[3].nepotrjeno;
    assert.deepEqual([oznaka('17:59'), oznaka('18:00')], [undefined, true]);
  });

  test('ne zadrži novega dela: klic ob 19:40 steče takoj, pozabljeni zapis čaka na odgovor', () => {
    const potem = preklopi(brezOdhoda, delo('vzdrzevanje', { izredno: true }), t('19:40'), PAS);

    preveriStanje(potem, t('19:40'), [[
      ...doZadnjegaDotika,
      [t('14:20'), t('19:40'), 'administracija', { ...oznake, nepotrjeno: true }],
      [t('19:40'), null, 'vzdrzevanje', { izredno: true }],
    ]]);
    assert.deepEqual(vprasanje(potem, t('19:41')), {
      vrsta: 'koncan',
      razlog: null,
      prisotnostId: potem[0].id,
      odsekId: idZapisa(brezOdhoda, 'administracija'),
      od: t('14:20'),
      do: t('19:40'),
    });
  });

  test('»Konec dela« ob 19:40 prisotnost zaključi takoj, pozabljeni zapis pa čaka na odgovor', () => {
    const zdaj = t('19:40');
    const pozabljeni = idZapisa(brezOdhoda, 'administracija');
    const napacniDotik = zamrzni(preklopi(brezOdhoda, delo('nadzor'), zdaj, PAS));

    // V drugem primeru je bil v isti minuti pred »Konec dela« še napačen dotik. Vprašanje ostane.
    for (const prej of [brezOdhoda, napacniDotik]) {
      const potem = preveriStanje(konecDela(prej, zdaj), zdaj, [[
        ...doZadnjegaDotika,
        [t('14:20'), zdaj, 'administracija', { ...oznake, nepotrjeno: true }],
      ]]);
      assert.deepEqual(vprasanje(potem, t('19:41')), {
        vrsta: 'koncan',
        razlog: null,
        prisotnostId: potem[0].id,
        odsekId: pozabljeni,
        od: t('14:20'),
        do: zdaj,
      });
      preveriStanje(odselOb(potem, pozabljeni, t('15:05'), t('19:41')), t('19:41'), [[
        ...doZadnjegaDotika,
        [t('14:20'), t('15:05'), 'administracija', oznake],
      ]]);
    }

    // Meji sta isti kot pri dotiku: 4 ure po zadnjem dotiku in 12 ur po prihodu.
    const oznaka = (p, ura) => konecDela(p, t(ura))[0].odseki.at(-1).nepotrjeno;
    assert.deepEqual([oznaka(brezOdhoda, '18:19'), oznaka(brezOdhoda, '18:20')], [undefined, true]);
    assert.deepEqual([oznaka(dolgDan, '17:59'), oznaka(dolgDan, '18:00')], [undefined, true]);
  });

  test('vrnitev na pozabljeno opravilo v isti minuti ni odgovor: steče nov zapis, pozabljeni čaka naprej', () => {
    const zdaj = t('19:40');
    const pozabljeni = idZapisa(brezOdhoda, 'administracija');

    // Pred vrnitvijo je bil v isti minuti napačen dotik ali »Konec dela«.
    for (const prej of [preklopi(brezOdhoda, delo('nadzor'), zdaj, PAS), konecDela(brezOdhoda, zdaj)]) {
      const potem = preveriStanje(preklopi(zamrzni(prej), delo('administracija'), zdaj, PAS), zdaj, [[
        ...doZadnjegaDotika,
        [t('14:20'), zdaj, 'administracija', { ...oznake, nepotrjeno: true }],
        [zdaj, null, 'administracija'],
      ]]);
      assert.equal(vprasanje(potem, t('19:41')).odsekId, pozabljeni);

      // 4 ure se štejejo od dotika, ki je odgovor tudi na vprašanje po 12 urah (ob 19:00).
      const potrjen = potrdi(potem, pozabljeni, t('19:41'));
      assert.equal(vprasanje(potrjen, t('23:39')), null);
      assert.equal(vprasanje(potrjen, t('23:40')).razlog, 'dotik');
    }
  });

  test('»Drži« pri tekočem zapisu: časi ostanejo, 4 ure se štejejo znova', () => {
    const potem = potrdi(dolgDan, idZapisa(dolgDan, 'administracija'), t('18:10'));

    preveriStanje(potem, t('18:10'), [[
      [t('06:00'), t('09:30'), 'planiranje'],
      [t('09:30'), t('13:00'), 'sestanek'],
      [t('13:00'), t('16:30'), 'nadzor'],
      [t('16:30'), null, 'administracija'],
    ]]);
    assert.equal(vprasanje(potem, t('18:10')), null); // vprašanje po 12 urah se ne ponovi
    assert.equal(vprasanje(potem, t('22:09')), null);
    assert.equal(vprasanje(potem, t('22:10')).razlog, 'dotik');
  });

  test('»Odšel sem ob 15:05« pri tekočem zapisu: prisotnost se konča ob 15:05', () => {
    const pozabljeni = idZapisa(brezOdhoda, 'administracija');
    const potem = odselOb(brezOdhoda, pozabljeni, t('15:05'), t('18:30'));

    preveriStanje(potem, t('18:30'), [[
      ...doZadnjegaDotika,
      [t('14:20'), t('15:05'), 'administracija', oznake],
    ]]);
    assert.equal(vprasanje(potem, t('18:30')), null);
    // Odhod je lahko najpozneje zdaj.
    assert.equal(odselOb(brezOdhoda, pozabljeni, t('18:30'), t('18:30'))[0].konec, t('18:30'));
  });

  test('»Začel sem kaj drugega ob 15:05« pri tekočem zapisu: drugo delo teče naprej', () => {
    const pozabljeni = idZapisa(brezOdhoda, 'administracija');
    const potem = vmesOb(brezOdhoda, pozabljeni, t('15:05'), delo('nadzor', { predmet: STROJ_A }), t('18:30'));

    preveriStanje(potem, t('18:30'), [[
      ...doZadnjegaDotika,
      [t('14:20'), t('15:05'), 'administracija', oznake],
      [t('15:05'), null, 'nadzor', { predmet: STROJ_A }],
    ]]);
    assert.equal(vprasanje(potem, t('18:30')), null);
    // Dokler prisotnost traja, mora nekaj teči.
    zavrne('TEKOCI', () => vmesOb(brezOdhoda, pozabljeni, t('15:05'), null, t('18:30')));
  });

  test('»Drži« pri končanem zapisu: časi ostanejo, vprašanje za tekoči zapis se ne odloži', () => {
    const potem = potrdi(poKlicu, idZapisa(poKlicu, 'administracija'), t('19:50'));

    preveriStanje(potem, t('19:50'), [[
      ...doZadnjegaDotika,
      [t('14:20'), t('19:40'), 'administracija', oznake],
      [t('19:40'), null, 'vzdrzevanje', { izredno: true }],
    ]]);
    assert.equal(vprasanje(potem, t('23:39')), null);
    assert.equal(vprasanje(potem, t('23:40')).odsekId, idZapisa(poKlicu, 'vzdrzevanje'));
  });

  test('»Odšel sem ob 15:05« pri končanem zapisu: klic dobi svoj prihod ob 19:40', () => {
    const zdaj = t('19:50');
    const pozabljeni = idZapisa(poKlicu, 'administracija');
    const potem = odselOb(poKlicu, pozabljeni, t('15:05'), zdaj);

    preveriStanje(potem, zdaj, [
      [...doZadnjegaDotika, [t('14:20'), t('15:05'), 'administracija', oznake]],
      [[t('19:40'), null, 'vzdrzevanje', { izredno: true }]],
    ]);
    assert.equal(potem[1].pas, PAS);
    assert.deepEqual(izbrisani(poKlicu, potem, zdaj), []);
    assert.equal(vprasanje(potem, zdaj), null);
    const povzetek = povzetekDneva(potem, DAN, zdaj);
    assert.equal(povzetek.prisotnost, 495); // od 7:00 do 15:05 je 485 minut, klic traja 10
    assert.equal(povzetek.prazno, 0);

    // Najpoznejši možni odhod je konec zapisa: prisotnosti se stikata.
    const ob1940 = odselOb(poKlicu, pozabljeni, t('19:40'), zdaj);
    assert.deepEqual(ob1940.map((p) => [p.odseki[0].zacetek, p.konec]), [[t('07:00'), t('19:40')], [t('19:40'), null]]);
  });

  test('»Odšel sem« naslednje jutro: vsak dan dobi svojo prisotnost, nezabeležen čas po odhodu odpade', () => {
    const jutro = m('2026-03-11T06:55+01:00');
    const zdaj = m('2026-03-11T07:00+01:00');
    const poDotiku = zamrzni(preklopi(brezOdhoda, delo('nadzor'), jutro, PAS));
    const potem = odselOb(poDotiku, vprasanje(poDotiku, zdaj).odsekId, t('15:05'), zdaj);

    preveriStanje(potem, zdaj, [
      [...doZadnjegaDotika, [t('14:20'), t('15:05'), 'administracija', oznake]],
      [[jutro, null, 'nadzor']],
    ]);
    assert.deepEqual(potem.map(danPrisotnosti), ['2026-03-10', '2026-03-11']);

    // Nova prisotnost se začne s prvim pravim zapisom, ne z nezabeleženim časom pred njim.
    preveriStanje(odselOb(zIzbrisanim, idZapisa(zIzbrisanim, 'administracija'), t('10:00'), t('15:00')), t('15:00'), [
      [[t('07:00'), t('10:00'), 'administracija']],
      [[t('13:00'), t('13:30'), 'nadzor'], [t('13:30'), t('14:00'), 'planiranje']],
    ]);
  });

  test('»Začel sem kaj drugega ob 15:05« pri končanem zapisu: vmes je drugo delo ali nezabeleženo', () => {
    const zdaj = t('19:50');
    for (const [novo, vmes] of [[delo('nadzor'), 'nadzor'], [null, 'prazno']]) {
      const potem = vmesOb(poKlicu, idZapisa(poKlicu, 'administracija'), t('15:05'), novo, zdaj);

      preveriStanje(potem, zdaj, [[
        ...doZadnjegaDotika,
        [t('14:20'), t('15:05'), 'administracija', oznake],
        [t('15:05'), t('19:40'), vmes],
        [t('19:40'), null, 'vzdrzevanje', { izredno: true }],
      ]]);
      assert.equal(vprasanje(potem, zdaj), null);
      // Od 15:05 do 19:40 je 275 minut.
      assert.equal(povzetekDneva(potem, DAN, zdaj).prazno, novo === null ? 275 : 0);
    }

    // Nezabeležen čas se združi s tistim, ki je za njim že bil.
    const sosednja = vmesOb(zIzbrisanim, idZapisa(zIzbrisanim, 'administracija'), t('10:00'), null, zdaj);
    preveriStanje(sosednja, zdaj, [[
      [t('07:00'), t('10:00'), 'administracija'],
      [t('10:00'), t('13:00'), 'prazno'],
      [t('13:00'), t('13:30'), 'nadzor'],
      [t('13:30'), t('14:00'), 'planiranje'],
    ]]);
  });

  test('več vprašanj hkrati: najprej tekoči zapis, nato nepotrjeni od zadnjega k starejšim', () => {
    const p = seznam(
      prisotnost([
        [m('2026-03-09T08:00+01:00'), 'planiranje', { nepotrjeno: true }],
        [m('2026-03-09T13:00+01:00'), 'sestanek'],
      ], m('2026-03-09T14:00+01:00')),
      prisotnost([[t('07:00'), 'administracija', { nepotrjeno: true }], [t('12:00'), 'nadzor']], null),
    );
    const [planiranje, administracija, nadzor] = ['planiranje', 'administracija', 'nadzor']
      .map((ime) => idZapisa(p, ime));

    // Za tekoči nadzor je čas za vprašanje šele ob 16:00, do takrat je na vrsti zadnji nepotrjeni zapis.
    assert.equal(vprasanje(p, t('15:59')).odsekId, administracija);
    const zdaj = t('16:00');
    assert.deepEqual(vprasanje(p, zdaj), {
      vrsta: 'tece', razlog: 'dotik', prisotnostId: p[1].id, odsekId: nadzor, od: t('12:00'), do: null,
    });
    // Naslednji dotik označi tudi nadzor, čeprav prejšnje vprašanje še čaka.
    const poDotiku = preklopi(p, delo('nabava'), zdaj, PAS);
    assert.deepEqual(poDotiku[1].odseki.map(({ nepotrjeno }) => nepotrjeno), [true, true, undefined]);

    // Odgovori po vrsti: nadzor, administracija in še planiranje iz zaključene prisotnosti prejšnjega dne.
    const poPrvem = zamrzni(potrdi(p, nadzor, zdaj));
    assert.equal(vprasanje(poPrvem, zdaj).odsekId, administracija);
    const poDrugem = zamrzni(potrdi(poPrvem, administracija, zdaj));
    assert.deepEqual(vprasanje(poDrugem, zdaj), {
      vrsta: 'koncan',
      razlog: null,
      prisotnostId: p[0].id,
      odsekId: planiranje,
      od: m('2026-03-09T08:00+01:00'),
      do: m('2026-03-09T13:00+01:00'),
    });
    assert.equal(vprasanje(potrdi(poDrugem, planiranje, zdaj), zdaj), null);
  });
});

// ---------------------------------------------------------------------------------------------
// Popravki
// ---------------------------------------------------------------------------------------------

describe('»Začel sem prej«', () => {
  test('premakne začetek za 5, 15, 30 ali 60 minut in za toliko skrajša prejšnji zapis', () => {
    const prej = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('09:00'), 'sestanek']], null));
    const zdaj = t('09:10');

    for (const zacetek of ['08:55', '08:45', '08:30', '08:00']) {
      const potem = uredi(prej, idZapisa(prej, 'sestanek'), { od: t(zacetek) }, zdaj);
      preveriStanje(potem, zdaj, [[
        [t('07:00'), t(zacetek), 'planiranje'],
        [t(zacetek), null, 'sestanek'],
      ]]);
      assert.deepEqual(izbrisani(prej, potem, zdaj), []);
    }
  });

  test('odstrani zapise, ki jih v celoti pokrije, primerjaj pa našteje natanko te', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'nadzor'],
      [t('08:10'), 'nabava'],
      [t('08:20'), 'sestanek'],
    ], null));
    const zdaj = t('08:25');
    const nadzor = zapis('nadzor', t('08:00'), t('08:10'));
    const nabava = zapis('nabava', t('08:10'), t('08:20'));

    for (const [zacetek, pricakovano] of [
      ['08:15', []], // nabava je samo krajša
      ['08:10', [nabava]], // natanko do začetka nabave
      ['08:05', [nabava]],
      ['08:00', [nadzor, nabava]], // na točno uro
      ['07:50', [nadzor, nabava]],
    ]) {
      const potem = uredi(prej, idZapisa(prej, 'sestanek'), { od: t(zacetek) }, zdaj);
      assert.deepEqual(izbrisani(prej, potem, zdaj), pricakovano, `začetek ob ${zacetek}`);
    }

    const potem = uredi(prej, idZapisa(prej, 'sestanek'), { od: t('07:50') }, zdaj);
    preveriStanje(potem, zdaj, [[
      [t('07:00'), t('07:50'), 'planiranje'],
      [t('07:50'), null, 'sestanek'],
    ]]);
    const { spremenjeni, novi } = primerjaj(prej, potem, zdaj);
    assert.deepEqual(popis(spremenjeni), [
      zapis('planiranje', t('07:00'), t('07:50')),
      zapis('sestanek', t('07:50'), zdaj),
    ]);
    assert.deepEqual(popis(spremenjeni.map(({ odsek, prejOd, prejDo }) => ({ odsek, od: prejOd, do: prejDo }))), [
      zapis('planiranje', t('07:00'), t('08:00')),
      zapis('sestanek', t('08:20'), zdaj),
    ]);
    assert.deepEqual(novi, []);
  });

  test('ne seže čez prejšnji odhod, dotakne pa se ga lahko', () => {
    const prej = seznam(
      prisotnost([[t('07:00'), 'planiranje']], t('15:00')),
      prisotnost([[t('15:20'), 'vzdrzevanje']], null),
    );
    const klic = idZapisa(prej, 'vzdrzevanje');
    const zdaj = t('15:25');

    assert.equal(zavrne('PREKRIVANJE', () => uredi(prej, klic, { od: t('14:50') }, zdaj)).meja, t('15:00'));
    zavrne('PREKRIVANJE', () => uredi(prej, klic, { od: t('14:59') }, zdaj));
    preveriStanje(uredi(prej, klic, { od: t('15:00') }, zdaj), zdaj, [
      [[t('07:00'), t('15:00'), 'planiranje']],
      [[t('15:00'), null, 'vzdrzevanje']],
    ]);
  });

  test('pri prvem zapisu premakne prihod, po potrebi tudi v prejšnji dan', () => {
    const zjutraj = seznam(prisotnost([[t('07:00'), 'planiranje']], null));
    preveriStanje(uredi(zjutraj, idZapisa(zjutraj, 'planiranje'), { od: t('06:30') }, t('07:10')), t('07:10'), [[
      [t('06:30'), null, 'planiranje'],
    ]]);

    // Začetek pred prihodom pokrije tudi prvi zapis, zato ga primerjaj imenuje.
    const dvaZapisa = seznam(prisotnost([[t('07:00'), 'administracija'], [t('07:10'), 'sestanek']], null));
    const prejPrihoda = uredi(dvaZapisa, idZapisa(dvaZapisa, 'sestanek'), { od: t('06:55') }, t('07:20'));
    preveriStanje(prejPrihoda, t('07:20'), [[[t('06:55'), null, 'sestanek']]]);
    assert.deepEqual(izbrisani(dvaZapisa, prejPrihoda, t('07:20')), [
      zapis('administracija', t('07:00'), t('07:10')),
    ]);

    // Dotik ob 0:10, v resnici začetek ob 23:40: prisotnost pripada prejšnjemu dnevu.
    const poPolnoci = seznam(prisotnost([[m('2026-03-11T00:10+01:00'), 'vzdrzevanje']], null));
    const zdaj = m('2026-03-11T00:20+01:00');
    const potem = uredi(poPolnoci, idZapisa(poPolnoci, 'vzdrzevanje'), { od: t('23:40') }, zdaj);
    assert.equal(danPrisotnosti(poPolnoci[0]), '2026-03-11');
    assert.equal(danPrisotnosti(potem[0]), '2026-03-10');
    preveriPravila(potem, zdaj);
  });
});

describe('»Končal sem prej«', () => {
  test('premakne odhod in odstrani zapise, ki bi se začeli ob njem ali po njem', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('14:00'), 'sestanek'],
      [t('14:50'), 'administracija'],
    ], t('15:10')));
    const zdaj = t('15:15');
    const sestanek = zapis('sestanek', t('14:00'), t('14:50'));
    const administracija = zapis('administracija', t('14:50'), t('15:10'));

    for (const [odhod, pricakovano] of [
      ['14:55', []],
      ['14:50', [administracija]],
      ['14:40', [administracija]],
      ['14:00', [sestanek, administracija]],
    ]) {
      const potem = premakniOdhod(prej, prej[0].id, t(odhod), zdaj);
      assert.equal(potem[0].konec, t(odhod));
      assert.deepEqual(izbrisani(prej, potem, zdaj), pricakovano, `odhod ob ${odhod}`);
      preveriPravila(potem, zdaj);
    }
    preveriStanje(premakniOdhod(prej, prej[0].id, t('14:40'), zdaj), zdaj, [[
      [t('07:00'), t('14:00'), 'planiranje'],
      [t('14:00'), t('14:40'), 'sestanek'],
    ]]);
  });

  test('odhod ostane med prihodom in naslednjo prisotnostjo', () => {
    const prej = seznam(
      prisotnost([[t('07:00'), 'planiranje']], t('15:00')),
      prisotnost([[t('19:40'), 'vzdrzevanje']], null),
    );
    const [dopoldne, klic] = prej.map(({ id }) => id);
    const zdaj = t('20:00');

    zavrne('VRSTNI_RED', () => premakniOdhod(prej, dopoldne, t('07:00'), zdaj));
    zavrne('VRSTNI_RED', () => premakniOdhod(prej, dopoldne, t('06:50'), zdaj));
    zavrne('TEKOCI', () => premakniOdhod(prej, klic, t('19:50'), zdaj));
    // Do klica ga je mogoče podaljšati, čezenj ne; isto velja za konec zadnjega zapisa.
    assert.equal(zavrne('PREKRIVANJE', () => premakniOdhod(prej, dopoldne, t('19:45'), zdaj)).meja, t('19:40'));
    assert.equal(
      zavrne('PREKRIVANJE', () => uredi(prej, idZapisa(prej, 'planiranje'), { do: t('19:45') }, zdaj)).meja,
      t('19:40'),
    );
    preveriStanje(premakniOdhod(prej, dopoldne, t('19:40'), zdaj), zdaj, [
      [[t('07:00'), t('19:40'), 'planiranje']],
      [[t('19:40'), null, 'vzdrzevanje']],
    ]);
  });
});

describe('Popravek zapisa', () => {
  const trije = seznam(prisotnost([
    [t('07:00'), 'planiranje'],
    [t('08:00'), 'sestanek'],
    [t('09:00'), 'nadzor'],
  ], t('10:00')));
  const zdaj = t('12:00');

  test('premik skupne meje en zapis podaljša in drugega skrajša, na robu pa premakne prihod ali odhod', () => {
    // Nove meje so prihod, konec planiranja, konec sestanka in odhod.
    for (const [ime, cas, [prihod, prva, druga, odhod]] of [
      ['sestanek', { od: t('08:20') }, ['07:00', '08:20', '09:00', '10:00']],
      ['sestanek', { do: t('08:45') }, ['07:00', '08:00', '08:45', '10:00']],
      ['sestanek', { od: t('07:45'), do: t('09:15') }, ['07:00', '07:45', '09:15', '10:00']],
      ['planiranje', { od: t('06:45') }, ['06:45', '08:00', '09:00', '10:00']],
      ['nadzor', { do: t('10:20') }, ['07:00', '08:00', '09:00', '10:20']],
    ]) {
      const potem = uredi(trije, idZapisa(trije, ime), cas, zdaj);
      preveriStanje(potem, zdaj, [[
        [t(prihod), t(prva), 'planiranje'],
        [t(prva), t(druga), 'sestanek'],
        [t(druga), t(odhod), 'nadzor'],
      ]]);
      assert.deepEqual(izbrisani(trije, potem, zdaj), []);
    }
  });

  test('podaljšanje čez sosednji zapis tega odstrani, primerjaj pa ga imenuje', () => {
    for (const konec of ['09:00', '09:30']) { // natanko do konca sestanka in čez njega
      const potem = uredi(trije, idZapisa(trije, 'planiranje'), { do: t(konec) }, zdaj);
      preveriStanje(potem, zdaj, [[
        [t('07:00'), t(konec), 'planiranje'],
        [t(konec), t('10:00'), 'nadzor'],
      ]]);
      assert.deepEqual(izbrisani(trije, potem, zdaj), [zapis('sestanek', t('08:00'), t('09:00'))]);
    }
    // Čez odhod: izgineta oba naslednja zapisa, odhod pa se premakne skupaj s koncem popravljenega.
    const cezOdhod = uredi(trije, idZapisa(trije, 'planiranje'), { do: t('10:30') }, zdaj);
    preveriStanje(cezOdhod, zdaj, [[[t('07:00'), t('10:30'), 'planiranje']]]);
    assert.deepEqual(izbrisani(trije, cezOdhod, zdaj), [
      zapis('sestanek', t('08:00'), t('09:00')),
      zapis('nadzor', t('09:00'), t('10:00')),
    ]);

    // Nezabeležen čas ni zapis, zato ga sosed sme zapolniti brez vprašanja.
    const zVrzeljo = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'prazno'],
      [t('09:00'), 'nadzor'],
    ], t('10:00')));
    const zapolnjeno = uredi(zVrzeljo, idZapisa(zVrzeljo, 'planiranje'), { do: t('09:00') }, zdaj);
    preveriStanje(zapolnjeno, zdaj, [[
      [t('07:00'), t('09:00'), 'planiranje'],
      [t('09:00'), t('10:00'), 'nadzor'],
    ]]);
    assert.deepEqual(izbrisani(zVrzeljo, zapolnjeno, zdaj), []);
  });

  test('zapis ne more preskočiti soseda, edini zapis v prisotnosti pa se sme premakniti na prost čas', () => {
    zavrne('PREMIK', () => uredi(trije, idZapisa(trije, 'planiranje'), { od: t('08:30'), do: t('08:45') }, zdaj));
    zavrne('PREMIK', () => uredi(trije, idZapisa(trije, 'nadzor'), { od: t('07:15'), do: t('07:45') }, zdaj));

    const klicInDelo = seznam(
      prisotnost([[t('05:00'), 'vzdrzevanje']], t('05:30')),
      prisotnost([[t('07:00'), 'planiranje']], t('10:00')),
    );
    const klic = idZapisa(klicInDelo, 'vzdrzevanje');
    preveriStanje(uredi(klicInDelo, klic, { od: t('11:00'), do: t('11:30') }, zdaj), zdaj, [
      [[t('07:00'), t('10:00'), 'planiranje']],
      [[t('11:00'), t('11:30'), 'vzdrzevanje']],
    ]);
    zavrne('PREKRIVANJE', () => uredi(klicInDelo, klic, { od: t('08:00'), do: t('08:30') }, zdaj));
  });

  test('sprememba lastnosti ne premakne časov, sprememba v odmor pa počisti oznaki in stroj', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'vzdrzevanje', { predam: true, predmet: STROJ_A }],
    ], null));
    const popravljen = idZapisa(prej, 'vzdrzevanje');

    const izredno = preveriStanje(uredi(prej, popravljen, { lastnosti: { izredno: true } }, t('08:10')), t('08:10'), [[
      [t('07:00'), t('08:00'), 'planiranje'],
      [t('08:00'), null, 'vzdrzevanje', { izredno: true, predam: true, predmet: STROJ_A }],
    ]]);
    for (const [lastnosti, pricakovano] of [
      [{ dejavnost: 'nadzor' }, ['nadzor', { izredno: true, predam: true, predmet: STROJ_A }]],
      [{ predam: false, predmet: null, opomba: 'pregled' }, ['vzdrzevanje', { izredno: true, opomba: 'pregled' }]],
      [{ vrsta: 'odmor' }, ['odmor']],
    ]) {
      preveriStanje(uredi(izredno, popravljen, { lastnosti }, t('08:15')), t('08:15'), [[
        [t('07:00'), t('08:00'), 'planiranje'],
        [t('08:00'), null, ...pricakovano],
      ]]);
    }
  });

  test('nov konec je hkrati odgovor na vprašanje', () => {
    const koncan = seznam(prisotnost([
      [t('07:00'), 'planiranje', { nepotrjeno: true }],
      [t('12:00'), 'sestanek'],
    ], null));
    const poPopravku = uredi(koncan, idZapisa(koncan, 'planiranje'), { do: t('11:30') }, t('12:30'));
    preveriStanje(poPopravku, t('12:30'), [[
      [t('07:00'), t('11:30'), 'planiranje'],
      [t('11:30'), null, 'sestanek'],
    ]]);
    assert.equal(vprasanje(poPopravku, t('12:30')), null);
    // Ko zapisa ni več, ni več o čem spraševati.
    assert.equal(vprasanje(izbrisi(koncan, idZapisa(koncan, 'planiranje')), t('12:30')), null);

    // Kar konca ne spremeni, ni odgovor.
    const izredno = uredi(koncan, idZapisa(koncan, 'planiranje'), { lastnosti: { izredno: true } }, t('12:30'));
    assert.equal(vprasanje(izredno, t('12:30')).odsekId, idZapisa(koncan, 'planiranje'));

    // Pri tekočem zapisu popravek velja kot nov dotik: od 11:50 spet tečejo 4 ure.
    const tece = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('08:00'), 'nadzor']], null));
    const nadzor = idZapisa(tece, 'nadzor');
    const poZacelSemPrej = uredi(tece, nadzor, { od: t('07:55') }, t('11:50'));
    assert.equal(vprasanje(poZacelSemPrej, t('15:49')), null);
    assert.equal(vprasanje(poZacelSemPrej, t('15:50')).razlog, 'dotik');
    // Ko vprašanje že čaka, ga popravek ne zapre.
    assert.equal(vprasanje(uredi(tece, nadzor, { od: t('07:55') }, t('12:10')), t('12:10')).razlog, 'dotik');
  });

  test('premik meje za več kot 60 minut ne podaljša soseda: vmes ostane nezabeleženo', () => {
    // 15:05 odhod domov brez »Konec dela«, ob 18:20 klic, ki traja do 19:30.
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('14:30'), 'administracija'],
      [t('18:20'), 'vzdrzevanje'],
    ], t('19:30')));
    const zvecer = t('20:00');
    const konecObPetih = preveriStanje(uredi(prej, idZapisa(prej, 'administracija'), { do: t('15:05') }, zvecer), zvecer, [[
      [t('07:00'), t('14:30'), 'planiranje'],
      [t('14:30'), t('15:05'), 'administracija'],
      [t('15:05'), t('18:20'), 'prazno'],
      [t('18:20'), t('19:30'), 'vzdrzevanje'],
    ]]);
    assert.deepEqual(izbrisani(prej, konecObPetih, zvecer), []);

    // »Od … do … nisem bil v službi«: dan ima dva prihoda, čas med njima ne šteje v prisotnost.
    const dvaPrihoda = preveriStanje(izvzemi(konecObPetih, idZapisa(konecObPetih, 'prazno')), zvecer, [
      [[t('07:00'), t('14:30'), 'planiranje'], [t('14:30'), t('15:05'), 'administracija']],
      [[t('18:20'), t('19:30'), 'vzdrzevanje']],
    ]);
    const dan = povzetekDneva(dvaPrihoda, DAN, zvecer);
    assert.deepEqual([dan.prisotnost, dan.delo, dan.prazno], [555, 555, 0]);
  });
});

describe('Razdelitev zapisa', () => {
  test('nastaneta dva zapisa z enakimi lastnostmi, prvi obdrži id', () => {
    const lastnosti = { izredno: true, predam: true, predmet: STROJ_A, opomba: 'menjava tesnila' };
    const zakljucena = seznam(prisotnost([[t('07:00'), 'vzdrzevanje', lastnosti]], t('09:00')));
    const potem = razdeli(zakljucena, idZapisa(zakljucena, 'vzdrzevanje'), t('08:15'), t('10:00'));

    preveriStanje(potem, t('10:00'), [[
      [t('07:00'), t('08:15'), 'vzdrzevanje', lastnosti],
      [t('08:15'), t('09:00'), 'vzdrzevanje', lastnosti],
    ]]);
    assert.equal(potem[0].odseki[0].id, idZapisa(zakljucena, 'vzdrzevanje'));

    // Tekoči zapis se sme razdeliti tudi v tem trenutku.
    const tece = seznam(prisotnost([[t('07:00'), 'vzdrzevanje', lastnosti]], null));
    preveriStanje(razdeli(tece, idZapisa(tece, 'vzdrzevanje'), t('08:30'), t('08:30')), t('08:30'), [[
      [t('07:00'), t('08:30'), 'vzdrzevanje', lastnosti],
      [t('08:30'), null, 'vzdrzevanje', lastnosti],
    ]]);
  });
});

describe('Dodajanje zapisa', () => {
  test('znotraj drugega zapisa: tega razreže na dva, prvi del obdrži id', () => {
    const lastnosti = { predam: true, predmet: PROJEKT_B, opomba: 'priprava remonta' };
    const prej = seznam(prisotnost([[t('07:00'), 'planiranje', lastnosti]], t('12:00')));
    const potem = dodaj(prej, delo('sestanek', { izredno: true }), t('09:00'), t('09:30'), t('13:00'), PAS);

    preveriStanje(potem, t('13:00'), [[
      [t('07:00'), t('09:00'), 'planiranje', lastnosti],
      [t('09:00'), t('09:30'), 'sestanek', { izredno: true }],
      [t('09:30'), t('12:00'), 'planiranje', lastnosti],
    ]]);
    assert.equal(potem[0].odseki[0].id, idZapisa(prej, 'planiranje'));
    const razlika = primerjaj(prej, potem, t('13:00'));
    assert.deepEqual(razlika.izbrisani, []);
    assert.deepEqual(popis(razlika.spremenjeni), [zapis('planiranje', t('07:00'), t('09:00'))]);
    assert.deepEqual(popis(razlika.novi), [
      zapis('sestanek', t('09:00'), t('09:30')),
      zapis('planiranje', t('09:30'), t('12:00')),
    ]);
  });

  test('čez več zapisov: pokrite odstrani, robna skrajša, primerjaj pa našteje odstranjene', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'sestanek'],
      [t('08:30'), 'prazno'], // nezabeležen čas ni zapis, zato ga primerjaj ne našteje
      [t('09:00'), 'nadzor'],
      [t('10:00'), 'administracija'],
    ], t('11:00')));
    const potem = dodaj(prej, delo('vzdrzevanje'), t('07:30'), t('10:30'), t('12:00'), PAS);

    preveriStanje(potem, t('12:00'), [[
      [t('07:00'), t('07:30'), 'planiranje'],
      [t('07:30'), t('10:30'), 'vzdrzevanje'],
      [t('10:30'), t('11:00'), 'administracija'],
    ]]);
    assert.deepEqual(izbrisani(prej, potem, t('12:00')), [
      zapis('sestanek', t('08:00'), t('08:30')),
      zapis('nadzor', t('09:00'), t('10:00')),
    ]);
  });

  test('na robu prisotnosti: soseda skrajša ali prisotnost podaljša', () => {
    const prej = seznam(prisotnost([[t('07:00'), 'planiranje']], t('12:00')));

    for (const [od, do_, pricakovano] of [
      // znotraj, tik ob prihodu in tik pred odhodom
      ['07:00', '07:30', [['07:00', '07:30', 'sestanek'], ['07:30', '12:00', 'planiranje']]],
      ['11:30', '12:00', [['07:00', '11:30', 'planiranje'], ['11:30', '12:00', 'sestanek']]],
      // čez rob
      ['06:30', '07:30', [['06:30', '07:30', 'sestanek'], ['07:30', '12:00', 'planiranje']]],
      ['11:30', '12:30', [['07:00', '11:30', 'planiranje'], ['11:30', '12:30', 'sestanek']]],
      // zunaj, vendar v stiku
      ['06:30', '07:00', [['06:30', '07:00', 'sestanek'], ['07:00', '12:00', 'planiranje']]],
      ['12:00', '12:30', [['07:00', '12:00', 'planiranje'], ['12:00', '12:30', 'sestanek']]],
    ]) {
      const potem = dodaj(prej, delo('sestanek'), t(od), t(do_), t('13:00'), PAS);
      preveriStanje(potem, t('13:00'), [pricakovano.map(([a, b, ime]) => [t(a), t(b), ime])]);
      assert.deepEqual(izbrisani(prej, potem, t('13:00')), [], `dodano od ${od} do ${do_}`);
    }
  });

  test('zunaj vseh prisotnosti: zapis za pretekli dan dobi svojo, seznam ostane urejen po prihodu', () => {
    const ponedeljek = [m('2026-03-09T07:00+01:00'), m('2026-03-09T15:00+01:00')];
    const sreda = [m('2026-03-11T07:00+01:00'), null];
    const prej = seznam(
      prisotnost([[ponedeljek[0], 'planiranje']], ponedeljek[1]),
      prisotnost([[sreda[0], 'nadzor']], sreda[1]),
    );
    const zdaj = m('2026-03-11T08:00+01:00');
    const lastnosti = { predmet: PROJEKT_B, opomba: 'dogovor o rokih' };
    const potem = dodaj(prej, delo('sestanek', lastnosti), t('08:00'), t('10:00'), zdaj, PAS);

    preveriStanje(potem, zdaj, [
      [[...ponedeljek, 'planiranje']],
      [[t('08:00'), t('10:00'), 'sestanek', lastnosti]],
      [[...sreda, 'nadzor']],
    ]);
    assert.equal(potem[1].pas, PAS);
    assert.equal(povzetekDneva(potem, DAN, zdaj).delo, 120);
  });

  test('med dvema prisotnostma: združi ju v eno', () => {
    const zdaj = t('15:00');

    for (const konec of [null, t('14:00')]) { // druga prisotnost še traja ali pa je že zaključena
      const prej = seznam(
        prisotnost([[t('07:00'), 'planiranje']], t('12:00')),
        prisotnost([[t('13:00'), 'nadzor']], konec),
      );
      for (const [od, do_] of [['12:00', '13:00'], ['11:30', '13:30']]) {
        const potem = dodaj(prej, delo('sestanek'), t(od), t(do_), zdaj, PAS);
        preveriStanje(potem, zdaj, [[
          [t('07:00'), t(od), 'planiranje'],
          [t(od), t(do_), 'sestanek'],
          [t(do_), konec, 'nadzor'],
        ]]);
        assert.deepEqual(izbrisani(prej, potem, zdaj), []);
      }
    }
  });

  test('v tekoči zapis, npr. pozabljen odmor: zapis po dodanem teče naprej z istimi oznakami', () => {
    const prej = seznam(prisotnost([[t('07:00'), 'planiranje', { izredno: true }]], null));
    const zdaj = t('10:00');

    // Dodani zapis sme segati tudi do tega trenutka; prisotnost ostane odprta.
    for (const [od, do_] of [['08:00', '08:30'], ['09:30', '10:00']]) {
      const potem = dodaj(prej, { vrsta: 'odmor', opomba: 'malica' }, t(od), t(do_), zdaj, PAS);
      preveriStanje(potem, zdaj, [[
        [t('07:00'), t(od), 'planiranje', { izredno: true }],
        [t(od), t(do_), 'odmor', { opomba: 'malica' }],
        [t(do_), null, 'planiranje', { izredno: true }],
      ]]);
      assert.deepEqual(izbrisani(prej, potem, zdaj), []);
    }
  });
});

describe('Brisanje', () => {
  test('prvi, srednji ali zadnji zapis postane nezabeležen čas, prihod in odhod ostaneta', () => {
    const vrstice = [
      [t('07:00'), t('08:00'), 'planiranje'],
      [t('08:00'), t('09:00'), 'sestanek'],
      [t('09:00'), t('10:00'), 'nadzor'],
    ];
    const prej = seznam(prisotnost(vrstice.map(([od, , ime]) => [od, ime]), t('10:00')));
    const zdaj = t('12:00');

    for (const izbrisana of vrstice) {
      const potem = izbrisi(prej, idZapisa(prej, izbrisana[2]));
      preveriStanje(potem, zdaj, [vrstice.map((vrstica) => (
        vrstica === izbrisana ? [vrstica[0], vrstica[1], 'prazno'] : vrstica))]);
      assert.equal(povzetekDneva(potem, DAN, zdaj).prazno, 60);
      assert.deepEqual(izbrisani(prej, potem, zdaj), [zapis(izbrisana[2], izbrisana[0], izbrisana[1])]);
    }
  });

  test('sosednji izbrisani zapisi se združijo v en nezabeležen čas', () => {
    const prej = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'sestanek'],
      [t('09:00'), 'nadzor'],
      [t('10:00'), 'nabava'],
    ], t('11:00')));
    const poBrisanju = (...imena) => imena.reduce((p, ime) => zamrzni(izbrisi(p, idZapisa(p, ime))), prej);

    preveriStanje(poBrisanju('sestanek', 'nadzor'), t('12:00'), [[
      [t('07:00'), t('08:00'), 'planiranje'],
      [t('08:00'), t('10:00'), 'prazno'],
      [t('10:00'), t('11:00'), 'nabava'],
    ]]);
    // Srednji zapis med dvema nezabeleženima časoma poveže oba.
    preveriStanje(poBrisanju('planiranje', 'nadzor', 'sestanek'), t('12:00'), [[
      [t('07:00'), t('10:00'), 'prazno'],
      [t('10:00'), t('11:00'), 'nabava'],
    ]]);
  });

  test('tekočega zapisa ni mogoče izbrisati, nezabeleženega časa pa ne izbrisati ne urejati', () => {
    const p = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'prazno'],
      [t('08:30'), 'sestanek'],
    ], null));

    zavrne('TEKOCI', () => izbrisi(p, idZapisa(p, 'sestanek')));
    zavrne('PRAZNO', () => izbrisi(p, idZapisa(p, 'prazno')));
    zavrne('PRAZNO', () => uredi(p, idZapisa(p, 'prazno'), { do: t('08:20') }, t('09:00')));
  });

  test('cel prihod–odhod izgine z vsemi zapisi, druge prisotnosti ostanejo', () => {
    const prej = seznam(
      prisotnost([[t('05:00'), 'nadzor']], t('05:30')),
      prisotnost([[t('07:00'), 'planiranje'], [t('09:00'), 'odmor'], [t('09:30'), 'sestanek']], t('15:00')),
      prisotnost([[t('19:40'), 'vzdrzevanje']], t('20:25')),
    );
    const zdaj = t('21:00');
    const potem = izbrisiPrisotnost(prej, prej[1].id);

    preveriStanje(potem, zdaj, [
      [[t('05:00'), t('05:30'), 'nadzor']],
      [[t('19:40'), t('20:25'), 'vzdrzevanje']],
    ]);
    assert.deepEqual(izbrisani(prej, potem, zdaj), [
      zapis('planiranje', t('07:00'), t('09:00')),
      zapis('odmor', t('09:00'), t('09:30')),
      zapis('sestanek', t('09:30'), t('15:00')),
    ]);
  });
});

describe('Nemogoči popravki', () => {
  test('čas v prihodnosti je zavrnjen', () => {
    const zaprta = seznam(prisotnost([[t('07:00'), 'planiranje']], t('09:30')));
    const planiranje = idZapisa(zaprta, 'planiranje');
    const odprtaPrisotnost = seznam(prisotnost([[t('07:00'), 'planiranje'], [t('09:00'), 'sestanek']], null));
    const sestanek = idZapisa(odprtaPrisotnost, 'sestanek');
    const zdaj = t('10:00');
    const prepozno = t('10:01');

    zavrne('PRIHODNOST', () => uredi(zaprta, planiranje, { do: prepozno }, zdaj));
    zavrne('PRIHODNOST', () => premakniOdhod(zaprta, zaprta[0].id, prepozno, zdaj));
    zavrne('PRIHODNOST', () => dodaj(zaprta, delo('nadzor'), t('09:45'), prepozno, zdaj, PAS));
    zavrne('PRIHODNOST', () => uredi(odprtaPrisotnost, sestanek, { od: prepozno }, zdaj));
    // Pri tekočem zapisu je minuta po `zdaj` hkrati zunaj zapisa; pogodba ne pove, katera koda velja.
    const obeKodi = ['PRIHODNOST', 'VRSTNI_RED'];
    zavrne(obeKodi, () => razdeli(odprtaPrisotnost, sestanek, prepozno, zdaj));
    zavrne(obeKodi, () => odselOb(odprtaPrisotnost, sestanek, prepozno, zdaj));
    zavrne(obeKodi, () => vmesOb(odprtaPrisotnost, sestanek, prepozno, delo('nadzor'), zdaj));

    // Meja s tekočim zapisom sme natanko do `zdaj`; tekoči zapis ostane, čeprav še ni trajal niti minute.
    for (const potem of [
      uredi(odprtaPrisotnost, sestanek, { od: zdaj }, zdaj),
      uredi(odprtaPrisotnost, idZapisa(odprtaPrisotnost, 'planiranje'), { do: zdaj }, zdaj),
    ]) {
      preveriStanje(potem, zdaj, [[
        [t('07:00'), zdaj, 'planiranje'],
        [zdaj, null, 'sestanek'],
      ]]);
    }
  });

  test('konec pred začetkom, ura zunaj zapisa, konec tekočega zapisa in neznan id so zavrnjeni', () => {
    const p = seznam(
      prisotnost([
        [t('07:00'), 'planiranje'],
        [t('08:00'), 'sestanek'],
        [t('09:00'), 'administracija', { nepotrjeno: true }],
        [t('14:00'), 'nabava'],
      ], t('15:00')),
      prisotnost([[t('19:00'), 'nadzor']], null),
    );
    const [sestanek, administracija, nadzor] = ['sestanek', 'administracija', 'nadzor'].map((ime) => idZapisa(p, ime));
    const novo = delo('vzdrzevanje');
    const neznan = zadnjiId + 1000;
    const zdaj = t('20:00');

    for (const [koda, opis, klic] of [
      ['VRSTNI_RED', 'uredi, konec pred začetkom:', () => uredi(p, sestanek, { od: t('08:45'), do: t('08:15') }, zdaj)],
      ['VRSTNI_RED', 'uredi, konec ob začetku:', () => uredi(p, sestanek, { od: t('08:30'), do: t('08:30') }, zdaj)],
      ['VRSTNI_RED', 'dodaj, konec pred začetkom:', () => dodaj(p, novo, t('16:30'), t('16:00'), zdaj, PAS)],
      ['VRSTNI_RED', 'dodaj, konec ob začetku:', () => dodaj(p, novo, t('16:00'), t('16:00'), zdaj, PAS)],
      ['VRSTNI_RED', 'razdeli ob začetku:', () => razdeli(p, sestanek, t('08:00'), zdaj)],
      ['VRSTNI_RED', 'razdeli ob koncu:', () => razdeli(p, sestanek, t('09:00'), zdaj)],
      ['VRSTNI_RED', 'odselOb ob začetku:', () => odselOb(p, administracija, t('09:00'), zdaj)],
      ['VRSTNI_RED', 'odselOb po koncu:', () => odselOb(p, administracija, t('14:01'), zdaj)],
      ['VRSTNI_RED', 'vmesOb ob začetku:', () => vmesOb(p, administracija, t('09:00'), novo, zdaj)],
      ['VRSTNI_RED', 'vmesOb po koncu:', () => vmesOb(p, administracija, t('14:01'), novo, zdaj)],
      ['TEKOCI', 'uredi, konec tekočega:', () => uredi(p, nadzor, { do: t('19:30') }, zdaj)],
      ['NI_ODSEKA', 'uredi:', () => uredi(p, neznan, { od: t('08:10') }, zdaj)],
      ['NI_ODSEKA', 'razdeli:', () => razdeli(p, neznan, t('08:10'), zdaj)],
      ['NI_ODSEKA', 'izbrisi:', () => izbrisi(p, neznan)],
      ['NI_ODSEKA', 'potrdi:', () => potrdi(p, neznan, zdaj)],
      ['NI_ODSEKA', 'odselOb:', () => odselOb(p, neznan, t('08:10'), zdaj)],
      ['NI_ODSEKA', 'vmesOb:', () => vmesOb(p, neznan, t('08:10'), novo, zdaj)],
      ['NI_PRISOTNOSTI', 'premakniOdhod:', () => premakniOdhod(p, neznan, t('14:30'), zdaj)],
      ['NI_PRISOTNOSTI', 'izbrisiPrisotnost:', () => izbrisiPrisotnost(p, neznan)],
    ]) {
      zavrne(koda, klic, opis);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Pregledi
// ---------------------------------------------------------------------------------------------

describe('Dnevni pregled', () => {
  test('na roko izračunan dan: ure po dejavnostih, izredno, lahko predam, število in najdaljši zapis', () => {
    const p = seznam(prisotnost([
      [t('07:00'), 'administracija'], // 40
      [t('07:40'), 'vzdrzevanje', { izredno: true, predmet: STROJ_A }], // 105
      [t('09:25'), 'sestanek', { izredno: true, predam: true, predmet: STROJ_A }], // 20
      [t('09:45'), 'odmor'], // 30
      [t('10:15'), 'vzdrzevanje', { predam: true }], // 50
      [t('11:05'), 'prazno'], // 25
      [t('11:30'), 'planiranje'], // 185
      [t('14:35'), 'administracija', { predam: true }], // 25
    ], t('15:00')));

    const { dan, prisotnosti, poDejavnosti, ...minute } = povzetekDneva(p, DAN, t('16:00'));

    assert.equal(dan, DAN);
    assert.deepEqual(minute, {
      prisotnost: 480,
      delo: 425,
      odmor: 30,
      prazno: 25,
      izredno: 125, // 105 + 20
      predam: 95, // 20 + 50 + 25
    });
    assert.deepEqual(poDejavnosti, [
      { dejavnost: 'planiranje', minut: 185, izredno: 0, predam: 0, zapisov: 1, najdaljsi: 185 },
      { dejavnost: 'vzdrzevanje', minut: 155, izredno: 105, predam: 50, zapisov: 2, najdaljsi: 105 },
      { dejavnost: 'administracija', minut: 65, izredno: 0, predam: 25, zapisov: 2, najdaljsi: 40 },
      { dejavnost: 'sestanek', minut: 20, izredno: 20, predam: 20, zapisov: 1, najdaljsi: 20 },
    ]);
    assert.deepEqual(
      prisotnosti.map(({ prihod, odhod, tece }) => ({ prihod, odhod, tece })),
      [{ prihod: t('07:00'), odhod: t('15:00'), tece: false }],
    );
  });

  test('odmor in nezabeležen čas štejeta v prisotnost, v osnovo za deleže pa ne', () => {
    const p = seznam(prisotnost([
      [t('07:00'), 'planiranje'], // 120
      [t('09:00'), 'odmor'], // 30
      [t('09:30'), 'prazno'], // 30
      [t('10:00'), 'sestanek'], // 60
    ], t('11:00')));
    const povzetek = povzetekDneva(p, DAN, t('12:00'));

    assert.equal(povzetek.prisotnost, 240);
    assert.equal(povzetek.delo, 180);
    // Deleža sta 2/3 in 1/3: dejavnosti skupaj dajo natanko osnovo.
    assert.deepEqual(
      povzetek.poDejavnosti.map(({ dejavnost, minut }) => [dejavnost, minut]),
      [['planiranje', 120], ['sestanek', 60]],
    );
  });
});

describe('»Nadaljuj«', () => {
  test('po prekinitvi z enim dotikom vrne prejšnje opravilo z oznakama in strojem, brez opombe', () => {
    const opraviloPred = { izredno: true, predam: true, predmet: STROJ_A };
    const prej = seznam(prisotnost([
      [t('07:00'), 'vzdrzevanje', { ...opraviloPred, opomba: 'menjava tesnila' }],
      [t('09:00'), 'sestanek'],
    ], null));

    const ponudba = nadaljuj(prej, t('09:20'));
    assert.deepEqual(ponudba, [{ dejavnost: 'vzdrzevanje', ...opraviloPred }]);

    preveriStanje(preklopi(prej, { vrsta: 'delo', ...ponudba[0] }, t('09:20'), PAS), t('09:20'), [[
      [t('07:00'), t('09:00'), 'vzdrzevanje', { ...opraviloPred, opomba: 'menjava tesnila' }],
      [t('09:00'), t('09:20'), 'sestanek'],
      [t('09:20'), null, 'vzdrzevanje', opraviloPred],
    ]]);
  });

  test('ponudi zadnji različni opravili iz zadnjih 24 ur, najnovejše prvo in brez tekočega', () => {
    const kot = (dejavnost, predmet = null) => ({ dejavnost, izredno: false, predam: false, predmet });
    const p = seznam(
      prisotnost([[m('2026-03-09T07:00+01:00'), 'nabava']], m('2026-03-09T09:00+01:00')),
      prisotnost([
        [t('07:00'), 'administracija'],
        [t('07:30'), 'vzdrzevanje', { predmet: STROJ_A }],
        [t('08:00'), 'vzdrzevanje', { predmet: PROJEKT_B }],
        [t('08:30'), 'vzdrzevanje', { predmet: STROJ_A }],
        [t('08:40'), 'odmor'],
        [t('08:50'), 'sestanek'],
      ], null),
    );
    const zadnjiOpravili = [kot('vzdrzevanje', STROJ_A), kot('vzdrzevanje', PROJEKT_B)];

    assert.deepEqual(nadaljuj(p, t('08:59')), zadnjiOpravili);
    // Nabava se je končala včeraj ob 9:00: pred 23 h 59 min oziroma pred 24 h 1 min.
    assert.deepEqual(nadaljuj(p, t('08:59'), 9), [...zadnjiOpravili, kot('administracija'), kot('nabava')]);
    assert.deepEqual(nadaljuj(p, t('09:01'), 9), [...zadnjiOpravili, kot('administracija')]);

    const spetPlaniranje = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('08:00'), 'sestanek'],
      [t('09:00'), 'planiranje'],
    ], null));
    assert.deepEqual(nadaljuj(spetPlaniranje, t('09:10')), [kot('sestanek')]);

    // Zjutraj pred prvim dotikom ne teče nič, zato sta na voljo zadnji dve včerajšnji opravili.
    const vceraj = seznam(prisotnost([
      [t('07:00'), 'planiranje'],
      [t('09:00'), 'nadzor'],
      [t('11:00'), 'sestanek'],
    ], t('15:00')));
    assert.deepEqual(nadaljuj(vceraj, m('2026-03-11T07:00+01:00')), [kot('sestanek'), kot('nadzor')]);
  });

  test('isto opravilo je ista dejavnost na istem stroju, oznaki pa sta iz njegovega zadnjega zapisa', () => {
    const planiranje = { dejavnost: 'planiranje', izredno: false, predam: false, predmet: null };
    const zapisi = [
      [t('07:00'), 'vzdrzevanje', { izredno: true, predmet: STROJ_A }],
      [t('08:00'), 'planiranje'],
      [t('08:30'), 'vzdrzevanje', { predam: true, predmet: STROJ_A }],
    ];

    const medSestankom = seznam(prisotnost([...zapisi, [t('09:00'), 'sestanek']], null));
    assert.deepEqual(nadaljuj(medSestankom, t('09:10'), 9), [
      { dejavnost: 'vzdrzevanje', izredno: false, predam: true, predmet: STROJ_A },
      planiranje,
    ]);
    // Tekočega opravila ne ponudi, čeprav je bilo prej drugače označeno.
    assert.deepEqual(nadaljuj(seznam(prisotnost(zapisi, null)), t('08:40'), 9), [planiranje]);
  });
});

// ---------------------------------------------------------------------------------------------
// Podatki
// ---------------------------------------------------------------------------------------------

describe('Varnostna kopija', () => {
  const podatki = zamrzni({
    prisotnosti: [
      prisotnost([
        [m('2026-03-09T08:00+00:00'), 'planiranje', { nepotrjeno: true }],
        [m('2026-03-09T13:00+00:00'), 'odmor', { opomba: 'malica' }],
        [m('2026-03-09T13:30+00:00'), 'prazno'],
        [m('2026-03-09T14:00+00:00'), 'vzdrzevanje', {
          izredno: true, predam: true, predmet: STROJ_A, opomba: 'šumniki čšž ČŠŽ; "narekovaj"\nin nova vrstica',
        }],
      ], m('2026-03-09T15:00+00:00'), { pas: 'Europe/London' }),
      prisotnost([[t('07:00'), 'sestanek', { predmet: PROJEKT_B }]], null, { potrjeno: t('07:30') }),
    ],
    dejavnosti: [
      { id: 'vzdrzevanje', ime: 'Vzdrževalna dela', skrita: false },
      { id: 'planiranje', ime: 'Planiranje', skrita: false },
      { id: 'sestanek', ime: 'Sestanek', skrita: true },
    ],
    predmeti: [
      { id: STROJ_A, ime: 'Stroj A', skrit: false },
      { id: PROJEKT_B, ime: 'Projekt B', skrit: true },
    ],
  });
  /** Datoteka, sestavljena po opisu oblike v pogodbi, brez izdelajKopijo. */
  const datoteka = (sprememba = {}) => JSON.stringify({
    aplikacija: 'delovni-cas', oblika: 1, izdelana: '2026-03-10T14:30:00.000Z', ...podatki, ...sprememba,
  });

  test('uvoz vrne enake podatke', () => {
    const izdelana = Date.parse('2026-03-10T15:30:12.345+01:00');
    const besedilo = izdelajKopijo(podatki, izdelana);
    const vrnjeno = preberiKopijo(besedilo);

    assert.deepEqual(vrnjeno.prisotnosti, podatki.prisotnosti);
    assert.deepEqual(vrnjeno.dejavnosti, podatki.dejavnosti);
    assert.deepEqual(vrnjeno.predmeti, podatki.predmeti);
    assert.equal(new Date(vrnjeno.izdelana).getTime(), izdelana);

    const { aplikacija, oblika } = JSON.parse(besedilo);
    assert.deepEqual({ aplikacija, oblika }, { aplikacija: 'delovni-cas', oblika: 1 });
  });

  test('neberljiva in tuja datoteka ter kopija iz novejše različice so zavrnjene, vsaka s svojo kodo', () => {
    for (const [koda, besedila] of Object.entries({
      KOPIJA_NEBERLJIVA: ['', 'to ni kopija', datoteka().slice(0, 300)], // zadnja je odrezana na polovici
      KOPIJA_TUJA: ['{}', '[]', 'null', '42', datoteka({ aplikacija: 'druga-aplikacija' })],
      // Novejšo zavrne tudi, če so podatki v njej zapisani drugače, kot jih poznamo zdaj.
      KOPIJA_NOVEJSA: [datoteka({ oblika: 2 }), '{"aplikacija":"delovni-cas","oblika":2}'],
    })) {
      for (const besedilo of besedila) {
        zavrne(koda, () => preberiKopijo(besedilo), `»${besedilo.slice(0, 45)}«:`);
      }
    }
  });

  test('pokvarjena kopija je zavrnjena z razlogom, kršitev pravil iz razdelka 3 pa opazi tudi preveri', () => {
    const krsiPravila = {
      'začetka dveh zapisov sta enaka': ([a]) => { a.odseki[1].zacetek = a.odseki[2].zacetek; },
      'začetki zapisov ne naraščajo': ([a]) => { a.odseki[1].zacetek = a.odseki[2].zacetek + 1; },
      'odhod ni po začetku zadnjega zapisa': ([a]) => { a.konec = a.odseki.at(-1).zacetek; },
      'prisotnosti se prekrivata': ([a, b]) => { b.odseki[0].zacetek = a.konec - 1; },
      'prisotnosti nista urejeni po prihodu': (p) => { p.reverse(); },
      'odprta prisotnost ni zadnja': ([a]) => { a.konec = null; },
      'teče nezabeležen čas': ([, b]) => {
        Object.assign(b.odseki[0], { vrsta: 'prazno', dejavnost: null, predmet: null });
      },
      'tekoči zapis čaka na odgovor': ([, b]) => { b.odseki[0].nepotrjeno = true; },
      'nezabeležena časa sta soseda': ([a]) => { Object.assign(a.odseki[1], { vrsta: 'prazno', opomba: '' }); },
      'zapisa imata isti id': ([a]) => { a.odseki[1].id = a.odseki[0].id; },
      'zapis in prisotnost imata isti id': ([a, b]) => { b.id = a.odseki[0].id; },
    };
    const krsiKopijo = {
      ...krsiPravila,
      'neznana dejavnost': ([a]) => { a.odseki[0].dejavnost = 'ni-je-na-seznamu'; },
      'neznan stroj': ([a]) => { a.odseki[3].predmet = 999; },
      'prisotnost je brez zapisov': ([a]) => { a.odseki = []; },
      'začetek zapisa ni cela minuta': ([a]) => { a.odseki[1].zacetek += 0.5; },
    };
    const pokvarjene = (krsitev) => {
      const prisotnosti = structuredClone(podatki.prisotnosti);
      krsitev(prisotnosti);
      return prisotnosti;
    };

    // Nepokvarjeni podatki so sprejeti, torej je razlog zavrnitve vsakič res ta ena kršitev.
    assert.equal(preveri(podatki.prisotnosti), undefined);
    assert.deepEqual(preberiKopijo(datoteka()).prisotnosti, podatki.prisotnosti);

    for (const [opis, krsitev] of Object.entries(krsiPravila)) {
      assert.ok(zavrne('NEVELJAVNO', () => preveri(pokvarjene(krsitev)), `${opis}:`).razlog, opis);
    }
    for (const [opis, krsitev] of Object.entries(krsiKopijo)) {
      const besedilo = datoteka({ prisotnosti: pokvarjene(krsitev) });
      assert.ok(zavrne('KOPIJA_POKVARJENA', () => preberiKopijo(besedilo), `${opis}:`).razlog, opis);
    }
    for (const seznamBrez of ['prisotnosti', 'dejavnosti', 'predmeti']) {
      const besedilo = datoteka({ [seznamBrez]: undefined });
      zavrne('KOPIJA_POKVARJENA', () => preberiKopijo(besedilo), `manjka seznam »${seznamBrez}«:`);
    }
  });
});

describe('Vsota in celovitost', () => {
  test('cel dan s popravki: po vsakem koraku je delo + odmor + nezabeleženo = od prihoda do odhoda', () => {
    let p = seznam();
    /** Izvede korak in primerja [prisotnost, delo, odmor, nezabeleženo] v minutah. */
    const korak = (ura, sprememba, pricakovano) => {
      const zdaj = t(ura);
      p = zamrzni(sprememba(p, zdaj));
      const povzetek = povzetekDneva(p, DAN, zdaj);
      assert.deepEqual(
        [povzetek.prisotnost, povzetek.delo, povzetek.odmor, povzetek.prazno],
        pricakovano,
        `korak ob ${ura}`,
      );
      preveriPravila(p, zdaj);
    };
    const dotik = (novo) => (s, zdaj) => preklopi(s, novo, zdaj, PAS);

    korak('07:00', dotik(delo('planiranje')), [0, 0, 0, 0]);
    korak('08:30', dotik(delo('sestanek', { izredno: true })), [90, 90, 0, 0]);
    korak('09:10', dotik(ODMOR), [130, 130, 0, 0]);
    korak('09:40', dotik(delo('vzdrzevanje')), [160, 130, 30, 0]);
    // »Začel sem prej«: vzdrževanje od 9:25, odmor je trajal samo 15 minut.
    korak('09:45', (s, zdaj) => uredi(s, tekoci(s).id, { od: t('09:25') }, zdaj), [165, 150, 15, 0]);
    korak('12:50', dotik(delo('administracija')), [350, 335, 15, 0]);
    korak('15:10', konecDela, [490, 475, 15, 0]);
    // »Končal sem prej«: odhod ob 15:00.
    korak('15:12', (s, zdaj) => premakniOdhod(s, s[0].id, t('15:00'), zdaj), [480, 465, 15, 0]);
    // Razdelitev in dodajanje znotraj dela vsote ne spremenita.
    korak('15:13', (s, zdaj) => razdeli(s, idZapisa(s, 'planiranje'), t('07:45'), zdaj), [480, 465, 15, 0]);
    korak('15:14', (s, zdaj) => dodaj(s, delo('nadzor'), t('10:00'), t('10:30'), zdaj, PAS), [480, 465, 15, 0]);
    // Izbrisan sestanek (8:30–9:10) ostane viden kot nezabeležen čas, polovico ga nato zapolni nabava.
    korak('15:15', (s) => izbrisi(s, idZapisa(s, 'sestanek')), [480, 425, 15, 40]);
    korak('15:16', (s, zdaj) => dodaj(s, delo('nabava'), t('08:40'), t('09:00'), zdaj, PAS), [480, 445, 15, 20]);
    // Klic zvečer: čas med prisotnostma se ne prišteje nikamor.
    korak('19:40', dotik(delo('vzdrzevanje', { izredno: true })), [480, 445, 15, 20]);
    korak('20:25', konecDela, [525, 490, 15, 20]);
  });

  test('nobena funkcija ne spremeni svojih argumentov', () => {
    const p = seznam(
      prisotnost([
        [t('07:00'), 'planiranje', { nepotrjeno: true }],
        [t('11:30'), 'prazno'],
        [t('12:00'), 'sestanek'],
      ], t('13:00')),
      prisotnost([[t('14:00'), 'nadzor'], [t('15:00'), 'administracija']], null),
    );
    const posnetek = structuredClone(p);
    const [planiranje, sestanek, nadzor] = ['planiranje', 'sestanek', 'nadzor'].map((ime) => idZapisa(p, ime));
    const novo = zamrzni(delo('vzdrzevanje', { izredno: true, predmet: STROJ_A }));
    const popravek = zamrzni({ od: t('13:30'), do: t('15:10'), lastnosti: { izredno: true } });
    const zdaj = t('16:00');

    // Podatki so zamrznjeni, zato bi se vsak poskus spremembe končal z napako.
    for (const [ime, klic] of Object.entries({
      preveri: () => preveri(p),
      odprta: () => odprta(p),
      tekoci: () => tekoci(p),
      najdi: () => najdi(p, nadzor),
      preklopi: () => preklopi(p, novo, zdaj, PAS),
      konecDela: () => konecDela(p, zdaj),
      uredi: () => uredi(p, nadzor, popravek, zdaj),
      premakniOdhod: () => premakniOdhod(p, p[0].id, t('12:30'), zdaj),
      razdeli: () => razdeli(p, sestanek, t('12:20'), zdaj),
      dodaj: () => dodaj(p, novo, t('12:30'), t('14:30'), zdaj, PAS),
      izbrisi: () => izbrisi(p, planiranje),
      izbrisiPrisotnost: () => izbrisiPrisotnost(p, p[0].id),
      vprasanje: () => vprasanje(p, zdaj),
      potrdi: () => potrdi(p, planiranje, zdaj),
      odselOb: () => odselOb(p, planiranje, t('10:00'), zdaj),
      vmesOb: () => vmesOb(p, planiranje, t('10:00'), novo, zdaj),
      primerjaj: () => primerjaj(p, zamrzni(izbrisi(p, sestanek)), zdaj),
      prisotnostiDneva: () => prisotnostiDneva(p, DAN),
      privzetiDan: () => privzetiDan(p, zdaj, PAS),
      povzetekDneva: () => povzetekDneva(p, DAN, zdaj),
      nadaljuj: () => nadaljuj(p, zdaj),
      izdelajKopijo: () => izdelajKopijo(zamrzni({ prisotnosti: p, dejavnosti: [], predmeti: [] }), zdaj * 60000),
    })) {
      assert.doesNotThrow(klic, ime);
    }
    assert.deepEqual(p, posnetek);
  });

  test('prisotnosti, ki jih popravek ne zadeva, ostanejo isti objekti', () => {
    const p = seznam(
      prisotnost([[m('2026-03-09T07:00+01:00'), 'nabava']], m('2026-03-09T15:00+01:00')),
      prisotnost([[t('07:00'), 'planiranje', { nepotrjeno: true }], [t('11:30'), 'sestanek']], t('15:00')),
      prisotnost([[m('2026-03-11T07:00+01:00'), 'nadzor']], null),
    );
    const [planiranje, sestanek] = ['planiranje', 'sestanek'].map((ime) => idZapisa(p, ime));
    const novo = delo('vzdrzevanje');
    const zdaj = m('2026-03-11T08:00+01:00');

    for (const [ime, potem] of Object.entries({
      uredi: uredi(p, sestanek, { od: t('12:00') }, zdaj),
      premakniOdhod: premakniOdhod(p, p[1].id, t('14:30'), zdaj),
      razdeli: razdeli(p, sestanek, t('12:00'), zdaj),
      dodaj: dodaj(p, novo, t('12:00'), t('12:30'), zdaj, PAS),
      izbrisi: izbrisi(p, sestanek),
      izbrisiPrisotnost: izbrisiPrisotnost(p, p[1].id),
      potrdi: potrdi(p, planiranje, zdaj),
      odselOb: odselOb(p, planiranje, t('10:00'), zdaj),
      vmesOb: vmesOb(p, planiranje, t('10:00'), novo, zdaj),
    })) {
      assert.ok(potem[0] === p[0], `${ime}: prejšnji dan`);
      assert.ok(potem.at(-1) === p[2], `${ime}: naslednji dan`);
    }
    const poDotiku = preklopi(p, novo, zdaj, PAS);
    assert.ok(poDotiku[0] === p[0] && poDotiku[1] === p[1], 'preklopi: pretekla dneva');
  });
});
