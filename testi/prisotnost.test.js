import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  preveri, odprta, tekoci, najdi, preklopi, konecDela, uredi, premakniOdhod, razdeli, dodaj,
  izbrisi, izbrisiPrisotnost, izvzemi, vprasanje, caka, potrdi, odselOb, vmesOb, primerjaj,
} from '../js/prisotnost.js';
import { LJ, u, delo, ODMOR, opis, zamrzni, napaka } from './pomoc.js';

/** Zaporedje dotikov: ['6:55', 'admin'], ['9:00', 'odmor'], ['15:05', 'konec'] */
function dotiki(...seznam) {
  return zamrzni(seznam.reduce((ps, [ura, kaj, ostalo]) => {
    if (kaj === 'konec') return konecDela(ps, u(ura));
    return preklopi(ps, kaj === 'odmor' ? ODMOR : delo(kaj, ostalo), u(ura), LJ);
  }, []));
}
/** Enako, le da na vprašanja po predolgih premorih sproti odgovori »drži«. */
function dan(...seznam) {
  const ps = dotiki(...seznam);
  const cakajoci = ps.flatMap((p) => p.odseki).filter((o) => o.nepotrjeno);
  return zamrzni(cakajoci.reduce((stanje, o) => potrdi(stanje, o.id, u(seznam.at(-1)[0])), ps));
}
/** id odseka, ki se začne ob tej uri */
const id = (ps, ura) => ps.flatMap((p) => p.odseki).find((o) => o.zacetek === u(ura)).id;

describe('preklopi: dotik ploščice', () => {
  test('prvi dotik je prihod', () => {
    const ps = preklopi([], delo('admin'), u('6:55'), LJ);
    assert.deepEqual(opis(ps), ['6:55 admin → …']);
    assert.equal(ps[0].pas, LJ);
    assert.equal(ps[0].potrjeno, u('6:55'));
  });

  test('nov zapis ima vse lastnosti in privzete vrednosti', () => {
    const [p] = preklopi([], delo('admin'), u('6:55'), LJ);
    const { id: oznaka, ...ostalo } = p.odseki[0];
    assert.ok(Number.isInteger(oznaka) && oznaka > 0);
    assert.deepEqual(ostalo, { zacetek: u('6:55'), vrsta: 'delo', dejavnost: 'admin', izredno: false, predam: false, predmet: null, opomba: '' });
  });

  test('naslednji dotik konča prejšnji zapis in začne novega', () => {
    assert.deepEqual(opis(dan(['6:55', 'admin'], ['7:10', 'plan'])), ['6:55 admin · 7:10 plan → …']);
  });

  test('»Nadaljuj« prenese oznaki in predmet', () => {
    const ps = preklopi(dan(['6:55', 'admin']), delo('vzdr', { izredno: true, predam: true, predmet: 7 }), u('7:10'), LJ);
    assert.deepEqual(opis(ps), ['6:55 admin · 7:10 vzdr!^#7 → …']);
  });

  test('odmor nima oznak in predmeta', () => {
    const ps = preklopi(dan(['6:55', 'admin']), { vrsta: 'odmor', izredno: true, predmet: 3 }, u('9:00'), LJ);
    assert.deepEqual(opis(ps), ['6:55 admin · 9:00 (odmor) → …']);
  });

  test('odmor brez prihoda ni mogoč', () => {
    assert.throws(() => preklopi([], ODMOR, u('9:00'), LJ), napaka('NI_PRISOTNOSTI'));
  });

  test('po odhodu začne nov prihod', () => {
    assert.deepEqual(opis(dan(['6:55', 'admin'], ['15:05', 'konec'], ['19:40', 'vzdr'])), ['6:55 admin → 15:05', '19:40 vzdr → …']);
  });

  test('drugi dotik v isti minuti nadomesti prvega', () => {
    assert.deepEqual(opis(dan(['6:55', 'admin'], ['10:05', 'sest'], ['10:05', 'nabava'])), ['6:55 admin · 10:05 nabava → …']);
  });

  test('vrnitev na prejšnje opravilo v isti minuti prekliče napačni dotik', () => {
    const ps = dan(['8:00', 'plan', { predmet: 2, izredno: true }], ['10:05', 'sest'], ['10:05', 'plan']);
    assert.deepEqual(opis(ps), ['8:00 plan!#2 → …']);
  });

  test('»Nadaljuj« z drugim predmetom v isti minuti ni vrnitev', () => {
    const ps = dan(['8:00', 'plan', { predmet: 2 }], ['10:05', 'sest'], ['10:05', 'plan', { predmet: 3, izredno: false, predam: false }]);
    assert.deepEqual(opis(ps), ['8:00 plan#2 · 10:05 plan#3 → …']);
  });

  test('dotik v isti minuti kot odhod prekliče odhod', () => {
    assert.deepEqual(opis(dan(['6:55', 'admin'], ['15:05', 'konec'], ['15:05', 'plan'])), ['6:55 admin · 15:05 plan → …']);
    assert.deepEqual(opis(dan(['12:55', 'admin'], ['15:05', 'konec'], ['15:05', 'admin'])), ['12:55 admin → …']);
  });

  test('ura, ki se vrne za največ 2 minuti, šteje kot ista minuta', () => {
    assert.deepEqual(opis(dan(['6:55', 'admin'], ['10:05', 'sest'], ['10:03', 'nabava'])), ['6:55 admin · 10:05 nabava → …']);
  });

  test('ura, ki se vrne za več kot 2 minuti, je napaka', () => {
    assert.throws(() => dan(['6:55', 'admin'], ['10:05', 'sest'], ['10:02', 'nabava']), napaka('URA_NAZAJ', { zadnji: u('10:05') }));
    assert.throws(() => dan(['6:55', 'admin'], ['15:05', 'konec'], ['14:00', 'nabava']), napaka('URA_NAZAJ', { zadnji: u('15:05') }));
  });
});

describe('konecDela', () => {
  test('zapre prisotnost', () => {
    const ps = dan(['6:55', 'admin'], ['15:05', 'konec']);
    assert.deepEqual(opis(ps), ['6:55 admin → 15:05']);
    assert.equal(odprta(ps), null);
    assert.equal(tekoci(ps), null);
  });
  test('v isti minuti kot zadnji dotik zavrže zapis brez trajanja', () => {
    assert.deepEqual(opis(dan(['12:55', 'admin'], ['15:05', 'plan'], ['15:05', 'konec'])), ['12:55 admin → 15:05']);
  });
  test('v isti minuti kot prihod ne ostane nič', () => {
    assert.deepEqual(dan(['6:55', 'admin'], ['6:55', 'konec']), []);
  });
  test('brez prihoda je napaka', () => {
    assert.throws(() => konecDela([], u('15:00')), napaka('NI_PRISOTNOSTI'));
  });
});

describe('uredi: meje in lastnosti', () => {
  const osnova = dan(['7:00', 'admin'], ['8:00', 'plan'], ['9:50', 'sest'], ['10:00', 'vzdr']);

  test('»Začel sem prej« skrajša prejšnji zapis', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { od: u('9:55') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:50 sest · 9:55 vzdr → …']);
    assert.deepEqual(primerjaj(osnova, ps, u('10:20')).izbrisani, []);
  });

  test('»Začel sem prej« čez cel prejšnji zapis tega odstrani, primerjaj pa ga imenuje', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { od: u('9:45') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:45 vzdr → …']);
    const { izbrisani } = primerjaj(osnova, ps, u('10:20'));
    assert.deepEqual(izbrisani.map((z) => [z.odsek.dejavnost, z.od, z.do]), [['sest', u('9:50'), u('10:00')]]);
  });

  test('premik na začetek prejšnjega zapisa ga prav tako odstrani', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { od: u('9:50') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:50 vzdr → …']);
  });

  test('začetek tekočega se sme premakniti tudi naprej, do zdaj', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { od: u('10:20') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:50 sest · 10:20 vzdr → …']);
  });

  test('začetek prvega zapisa je prihod', () => {
    assert.deepEqual(opis(uredi(osnova, id(osnova, '7:00'), { od: u('6:40') }, u('10:20')))[0].slice(0, 10), '6:40 admin');
    assert.deepEqual(opis(uredi(osnova, id(osnova, '7:00'), { od: u('7:20') }, u('10:20')))[0].slice(0, 10), '7:20 admin');
  });

  test('prihod ne more pred prejšnji odhod', () => {
    const ps = dan(['7:00', 'admin'], ['14:00', 'konec'], ['14:20', 'vzdr']);
    assert.throws(() => uredi(ps, id(ps, '14:20'), { od: u('13:50') }, u('14:30')), napaka('PREKRIVANJE', { meja: u('14:00') }));
    assert.deepEqual(opis(uredi(ps, id(ps, '14:20'), { od: u('14:00') }, u('14:30'))), ['7:00 admin → 14:00', '14:00 vzdr → …']);
  });

  test('nov konec premakne začetek soseda', () => {
    const ps = uredi(osnova, id(osnova, '8:00'), { do: u('9:40') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:40 sest · 10:00 vzdr → …']);
  });

  test('nov konec čez soseda tega odstrani', () => {
    const ps = uredi(osnova, id(osnova, '8:00'), { do: u('10:05') }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 10:05 vzdr → …']);
  });

  test('konec zadnjega zapisa je odhod', () => {
    const ps = dan(['7:00', 'admin'], ['14:00', 'konec']);
    assert.deepEqual(opis(uredi(ps, id(ps, '7:00'), { do: u('14:30') }, u('16:00'))), ['7:00 admin → 14:30']);
    assert.throws(() => uredi(ps, id(ps, '7:00'), { do: u('16:01') }, u('16:00')), napaka('PRIHODNOST'));
  });

  test('odhod ne more čez naslednji prihod', () => {
    const ps = dan(['7:00', 'admin'], ['14:00', 'konec'], ['14:20', 'vzdr'], ['15:00', 'konec']);
    assert.throws(() => uredi(ps, id(ps, '7:00'), { do: u('14:21') }, u('16:00')), napaka('PREKRIVANJE', { meja: u('14:20') }));
  });

  test('konec mora biti po začetku', () => {
    assert.throws(() => uredi(osnova, id(osnova, '8:00'), { od: u('9:00'), do: u('9:00') }, u('10:20')), napaka('VRSTNI_RED'));
    assert.throws(() => uredi(osnova, id(osnova, '10:00'), { od: u('10:21') }, u('10:20')), napaka('PRIHODNOST'));
  });

  test('tekočemu konca ni mogoče določiti, praznega ni mogoče urejati', () => {
    assert.throws(() => uredi(osnova, id(osnova, '10:00'), { do: u('10:10') }, u('10:20')), napaka('TEKOCI'));
    const ps = izbrisi(osnova, id(osnova, '8:00'));
    assert.throws(() => uredi(ps, id(ps, '8:00'), { od: u('8:10') }, u('10:20')), napaka('PRAZNO'));
  });

  test('zapisa ni mogoče prestaviti mimo sosedov', () => {
    assert.throws(() => uredi(osnova, id(osnova, '7:00'), { od: u('8:10'), do: u('8:20') }, u('10:20')), napaka('PREMIK'));
  });

  test('edini zapis v prisotnosti se sme prestaviti kamorkoli', () => {
    const ps = dan(['7:00', 'admin'], ['14:00', 'konec'], ['20:00', 'vzdr'], ['21:00', 'konec']);
    const po = uredi(ps, id(ps, '20:00'), { od: u('18:00'), do: u('19:00') }, u('22:00'));
    assert.deepEqual(opis(po), ['7:00 admin → 14:00', '18:00 vzdr → 19:00']);
  });

  test('edini zapis, prestavljen pred drugo prisotnost, ohrani vrstni red', () => {
    const ps = dan(['7:00', 'admin'], ['14:00', 'konec'], ['20:00', 'vzdr'], ['21:00', 'konec']);
    const po = uredi(ps, id(ps, '20:00'), { od: u('5:00'), do: u('6:00') }, u('22:00'));
    assert.deepEqual(opis(po), ['5:00 vzdr → 6:00', '7:00 admin → 14:00']);
  });

  test('lastnosti se spremenijo brez premika časa', () => {
    const ps = uredi(osnova, id(osnova, '9:50'), { lastnosti: { izredno: true, predmet: 4, opomba: 'Stroj A' } }, u('10:20'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:50 sest!#4"Stroj A" · 10:00 vzdr → …']);
  });

  test('sprememba v odmor počisti oznake', () => {
    const ps0 = dan(['7:00', 'admin', { izredno: true, predam: true, predmet: 4, opomba: 'x' }], ['8:00', 'plan']);
    assert.deepEqual(opis(uredi(ps0, id(ps0, '7:00'), { lastnosti: { vrsta: 'odmor' } }, u('9:00'))), ['7:00 (odmor) · 8:00 plan → …']);
  });

  test('sprememba tekočega zapisa šteje kot dotik', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { lastnosti: { izredno: true } }, u('11:00'));
    assert.equal(ps[0].potrjeno, u('11:00'));
  });

  test('neznan odsek je napaka', () => {
    assert.throws(() => uredi(osnova, 9999, { od: u('8:00') }, u('10:20')), napaka('NI_ODSEKA'));
  });

  test('nespremenjen začetek ne moti, če je telefon uro medtem popravil za minuto nazaj', () => {
    const ps = uredi(osnova, id(osnova, '10:00'), { od: u('10:00'), lastnosti: { izredno: true } }, u('9:59'));
    assert.deepEqual(opis(ps), ['7:00 admin · 8:00 plan · 9:50 sest · 10:00 vzdr! → …']);
  });
});

describe('uredi: premik meje za več kot eno uro ne ugiba, kaj je bilo vmes', () => {
  // 15:05 domov brez »Konec dela«, ob 18:20 klic
  const ps = dan(['6:55', 'admin'], ['14:30', 'nabava'], ['18:20', 'vzdr'], ['20:30', 'konec']);
  const po = (ura, kaj) => opis(uredi(ps, id(ps, ura), kaj, u('21:00')))[0].split(' · ').slice(1).join(' · ');

  test('zgodnejši konec pusti vmes nezabeleženo, začetek naslednjega zapisa ostane', () => {
    assert.equal(po('14:30', { do: u('15:05') }), '14:30 nabava · 15:05 (prazno) · 18:20 vzdr → 20:30');
  });
  test('poznejši začetek pusti vmes nezabeleženo, konec prejšnjega zapisa ostane', () => {
    assert.equal(po('18:20', { od: u('19:30') }), '14:30 nabava · 18:20 (prazno) · 19:30 vzdr → 20:30');
  });
  test('do vključno 60 minut je to pozen dotik: sosed se podaljša', () => {
    assert.equal(po('14:30', { do: u('17:20') }), '14:30 nabava · 17:20 vzdr → 20:30');
    assert.equal(po('14:30', { do: u('17:19') }), '14:30 nabava · 17:19 (prazno) · 18:20 vzdr → 20:30');
    assert.equal(po('18:20', { od: u('19:20') }), '14:30 nabava · 19:20 vzdr → 20:30');
    assert.equal(po('18:20', { od: u('19:21') }), '14:30 nabava · 18:20 (prazno) · 19:21 vzdr → 20:30');
  });
  test('prihod in odhod se premakneta ne glede na razdaljo', () => {
    assert.deepEqual(opis(uredi(ps, id(ps, '6:55'), { od: u('9:00') }, u('21:00'))), ['9:00 admin · 14:30 nabava · 18:20 vzdr → 20:30']);
    assert.deepEqual(opis(uredi(ps, id(ps, '18:20'), { do: u('18:40') }, u('21:00'))), ['6:55 admin · 14:30 nabava · 18:20 vzdr → 18:40']);
  });
  test('vrzel se združi s sosednjim nezabeleženim časom', () => {
    const luknja = izbrisi(ps, id(ps, '18:20'));
    assert.deepEqual(opis(uredi(luknja, id(ps, '14:30'), { do: u('15:05') }, u('21:00'))), ['6:55 admin · 14:30 nabava · 15:05 (prazno) → 20:30']);
  });
  test('vrzel ni odgovor na vprašanje o prejšnjem zapisu, ker njegovega konca ne spremeni', () => {
    const dolg = dotiki(['7:00', 'admin'], ['8:00', 'plan'], ['12:00', 'sest'], ['15:30', 'konec']);
    assert.deepEqual(opis(uredi(dolg, id(dolg, '12:00'), { od: u('13:05') }, u('16:30'))), ['7:00 admin · 8:00 plan? · 12:00 (prazno) · 13:05 sest → 15:30']);
  });
  test('krajši zapis na obeh straneh pusti dve vrzeli', () => {
    assert.equal(po('14:30', { od: u('15:40'), do: u('16:00') }), '14:30 (prazno) · 15:40 nabava · 16:00 (prazno) · 18:20 vzdr → 20:30');
  });
});

describe('izvzemi: »Od … do … nisem bil v službi«', () => {
  const ps = dan(['6:55', 'admin'], ['8:00', 'plan'], ['15:05', 'sest'], ['18:20', 'vzdr'], ['19:30', 'konec']);
  const brez = (ura) => izvzemi(izbrisi(ps, id(ps, ura)), id(ps, ura));

  test('sredi prisotnosti nastaneta odhod in nov prihod', () => {
    assert.deepEqual(opis(brez('15:05')), ['6:55 admin · 8:00 plan → 15:05', '18:20 vzdr → 19:30']);
  });
  test('na robu se premakne prihod ali odhod', () => {
    assert.deepEqual(opis(brez('6:55')), ['8:00 plan · 15:05 sest · 18:20 vzdr → 19:30']);
    assert.deepEqual(opis(brez('18:20')), ['6:55 admin · 8:00 plan · 15:05 sest → 18:20']);
  });
  test('če drugega ni, izgine cela prisotnost', () => {
    const en = dan(['7:00', 'admin'], ['8:00', 'konec']);
    assert.deepEqual(izvzemi(izbrisi(en, id(en, '7:00')), id(en, '7:00')), []);
  });
  test('tekoči zapis teče naprej v svoji prisotnosti', () => {
    const tece = dan(['6:55', 'admin'], ['8:00', 'plan'], ['15:05', 'sest'], ['18:20', 'vzdr']);
    const po = izvzemi(izbrisi(tece, id(tece, '15:05')), id(tece, '15:05'));
    assert.deepEqual(opis(po), ['6:55 admin · 8:00 plan → 15:05', '18:20 vzdr → …']);
    assert.equal(po[1].potrjeno, u('18:20'));
  });
  test('vprašanje, ki je nastalo samo zaradi 12 ur od starega prihoda, z novim prihodom odpade', () => {
    // ob 15:05 domov brez »Konec dela«, ob 18:20 klic; konča se 12 h 35 min po prvem prihodu, a 1 h 10 min po drugem
    const klic = dotiki(['6:55', 'admin'], ['10:00', 'plan'], ['13:30', 'sest'], ['15:05', 'nabava'], ['18:20', 'vzdr'], ['19:30', 'konec']);
    assert.deepEqual(opis(klic), ['6:55 admin · 10:00 plan · 13:30 sest · 15:05 nabava · 18:20 vzdr? → 19:30']);
    const dneva = (ps) => opis(ps).at(-1);
    assert.equal(dneva(izvzemi(izbrisi(klic, id(klic, '15:05')), id(klic, '15:05'))), '18:20 vzdr → 19:30');
    assert.equal(dneva(izvzemi(izbrisi(klic, id(klic, '6:55')), id(klic, '6:55'))), '10:00 plan · 13:30 sest · 15:05 nabava · 18:20 vzdr → 19:30');
    assert.equal(dneva(odselOb(klic, id(klic, '13:30'), u('15:00'), u('19:31'))), '15:05 nabava · 18:20 vzdr → 19:30');
    assert.equal(dneva(uredi(klic, id(klic, '6:55'), { od: u('7:31') }, u('19:31'))), '7:31 admin · 10:00 plan · 13:30 sest · 15:05 nabava · 18:20 vzdr → 19:30');
    assert.equal(dneva(uredi(klic, id(klic, '6:55'), { od: u('7:30') }, u('19:31'))), '7:30 admin · 10:00 plan · 13:30 sest · 15:05 nabava · 18:20 vzdr? → 19:30', 'natanko 12 ur je še razlog');
  });
  test('zapis, ki je sam predolg, čaka na odgovor tudi po novem prihodu', () => {
    const dolg = dotiki(['6:55', 'admin'], ['10:00', 'plan'], ['13:30', 'sest'], ['15:05', 'vzdr'], ['19:05', 'konec']);
    assert.equal(opis(odselOb(dolg, id(dolg, '13:30'), u('15:00'), u('19:06'))).at(-1), '15:05 vzdr? → 19:05');
  });
  test('velja samo za nezabeležen čas', () => {
    assert.throws(() => izvzemi(ps, id(ps, '8:00')), napaka('NI_ODSEKA'));
    assert.throws(() => izvzemi(ps, 999), napaka('NI_ODSEKA'));
  });
});

describe('premakniOdhod: »Končal sem prej«', () => {
  const ps = dan(['11:00', 'admin'], ['14:00', 'plan'], ['14:50', 'nabava'], ['15:05', 'konec']);
  test('skrajša zadnji zapis', () => {
    assert.deepEqual(opis(premakniOdhod(ps, ps[0].id, u('15:00'), u('16:00'))), ['11:00 admin · 14:00 plan · 14:50 nabava → 15:00']);
  });
  test('odstrani zapise, ki bi se začeli po odhodu', () => {
    assert.deepEqual(opis(premakniOdhod(ps, ps[0].id, u('14:50'), u('16:00'))), ['11:00 admin · 14:00 plan → 14:50']);
    assert.deepEqual(opis(premakniOdhod(ps, ps[0].id, u('13:00'), u('16:00'))), ['11:00 admin → 13:00']);
  });
  test('ne gre pred prihod, v prihodnost ali pri odprti prisotnosti', () => {
    assert.throws(() => premakniOdhod(ps, ps[0].id, u('11:00'), u('16:00')), napaka('VRSTNI_RED'));
    assert.throws(() => premakniOdhod(ps, ps[0].id, u('16:01'), u('16:00')), napaka('PRIHODNOST'));
    const odprto = dan(['7:00', 'admin']);
    assert.throws(() => premakniOdhod(odprto, odprto[0].id, u('8:00'), u('9:00')), napaka('TEKOCI'));
  });
});

describe('razdeli', () => {
  const ps = dan(['7:00', 'admin', { izredno: true, predmet: 2, opomba: 'x' }], ['9:00', 'plan']);
  test('naredi dva zapisa z enakimi lastnostmi, prvi obdrži id', () => {
    const po = razdeli(ps, id(ps, '7:00'), u('8:00'), u('10:00'));
    assert.deepEqual(opis(po), ['7:00 admin!#2"x" · 8:00 admin!#2"x" · 9:00 plan → …']);
    assert.equal(id(po, '7:00'), id(ps, '7:00'));
  });
  test('tekočega razdeli tudi točno zdaj (»šele od zdaj«)', () => {
    assert.deepEqual(opis(razdeli(ps, id(ps, '9:00'), u('10:00'), u('10:00'))), ['7:00 admin!#2"x" · 9:00 plan · 10:00 plan → …']);
  });
  test('meja mora biti znotraj zapisa', () => {
    for (const ura of ['7:00', '9:00', '9:30']) assert.throws(() => razdeli(ps, id(ps, '7:00'), u(ura), u('10:00')), napaka('VRSTNI_RED'));
    assert.throws(() => razdeli(ps, id(ps, '9:00'), u('10:01'), u('10:00')), napaka('PRIHODNOST'));
  });
});

describe('dodaj', () => {
  const ps = dan(['7:00', 'admin'], ['9:00', 'plan'], ['12:00', 'konec']);
  const zdaj = u('22:00');
  const dodan = (od, do_, kaj = delo('sest')) => opis(dodaj(ps, kaj, u(od), u(do_), zdaj, LJ));

  test('na prazen dan naredi svoj prihod in odhod', () => {
    assert.deepEqual(opis(dodaj([], delo('sest'), u('8:00'), u('9:00'), zdaj, LJ)), ['8:00 sest → 9:00']);
  });
  test('znotraj zapisa tega razreže na dva', () => {
    assert.deepEqual(dodan('7:30', '8:00'), ['7:00 admin · 7:30 sest · 8:00 admin · 9:00 plan → 12:00']);
  });
  test('čez mejo skrajša oba soseda', () => {
    assert.deepEqual(dodan('8:30', '9:30'), ['7:00 admin · 8:30 sest · 9:30 plan → 12:00']);
  });
  test('čez cel zapis tega odstrani', () => {
    assert.deepEqual(dodan('6:30', '9:10'), ['6:30 sest · 9:10 plan → 12:00']);
  });
  test('ob robu podaljša prisotnost', () => {
    assert.deepEqual(dodan('12:00', '13:00'), ['7:00 admin · 9:00 plan · 12:00 sest → 13:00']);
    assert.deepEqual(dodan('6:00', '7:00'), ['6:00 sest · 7:00 admin · 9:00 plan → 12:00']);
  });
  test('zunaj prisotnosti dobi svojo', () => {
    assert.deepEqual(dodan('20:00', '21:30'), ['7:00 admin · 9:00 plan → 12:00', '20:00 sest → 21:30']);
    assert.deepEqual(dodan('5:00', '5:30'), ['5:00 sest → 5:30', '7:00 admin · 9:00 plan → 12:00']);
  });
  test('med dvema prisotnostma ju združi', () => {
    const dve = dan(['7:00', 'admin'], ['12:00', 'konec'], ['13:00', 'plan'], ['15:00', 'konec']);
    assert.deepEqual(opis(dodaj(dve, ODMOR, u('12:00'), u('13:00'), zdaj, LJ)), ['7:00 admin · 12:00 (odmor) · 13:00 plan → 15:00']);
  });
  test('v tekoči zapis: ta teče naprej', () => {
    const tece = dan(['7:00', 'admin']);
    const po = dodaj(tece, delo('sest'), u('8:00'), u('9:00'), u('10:00'), LJ);
    assert.deepEqual(opis(po), ['7:00 admin · 8:00 sest · 9:00 admin → …']);
    assert.deepEqual(opis(dodaj(tece, delo('sest'), u('8:00'), u('10:00'), u('10:00'), LJ)), ['7:00 admin · 8:00 sest · 10:00 admin → …']);
  });
  test('zapolni nezabeležen čas', () => {
    const luknja = izbrisi(ps, id(ps, '7:00'));
    assert.deepEqual(opis(dodaj(luknja, delo('sest'), u('7:30'), u('8:00'), zdaj, LJ)), ['7:00 (prazno) · 7:30 sest · 8:00 (prazno) · 9:00 plan → 12:00']);
  });
  test('v prihodnost ali z obrnjenim časom ni mogoče', () => {
    assert.throws(() => dodan('21:00', '22:01'), napaka('PRIHODNOST'));
    assert.throws(() => dodan('9:00', '9:00'), napaka('VRSTNI_RED'));
  });
});

describe('izbrisi', () => {
  const ps = dan(['7:00', 'admin'], ['8:00', 'plan'], ['9:00', 'sest'], ['10:00', 'konec']);
  test('zapis postane nezabeleženo, prihod in odhod ostaneta', () => {
    assert.deepEqual(opis(izbrisi(ps, id(ps, '7:00'))), ['7:00 (prazno) · 8:00 plan · 9:00 sest → 10:00']);
    assert.deepEqual(opis(izbrisi(ps, id(ps, '9:00'))), ['7:00 admin · 8:00 plan · 9:00 (prazno) → 10:00']);
  });
  test('sosednja prazna odseka se združita', () => {
    const prvi = izbrisi(ps, id(ps, '7:00'));
    assert.deepEqual(opis(izbrisi(prvi, id(prvi, '8:00'))), ['7:00 (prazno) · 9:00 sest → 10:00']);
  });
  test('izbris edinega zapisa pusti prisotnost', () => {
    const en = dan(['7:00', 'admin'], ['8:00', 'konec']);
    assert.deepEqual(opis(izbrisi(en, id(en, '7:00'))), ['7:00 (prazno) → 8:00']);
  });
  test('tekočega in praznega ni mogoče izbrisati', () => {
    const tece = dan(['7:00', 'admin'], ['8:00', 'plan']);
    assert.throws(() => izbrisi(tece, id(tece, '8:00')), napaka('TEKOCI'));
    const prazen = izbrisi(ps, id(ps, '7:00'));
    assert.throws(() => izbrisi(prazen, id(prazen, '7:00')), napaka('PRAZNO'));
  });
  test('cela prisotnost, tudi odprta', () => {
    const tece = dan(['7:00', 'admin'], ['8:00', 'konec'], ['10:12', 'plan']);
    assert.deepEqual(opis(izbrisiPrisotnost(tece, tece[1].id)), ['7:00 admin → 8:00']);
    assert.throws(() => izbrisiPrisotnost(tece, 999), napaka('NI_PRISOTNOSTI'));
  });
});

describe('vprasanje in odgovori', () => {
  test('ne sprašuje pred 4 urami od zadnjega dotika', () => {
    assert.equal(vprasanje(dotiki(['7:00', 'admin']), u('10:59')), null);
  });
  test('vpraša natanko 4 ure po zadnjem dotiku', () => {
    const ps = dotiki(['7:00', 'admin']);
    assert.deepEqual(vprasanje(ps, u('11:00')), { vrsta: 'tece', razlog: 'dotik', prisotnostId: ps[0].id, odsekId: id(ps, '7:00'), od: u('7:00'), do: null });
  });
  test('vpraša 12 ur po prihodu, čeprav je bil zadnji dotik nedavno', () => {
    const ps = dotiki(['6:00', 'admin'], ['9:00', 'plan'], ['12:30', 'sest'], ['16:20', 'nabava']);
    assert.equal(vprasanje(ps, u('17:59')), null);
    assert.equal(vprasanje(ps, u('18:00')).razlog, 'prihod');
    assert.equal(vprasanje(potrdi(ps, id(ps, '16:20'), u('18:00')), u('19:00')), null, 'po odgovoru 12-urnega vprašanja ne ponovi');
  });
  test('»Drži« utiša vprašanje za 4 ure', () => {
    const osnova = dotiki(['7:00', 'admin']);
    const ps = potrdi(osnova, id(osnova, '7:00'), u('11:30'));
    assert.equal(vprasanje(ps, u('15:29')), null);
    assert.equal(vprasanje(ps, u('15:30')).razlog, 'dotik');
  });
  test('brez odprte prisotnosti ne sprašuje', () => {
    assert.equal(vprasanje(dotiki(['12:00', 'admin'], ['15:00', 'konec']), u('23:00')), null);
    assert.equal(vprasanje([], u('23:00')), null);
  });
  test('nov dotik steče takoj, vprašanje za prejšnji zapis ostane', () => {
    const ps = dotiki(['6:55', 'admin'], ['14:20', 'nabava'], ['19:40', 'vzdr']);
    // prvi presledek (6:55–14:20) je prav tako daljši od 4 ur, zato je nepotrjen tudi prvi zapis
    assert.deepEqual(opis(ps), ['6:55 admin? · 14:20 nabava? · 19:40 vzdr → …']);
    assert.deepEqual(vprasanje(ps, u('19:41')), { vrsta: 'koncan', razlog: null, prisotnostId: ps[0].id, odsekId: id(ps, '14:20'), od: u('14:20'), do: u('19:40') });
  });
  test('staro neodgovorjeno vprašanje ne zakrije vprašanja o zapisu, ki še teče', () => {
    const ps = dotiki(['6:55', 'admin'], ['14:20', 'nabava']);
    assert.equal(vprasanje(ps, u('18:19')).vrsta, 'koncan');
    assert.deepEqual(vprasanje(ps, u('18:20')), { vrsta: 'tece', razlog: 'dotik', prisotnostId: ps[0].id, odsekId: id(ps, '14:20'), od: u('14:20'), do: null });
    const poOdgovoru = potrdi(ps, id(ps, '14:20'), u('18:20'));
    assert.equal(vprasanje(poOdgovoru, u('18:21')).odsekId, id(ps, '6:55'), 'po odgovoru pride na vrsto staro vprašanje');
  });
  test('»Konec dela« vprašanja ne izbriše: predolg zapis ostane nepotrjen', () => {
    const ps = dotiki(['6:55', 'admin'], ['15:05', 'konec']);
    assert.deepEqual(opis(ps), ['6:55 admin? → 15:05']);
    assert.deepEqual(vprasanje(ps, u('15:06')), { vrsta: 'koncan', razlog: null, prisotnostId: ps[0].id, odsekId: id(ps, '6:55'), od: u('6:55'), do: u('15:05') });
    assert.deepEqual(opis(odselOb(ps, id(ps, '6:55'), u('14:00'), u('15:06'))), ['6:55 admin → 14:00']);
  });
  test('kdor popravi konec predolgega zapisa, je na vprašanje že odgovoril', () => {
    const odhod = dotiki(['6:55', 'admin'], ['15:05', 'konec']);
    assert.deepEqual(opis(premakniOdhod(odhod, odhod[0].id, u('14:00'), u('15:10'))), ['6:55 admin → 14:00']);
  });
  test('popravek, ki konca predolgega zapisa ne spremeni, vprašanja ne odstrani', () => {
    const ps = dotiki(['6:00', 'plan'], ['6:55', 'admin'], ['14:20', 'nabava'], ['15:00', 'sest'], ['15:30', 'konec']);
    assert.deepEqual(opis(uredi(ps, id(ps, '14:20'), { lastnosti: { izredno: true } }, u('15:40')))[0].split(' · ')[1], '6:55 admin?');
    assert.deepEqual(opis(uredi(ps, id(ps, '14:20'), { do: u('15:10') }, u('15:40')))[0].split(' · ')[1], '6:55 admin?');
    assert.deepEqual(opis(uredi(ps, id(ps, '6:00'), { do: u('6:50') }, u('15:40')))[0].split(' · ')[1], '6:50 admin?');
    assert.deepEqual(opis(premakniOdhod(ps, ps[0].id, u('15:20'), u('15:40')))[0].split(' · ')[1], '6:55 admin?');
  });
  test('»Konec dela« po kratkem zapisu ne sprašuje', () => {
    assert.deepEqual(opis(dotiki(['12:00', 'admin'], ['15:05', 'konec'])), ['12:00 admin → 15:05']);
  });
  test('dotik iste dejavnosti v minuti, ko je zapis začel čakati na odgovor, ni odgovor, ampak nov zapis', () => {
    // pozabljeno čez noč, zjutraj v isti minuti »Konec dela« ali zmoten dotik in nato ista dejavnost kot včeraj
    for (const prvi of ['konec', 'sest']) {
      const ps = dotiki(['15:00', 'vzdr'], ['+1 7:05', prvi], ['+1 7:05', 'vzdr']);
      assert.deepEqual(opis(ps), ['15:00 vzdr? · +1 7:05 vzdr → …']);
      assert.equal(vprasanje(ps, u('+1 7:06')).do, u('+1 7:05'));
    }
  });
  test('»Odšel sem ob« pri tekočem je odhod', () => {
    const ps = dotiki(['6:55', 'admin']);
    assert.deepEqual(opis(odselOb(ps, id(ps, '6:55'), u('15:05'), u('19:40'))), ['6:55 admin → 15:05']);
    assert.throws(() => odselOb(ps, id(ps, '6:55'), u('19:41'), u('19:40')), napaka('PRIHODNOST'));
    assert.throws(() => odselOb(ps, id(ps, '6:55'), u('6:55'), u('19:40')), napaka('VRSTNI_RED'));
  });
  test('»Odšel sem ob« pri končanem naredi iz nadaljevanja nov prihod', () => {
    const ps = dotiki(['12:00', 'admin'], ['14:20', 'nabava'], ['19:40', 'vzdr']);
    const po = odselOb(ps, id(ps, '14:20'), u('15:05'), u('19:45'));
    assert.deepEqual(opis(po), ['12:00 admin · 14:20 nabava → 15:05', '19:40 vzdr → …']);
    assert.equal(vprasanje(po, u('19:45')), null);
    assert.throws(() => odselOb(ps, id(ps, '14:20'), u('19:41'), u('19:45')), napaka('VRSTNI_RED'));
  });
  test('»Začel sem kaj drugega ob« pri tekočem preklopi za nazaj', () => {
    const ps = dotiki(['9:00', 'vzdr']);
    assert.deepEqual(opis(vmesOb(ps, id(ps, '9:00'), u('11:05'), delo('sest'), u('14:10'))), ['9:00 vzdr · 11:05 sest → …']);
    assert.throws(() => vmesOb(ps, id(ps, '9:00'), u('11:05'), null, u('14:10')), napaka('TEKOCI'));
  });
  test('»Začel sem kaj drugega ob« pri končanem zapolni ostanek ali ga pusti nezabeleženega', () => {
    const ps = dotiki(['9:00', 'vzdr'], ['14:10', 'admin']);
    assert.deepEqual(opis(vmesOb(ps, id(ps, '9:00'), u('11:05'), delo('sest'), u('14:15'))), ['9:00 vzdr · 11:05 sest · 14:10 admin → …']);
    assert.deepEqual(opis(vmesOb(ps, id(ps, '9:00'), u('11:05'), null, u('14:15'))), ['9:00 vzdr · 11:05 (prazno) · 14:10 admin → …']);
  });
});

describe('popravek, ki določi nov konec nepotrjenega zapisa, je odgovor', () => {
  const ps = dotiki(['9:00', 'vzdr'], ['14:10', 'admin']);
  test('izhodišče: zapis čaka na odgovor', () => assert.deepEqual(opis(ps), ['9:00 vzdr? · 14:10 admin → …']));
  test('nov konec odstrani oznako', () => {
    assert.deepEqual(opis(uredi(ps, id(ps, '9:00'), { do: u('14:00') }, u('15:00'))), ['9:00 vzdr · 14:00 admin → …']);
  });
  test('popravek, ki konca ne spremeni, ni odgovor', () => {
    const z = id(ps, '9:00');
    assert.deepEqual(opis(uredi(ps, z, { od: u('9:00'), do: u('14:10'), lastnosti: { izredno: true } }, u('15:00'))), ['9:00 vzdr!? · 14:10 admin → …']);
    assert.deepEqual(opis(uredi(ps, z, { od: u('8:45') }, u('15:00'))), ['8:45 vzdr? · 14:10 admin → …']);
  });
  test('enako pri tekočem: dokler vprašanje čaka, sprememba ne šteje kot dotik', () => {
    const tece = dotiki(['9:00', 'vzdr']);
    const po = (ura) => vprasanje(uredi(tece, id(tece, '9:00'), { lastnosti: { izredno: true } }, u(ura)), u('13:30'));
    assert.equal(po('12:59'), null);
    assert.equal(po('13:00').razlog, 'dotik');
  });
  test('caka: končan zapis, dokler je nepotrjen; tekoči, kadar je vprašanje zanj odprto', () => {
    const stanje = (ura) => ['9:00', '14:10'].map((od) => caka(ps, id(ps, od), u(ura)));
    assert.deepEqual(stanje('14:20'), [true, false]);
    assert.deepEqual(stanje('18:10'), [true, true]);
    assert.equal(caka(potrdi(ps, id(ps, '9:00'), u('14:20')), id(ps, '9:00'), u('14:20')), false);
  });
  test('potrdi jo odstrani in ne spremeni ničesar drugega', () => {
    const po = potrdi(ps, id(ps, '9:00'), u('15:00'));
    assert.deepEqual(opis(po), ['9:00 vzdr · 14:10 admin → …']);
    assert.ok(!('nepotrjeno' in po[0].odseki[0]));
    assert.equal(po[0].potrjeno, u('14:10'));
  });
});

describe('popravek nikoli tiho ne potrdi zapisa, ki je tudi po njem predolg', () => {
  const ps = dotiki(['9:00', 'vzdr'], ['14:10', 'admin']);
  const noc = dotiki(['14:00', 'admin'], ['15:00', 'vzdr'], ['+1 7:05', 'sest']);
  const zdaj = u('+1 7:10');
  test('»Začel sem prej« odgovori za zapis pred njim samo, če ta potem traja manj kot 4 ure', () => {
    const zacelPrej = (ura) => opis(uredi(ps, id(ps, '14:10'), { od: u(ura) }, u('14:20')));
    assert.deepEqual(zacelPrej('13:00'), ['9:00 vzdr? · 13:00 admin → …'], 'natanko 4 h');
    assert.deepEqual(zacelPrej('12:59'), ['9:00 vzdr · 12:59 admin → …']);
  });
  test('»Začel sem prej« zjutraj ne potrdi zapisa, pozabljenega čez noč', () => {
    const po = uredi(noc, id(noc, '+1 7:05'), { od: u('+1 7:00') }, zdaj);
    assert.deepEqual(opis(po), ['14:00 admin · 15:00 vzdr? · +1 7:00 sest → …']);
    assert.equal(vprasanje(po, zdaj).do, u('+1 7:00'));
  });
  test('»Začel sem prej«, kadar je vprašanje nastalo po 12 urah od prihoda: ostane, dokler se zapis pred njim konča tako pozno', () => {
    const klic = dotiki(['7:00', 'admin'], ['11:00', 'plan'], ['15:30', 'admin'], ['19:05', 'vzdr']);
    const caka = (ura) => uredi(klic, id(klic, '19:05'), { od: u(ura) }, u('19:10'))[0].odseki[2].nepotrjeno;
    assert.deepEqual([caka('19:00'), caka('18:59')], [true, undefined]);
  });
  test('»Končal sem prej« je odgovor, razen če zapis še vedno traja vsaj 12 ur', () => {
    const koncan = dotiki(['15:00', 'vzdr'], ['+1 7:05', 'konec']);
    const konec = (ura) => opis(premakniOdhod(koncan, koncan[0].id, u(ura), zdaj));
    assert.deepEqual(konec('+1 7:00'), ['15:00 vzdr? → +1 7:00']);
    assert.deepEqual(konec('+1 3:00'), ['15:00 vzdr? → +1 3:00'], 'natanko 12 h');
    assert.deepEqual(konec('+1 2:59'), ['15:00 vzdr → +1 2:59']);
  });
  test('»Razdeli« in »Dodaj zapis« nista odgovor: vprašanje ostane pri vsakem delu, ki ima zanj še razlog', () => {
    assert.deepEqual(opis(razdeli(noc, id(noc, '15:00'), u('16:00'), zdaj)), ['14:00 admin · 15:00 vzdr · 16:00 vzdr? · +1 7:05 sest → …']);
    assert.deepEqual(opis(razdeli(noc, id(noc, '15:00'), u('+1 3:00'), zdaj)), ['14:00 admin · 15:00 vzdr? · +1 3:00 vzdr? · +1 7:05 sest → …']);
    assert.deepEqual(opis(dodaj(noc, ODMOR, u('15:30'), u('16:00'), zdaj, LJ)), ['14:00 admin · 15:00 vzdr · 15:30 (odmor) · 16:00 vzdr? · +1 7:05 sest → …']);
    assert.deepEqual(opis(dodaj(noc, ODMOR, u('+1 4:00'), u('+1 4:30'), zdaj, LJ)), ['14:00 admin · 15:00 vzdr? · +1 4:00 (odmor) · +1 4:30 vzdr? · +1 7:05 sest → …'], 'drugi del je kratek, a se konča 17 h po prihodu');
    assert.deepEqual(opis(razdeli(ps, id(ps, '9:00'), u('11:00'), u('15:00'))), ['9:00 vzdr · 11:00 vzdr · 14:10 admin → …'], 'oba dela sta kratka');
    assert.deepEqual(opis(dodaj(ps, delo('sest'), u('11:00'), u('12:00'), u('15:00'), LJ)), ['9:00 vzdr · 11:00 sest · 12:00 vzdr · 14:10 admin → …']);
  });
  test('včerajšnji večerni klic, dodan v zapis, pozabljen od popoldneva do jutra, ne potrdi niti časa pred njim niti po njem', () => {
    const pozabljen = dotiki(['6:55', 'plan'], ['10:30', 'nadzor'], ['14:10', 'vzdr'], ['+1 6:55', 'plan']);
    assert.deepEqual(opis(dodaj(pozabljen, delo('vzdr'), u('20:00'), u('20:30'), zdaj, LJ)),
      ['6:55 plan · 10:30 nadzor · 14:10 vzdr? · 20:00 vzdr · 20:30 vzdr? · +1 6:55 plan → …']);
  });
  test('»Začel sem drugo delo«: če bi novo delo trajalo vsaj 12 ur, vpraša še zanj', () => {
    const vmes = (ura, novo = delo('nabava')) => opis(vmesOb(noc, id(noc, '15:00'), u(ura), novo, zdaj));
    assert.deepEqual(vmes('16:00'), ['14:00 admin · 15:00 vzdr · 16:00 nabava? · +1 7:05 sest → …']);
    assert.deepEqual(vmes('16:00', null), ['14:00 admin · 15:00 vzdr · 16:00 (prazno) · +1 7:05 sest → …']);
    assert.deepEqual(vmes('20:00'), ['14:00 admin · 15:00 vzdr · 20:00 nabava · +1 7:05 sest → …']);
    const tece = dotiki(['15:00', 'vzdr']);
    const poVmes = (ura) => vprasanje(vmesOb(tece, id(tece, '15:00'), u(ura), delo('nabava'), zdaj), zdaj)?.od;
    assert.deepEqual([poVmes('16:00'), poVmes('20:00')], [u('16:00'), undefined]);
  });
});

describe('vprašanje odpade, ko nima več razloga: kot da bi se dotaknil že ob popravljenih urah', () => {
  test('»Začel sem prej« skrajša zapis, o katerem aplikacija sprašuje samo zaradi 12 ur od prihoda', () => {
    const dolgDan = dotiki(['6:00', 'plan'], ['9:00', 'vzdr'], ['12:30', 'nadzor'], ['15:30', 'vzdr'], ['17:30', 'sest'], ['18:05', 'admin']);
    assert.deepEqual(opis(dolgDan)[0].split(' · ')[4], '17:30 sest?');
    assert.deepEqual(opis(uredi(dolgDan, id(dolgDan, '18:05'), { od: u('17:50') }, u('18:06')))[0].split(' · ')[4], '17:30 sest');
  });
  test('zapis, ki mu podaljšan sosed vzame večino časa', () => {
    const caka5h = dotiki(['7:00', 'plan'], ['9:00', 'sest'], ['14:00', 'vzdr']);
    const po = (ura) => opis(uredi(caka5h, id(caka5h, '7:00'), { do: u(ura) }, u('14:10')));
    assert.deepEqual(po('10:00'), ['7:00 plan · 10:00 sest? · 14:00 vzdr → …'], 'natanko 4 h');
    assert.deepEqual(po('10:01'), ['7:00 plan · 10:01 sest · 14:00 vzdr → …']);
  });
});

describe('tekoči zapis, pozabljen čez noč: predolg del vzame vprašanje s seboj', () => {
  const tece = dotiki(['15:00', 'vzdr']);
  const zdaj = u('+1 7:30');
  const v = (ps, f, ...ostalo) => opis(f(ps, id(ps, '15:00'), ...ostalo, zdaj));

  test('delitev', () => {
    assert.deepEqual(v(tece, razdeli, u('+1 7:00')), ['15:00 vzdr? · +1 7:00 vzdr → …']);
    assert.deepEqual(v(tece, razdeli, u('19:00')), ['15:00 vzdr? · 19:00 vzdr → …'], 'natanko 4 h');
    assert.deepEqual(v(tece, razdeli, u('18:59')), ['15:00 vzdr · 18:59 vzdr → …']);
  });
  test('»Začel sem drugo delo ob« je odgovor, razen če zapis tudi potem traja vsaj 12 ur', () => {
    assert.deepEqual(v(tece, vmesOb, u('+1 7:00'), delo('plan')), ['15:00 vzdr? · +1 7:00 plan → …']);
    assert.deepEqual(v(tece, vmesOb, u('+1 3:00'), delo('plan')), ['15:00 vzdr? · +1 3:00 plan → …'], 'natanko 12 h');
    assert.deepEqual(v(tece, vmesOb, u('+1 2:59'), delo('plan')), ['15:00 vzdr · +1 2:59 plan → …']);
  });
  test('dodan zapis', () => {
    assert.deepEqual(opis(dodaj(tece, ODMOR, u('+1 6:00'), u('+1 6:30'), zdaj, LJ)), ['15:00 vzdr? · +1 6:00 (odmor) · +1 6:30 vzdr → …']);
  });
  test('če je bil na vprašanje že dan odgovor »Drži«, ne sprašuje še enkrat', () => {
    const potrjen = potrdi(tece, id(tece, '15:00'), u('+1 6:50'));
    assert.deepEqual(v(potrjen, razdeli, u('+1 7:00')), ['15:00 vzdr · +1 7:00 vzdr → …']);
  });
  test('»Odšel sem ob« z uro, po kateri bi zapis trajal vsaj 12 ur, je lahko napačen dan, zato vprašanje ostane', () => {
    assert.deepEqual(v(tece, odselOb, u('+1 3:00')), ['15:00 vzdr? → +1 3:00']);
    assert.deepEqual(v(tece, odselOb, u('+1 2:59')), ['15:00 vzdr → +1 2:59']);
    const koncan = dotiki(['15:00', 'vzdr'], ['+1 7:05', 'sest']);
    assert.deepEqual(v(koncan, odselOb, u('+1 3:00')), ['15:00 vzdr? → +1 3:00', '+1 7:05 sest → …']);
  });
});

describe('primerjaj', () => {
  test('zapis brez trajanja ne šteje kot izbrisan', () => {
    const prej = dan(['6:55', 'admin'], ['10:05', 'sest']);
    const potem = preklopi(prej, delo('admin'), u('10:05'), LJ);
    assert.deepEqual(primerjaj(prej, potem, u('10:05')).izbrisani, []);
  });
  test('našteje spremenjene in nove zapise', () => {
    const prej = dan(['7:00', 'admin'], ['9:00', 'plan'], ['12:00', 'konec']);
    const r = primerjaj(prej, dodaj(prej, delo('sest'), u('8:30'), u('9:30'), u('13:00'), LJ), u('13:00'));
    assert.deepEqual(r.spremenjeni.map((z) => [z.odsek.dejavnost, z.prejOd, z.prejDo, z.od, z.do]), [
      ['admin', u('7:00'), u('9:00'), u('7:00'), u('8:30')],
      ['plan', u('9:00'), u('12:00'), u('9:30'), u('12:00')],
    ]);
    assert.deepEqual(r.novi.map((z) => [z.odsek.dejavnost, z.od, z.do]), [['sest', u('8:30'), u('9:30')]]);
    assert.deepEqual(r.izbrisani, []);
  });
});

describe('preveri in najdi', () => {
  const dobra = dan(['7:00', 'admin'], ['8:00', 'plan'], ['9:00', 'konec']);
  const pokvari = (f) => { const k = structuredClone(dobra); f(k); return k; };

  test('veljavno stanje ne vrže napake', () => assert.doesNotThrow(() => preveri(dobra)));

  for (const [opisNapake, f] of [
    ['začetka v napačnem vrstnem redu', (k) => { k[0].odseki[1].zacetek = k[0].odseki[0].zacetek; }],
    ['konec pred zadnjim začetkom', (k) => { k[0].konec = k[0].odseki[1].zacetek; }],
    ['čas v milisekundah', (k) => { k[0].konec *= 60000; }],
    ['necela minuta', (k) => { k[0].konec += 0.5; }],
    ['prisotnost brez odsekov', (k) => { k[0].odseki = []; }],
    ['neznan pas', (k) => { k[0].pas = 'Luna/Morje'; }],
    ['podvojen id', (k) => { k[0].odseki[1].id = k[0].odseki[0].id; }],
    ['delo brez dejavnosti', (k) => { k[0].odseki[0].dejavnost = null; }],
    ['izreden odmor', (k) => { Object.assign(k[0].odseki[0], { vrsta: 'odmor', dejavnost: null, izredno: true }); }],
    ['neznana vrsta', (k) => { k[0].odseki[0].vrsta = 'dopust'; }],
    ['dva prazna soseda', (k) => { k[0].odseki.forEach((o) => Object.assign(o, { vrsta: 'prazno', dejavnost: null })); }],
    ['tekoč zapis, označen kot nepotrjen', (k) => { k[0].konec = null; k[0].odseki[1].nepotrjeno = true; }],
    ['tekoč prazen odsek', (k) => { k[0].konec = null; Object.assign(k[0].odseki[1], { vrsta: 'prazno', dejavnost: null }); }],
    ['prekrivanje prisotnosti', (k) => { const d = structuredClone(k[0]); d.id = 90; d.odseki = [{ ...d.odseki[0], id: 91, zacetek: d.konec - 1 }]; k.push({ ...d, konec: d.konec + 9 }); }],
    ['odprta prisotnost, ki ni zadnja', (k) => { const d = structuredClone(k[0]); d.id = 90; d.odseki = [{ ...d.odseki[0], id: 91, zacetek: d.konec + 5 }]; k[0].konec = null; k.push({ ...d, konec: d.konec + 9 }); }],
  ]) test(`zavrne: ${opisNapake}`, () => assert.throws(() => preveri(pokvari(f)), napaka('NEVELJAVNO')));

  test('najdi vrne meje odseka', () => {
    const r = najdi(dobra, id(dobra, '8:00'));
    assert.deepEqual([r.prisotnost, r.odsek, r.mesto, r.od, r.do], [dobra[0], dobra[0].odseki[1], 1, u('8:00'), u('9:00')]);
    assert.equal(najdi(dobra, 777), null);
    const tece = dan(['7:00', 'admin']);
    assert.equal(najdi(tece, id(tece, '7:00')).do, null);
  });
});

describe('nedotaknjene prisotnosti', () => {
  test('ostanejo isti objekti, da shramba zapiše samo spremenjene', () => {
    const ps = dan(['7:00', 'admin'], ['8:00', 'konec'], ['10:00', 'plan']);
    assert.equal(preklopi(ps, delo('sest'), u('11:00'), LJ)[0], ps[0]);
    assert.equal(uredi(ps, id(ps, '7:00'), { lastnosti: { izredno: true } }, u('11:00'))[1], ps[1]);
    assert.equal(dodaj(ps, delo('sest'), u('8:30'), u('9:00'), u('11:00'), LJ)[0], ps[0]);
  });
});
