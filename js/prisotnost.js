// Pravila beleženja. Edini kraj, kjer nastajajo in se spreminjajo zapisi.
//
// Prisotnost (prihod–odhod) je razdeljena na odseke. Shranjen je samo začetek vsakega odseka;
// konča se tam, kjer se začne naslednji, zadnji pa ob odhodu. Vrzeli in prekrivanja zato ni mogoče
// niti zapisati, vsota odsekov pa je vedno enaka času od prihoda do odhoda.
//
// Vse funkcije so čiste: ne berejo ure, ne spreminjajo argumentov in vrnejo nov seznam prisotnosti.
// Natančen opis pravil: docs/zasnova.md, razdelki 2–4.

export const VPRASAJ_PO_DOTIKU = 240; // 4 ure
export const VPRASAJ_PO_PRIHODU = 720; // 12 ur
const URA_NAZAJ_DOPUSTNO = 2; // telefon sme uro popraviti za toliko minut, ne da bi se pritoževali
const POZEN_DOTIK = 60; // za toliko minut se skupna meja premakne; pri večjem premiku ne vemo, kaj je bilo vmes

const NAJMANJSA_MINUTA = Date.UTC(2000, 0) / 60000;
const NAJVECJA_MINUTA = Date.UTC(2100, 0) / 60000;

export class Napaka extends Error {
  constructor(koda, podatki) {
    super(podatki?.razlog ? `${koda}: ${podatki.razlog}` : koda);
    this.koda = koda;
    this.podatki = podatki;
  }
}

// ---------------------------------------------------------------- gradniki

const prihod = (p) => p.odseki[0].zacetek;
const zadnji = (seznam) => seznam[seznam.length - 1];
const konecOdseka = (p, mesto) => (mesto + 1 < p.odseki.length ? p.odseki[mesto + 1].zacetek : p.konec);
/** Tekoči odsek in odprta prisotnost nimata konca; za primerjave velja, da trajata v neskončnost. */
const aliNeskoncno = (minuta) => minuta ?? Infinity;

const novId = (prisotnosti) => prisotnosti.reduce(
  (najvecji, p) => p.odseki.reduce((n, o) => Math.max(n, o.id), Math.max(najvecji, p.id)), 0) + 1;

function narediOdsek(novo, zacetek, id) {
  const jeDelo = novo.vrsta === 'delo';
  return {
    id,
    zacetek,
    vrsta: novo.vrsta,
    dejavnost: jeDelo ? novo.dejavnost : null,
    izredno: jeDelo && Boolean(novo.izredno),
    predam: jeDelo && Boolean(novo.predam),
    predmet: jeDelo ? novo.predmet ?? null : null,
    opomba: novo.vrsta === 'prazno' ? '' : novo.opomba ?? '',
  };
}

function brezVprasanja(odsek) {
  const { nepotrjeno, ...ostalo } = odsek;
  return ostalo;
}

/** Nov konec zapisa je odgovor na vprašanje, razen če zapis tudi potem traja 12 ur ali več: to potrdi samo »Drži«. */
const zNovimKoncem = (odsek, konec) => (konec - odsek.zacetek >= VPRASAJ_PO_PRIHODU ? odsek : brezVprasanja(odsek));

/** Tekoči zapis, kakršen ostane, ko ga dotik ali popravek konča: če vprašanje zanj že čaka, ga vzame s seboj. */
const koncanTekoci = (p, ob) => (razlogZaVprasanje(p, ob) ? { ...zadnji(p.odseki), nepotrjeno: true } : zadnji(p.odseki));

/** Prisotnost s poznejšim prihodom: vprašanje, ki je nastalo samo zaradi 12 ur od prejšnjega, nima več razloga. */
function zNovimPrihodom(p) {
  const brezRazloga = (o, konec) => o.nepotrjeno && konec - o.zacetek < VPRASAJ_PO_DOTIKU && konec - prihod(p) < VPRASAJ_PO_PRIHODU;
  return { ...p, odseki: p.odseki.map((o, i) => (brezRazloga(o, konecOdseka(p, i)) ? brezVprasanja(o) : o)) };
}

const zdruziPrazne = (odseki) => odseki.filter((o, i) => i === 0 || o.vrsta !== 'prazno' || odseki[i - 1].vrsta !== 'prazno');

/** Zamenja prisotnosti `stare` z `nove`; vse druge ostanejo isti objekti. */
const zamenjaj = (prisotnosti, stare, nove) => [...prisotnosti.filter((p) => !stare.includes(p)), ...nove]
  .sort((a, b) => prihod(a) - prihod(b));

export function zahtevajOdsek(prisotnosti, odsekId) {
  const najden = najdi(prisotnosti, odsekId);
  if (!najden) throw new Napaka('NI_ODSEKA');
  return najden;
}

function zahtevajPrisotnost(prisotnosti, prisotnostId) {
  const p = prisotnosti.find((kandidat) => kandidat.id === prisotnostId);
  if (!p) throw new Napaka('NI_PRISOTNOSTI');
  return p;
}

const neVPrihodnost = (minuta, zdaj) => { if (minuta > zdaj) throw new Napaka('PRIHODNOST'); };

/** Ura telefona sme zaostajati za zadnjim shranjenim časom največ za popravek ure; sicer je nekaj narobe. */
function usklajenZdaj(prisotnosti, zdaj) {
  const p = zadnji(prisotnosti);
  if (!p) return zdaj;
  const shranjen = p.konec ?? zadnji(p.odseki).zacetek;
  if (shranjen - zdaj > URA_NAZAJ_DOPUSTNO) throw new Napaka('URA_NAZAJ', { zadnji: shranjen });
  return Math.max(zdaj, shranjen);
}

/** Popravljena prisotnost `p` ne sme segati v nobeno drugo; stik je dovoljen. */
function brezPrekrivanja(prisotnosti, stara, p) {
  for (const druga of prisotnosti) {
    if (druga === stara) continue;
    if (prihod(p) < aliNeskoncno(druga.konec) && aliNeskoncno(p.konec) > prihod(druga)) {
      throw new Napaka('PREKRIVANJE', { meja: prihod(druga) < prihod(stara) ? druga.konec : prihod(druga) });
    }
  }
  return p;
}

// ---------------------------------------------------------------- branje

export function odprta(prisotnosti) {
  const p = zadnji(prisotnosti);
  return p && p.konec === null ? p : null;
}

export function tekoci(prisotnosti) {
  const p = odprta(prisotnosti);
  return p ? zadnji(p.odseki) : null;
}

export function najdi(prisotnosti, odsekId) {
  for (const prisotnost of prisotnosti) {
    const mesto = prisotnost.odseki.findIndex((o) => o.id === odsekId);
    if (mesto >= 0) {
      const odsek = prisotnost.odseki[mesto];
      return { prisotnost, odsek, mesto, od: odsek.zacetek, do: konecOdseka(prisotnost, mesto) };
    }
  }
  return null;
}

// ---------------------------------------------------------------- beleženje

/** Je `novo` isto opravilo kot `odsek`? Lastnosti, ki v `novo` niso podane, ne štejejo. */
function istoOpravilo(odsek, novo) {
  if (odsek.vrsta !== novo.vrsta) return false;
  if (novo.vrsta !== 'delo') return true;
  return odsek.dejavnost === novo.dejavnost
    && ['izredno', 'predam', 'predmet'].every((kaj) => novo[kaj] === undefined || novo[kaj] === odsek[kaj]);
}

/** Dotik dejavnosti, odmora ali »Nadaljuj«: konča prejšnji zapis in začne novega. Na odgovor o predolgem ne čaka. */
export function preklopi(prisotnosti, novo, zdaj, pas) {
  const ob = usklajenZdaj(prisotnosti, zdaj);
  const id = novId(prisotnosti);
  const p = zadnji(prisotnosti);
  const tece = p?.konec === null;
  const pravkarKoncana = p?.konec === ob; // dotik v isti minuti kot odhod tega prekliče

  if (!tece && novo.vrsta === 'odmor' && !pravkarKoncana) throw new Napaka('NI_PRISOTNOSTI');
  if (!tece && !pravkarKoncana) {
    return [...prisotnosti, { id, pas, konec: null, potrjeno: ob, odseki: [narediOdsek(novo, ob, id + 1)] }];
  }

  const istaMinuta = tece && zadnji(p.odseki).zacetek === ob; // dotik v isti minuti nadomesti prejšnjega
  let { odseki } = p;
  if (tece) odseki = istaMinuta ? odseki.slice(0, -1) : [...odseki.slice(0, -1), koncanTekoci(p, ob)];

  // Zapisa, ki čaka na odgovor, vrnitev ne nadaljuje: s tem bi tiho potrdila, da je trajal do zdaj.
  const prejsnji = zadnji(odseki);
  const vrnitev = (istaMinuta || pravkarKoncana) && prejsnji && !prejsnji.nepotrjeno && istoOpravilo(prejsnji, novo);
  if (!vrnitev) odseki = [...odseki, narediOdsek(novo, ob, id)];
  return zamenjaj(prisotnosti, [p], [{ ...p, konec: null, potrjeno: ob, odseki }]);
}

export function konecDela(prisotnosti, zdaj) {
  const p = odprta(prisotnosti);
  if (!p) throw new Napaka('NI_PRISOTNOSTI');
  const ob = usklajenZdaj(prisotnosti, zdaj);
  const odseki = p.odseki.slice(0, -1);
  if (zadnji(p.odseki).zacetek < ob) odseki.push(koncanTekoci(p, ob)); // zapis brez trajanja odpade
  return zamenjaj(prisotnosti, [p], odseki.length ? [{ ...p, konec: ob, odseki }] : []);
}

// ---------------------------------------------------------------- popravki

/**
 * Spremeni meje in lastnosti zapisa. Odsek, ki ga novi čas prekrije, izgine. Čas, ki ga zapis zapusti, dobi sosed,
 * če gre za pozen dotik; sicer ostane nezabeležen.
 */
export function uredi(prisotnosti, odsekId, { od, do: do_, lastnosti } = {}, zdaj) {
  const { prisotnost: p, odsek, mesto, od: staroOd, do: staroDo } = zahtevajOdsek(prisotnosti, odsekId);
  if (odsek.vrsta === 'prazno') throw new Napaka('PRAZNO');
  const tece = staroDo === null;
  if (tece && do_ !== undefined) throw new Napaka('TEKOCI');

  const novoOd = od ?? staroOd;
  const novoDo = do_ ?? staroDo;
  if (novoOd !== staroOd) neVPrihodnost(novoOd, zdaj);
  if (novoDo !== staroDo) neVPrihodnost(novoDo, zdaj);
  if (aliNeskoncno(novoDo) <= novoOd) throw new Napaka('VRSTNI_RED');
  const prekrivaStarega = novoOd < aliNeskoncno(staroDo) && aliNeskoncno(novoDo) > staroOd;
  if (!prekrivaStarega && p.odseki.length > 1) throw new Napaka('PREMIK');

  const id = novId(prisotnosti);

  const pred = p.odseki.slice(0, mesto).filter((o) => o.zacetek < novoOd);
  if (pred.length && novoOd !== staroOd) {
    const sosed = zadnji(pred);
    // »Začel sem prej« odgovori tudi za zapis pred tem, če ta potem ni več predolg. Če sta se srečala po 12 urah
    // od prihoda, vprašanje ostane: uporabnik je morda vmes odšel.
    const kratek = novoOd - sosed.zacetek < VPRASAJ_PO_DOTIKU && staroOd < prihod(p) + VPRASAJ_PO_PRIHODU;
    if (novoOd - staroOd > POZEN_DOTIK) pred.push(narediOdsek({ vrsta: 'prazno' }, staroOd, id));
    else if (kratek) pred[pred.length - 1] = brezVprasanja(sosed);
  }
  const za = p.odseki.slice(mesto + 1).filter((o, i) => aliNeskoncno(konecOdseka(p, mesto + 1 + i)) > novoDo);
  if (za.length && staroDo - novoDo > POZEN_DOTIK) za.unshift(narediOdsek({ vrsta: 'prazno' }, novoDo, id + 1));
  else if (za.length) za[0] = { ...za[0], zacetek: novoDo };

  let spremenjen = narediOdsek({ ...odsek, ...lastnosti }, novoOd, odsek.id);
  if (odsek.nepotrjeno) spremenjen.nepotrjeno = true;
  if (novoDo !== staroDo) spremenjen = zNovimKoncem(spremenjen, novoDo);
  const nova = {
    ...p,
    konec: za.length ? p.konec : novoDo,
    potrjeno: tece && !razlogZaVprasanje(p, zdaj) ? zdaj : p.potrjeno, // dokler vprašanje čaka, to ni odgovor nanj
    odseki: zdruziPrazne([...pred, spremenjen, ...za]),
  };
  return zamenjaj(prisotnosti, [p], [brezPrekrivanja(prisotnosti, p, prihod(nova) > prihod(p) ? zNovimPrihodom(nova) : nova)]);
}

/** »Končal sem prej« in popravek odhoda. */
export function premakniOdhod(prisotnosti, prisotnostId, minuta, zdaj) {
  const p = zahtevajPrisotnost(prisotnosti, prisotnostId);
  if (p.konec === null) throw new Napaka('TEKOCI');
  neVPrihodnost(minuta, zdaj);
  if (minuta <= prihod(p)) throw new Napaka('VRSTNI_RED');
  const odseki = p.odseki.filter((o) => o.zacetek < minuta);
  odseki.push(zNovimKoncem(odseki.pop(), minuta));
  return zamenjaj(prisotnosti, [p], [brezPrekrivanja(prisotnosti, p, { ...p, konec: minuta, odseki })]);
}

export function razdeli(prisotnosti, odsekId, minuta, zdaj) {
  const { prisotnost: p, odsek: najden, mesto, od, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  if (do_ === null) neVPrihodnost(minuta, zdaj);
  if (minuta <= od || minuta >= aliNeskoncno(do_)) throw new Napaka('VRSTNI_RED');
  const odsek = do_ === null ? koncanTekoci(p, zdaj) : najden;
  const prvi = zNovimKoncem(odsek, minuta);
  const drugi = zNovimKoncem({ ...odsek, id: novId(prisotnosti), zacetek: minuta }, do_);
  return zamenjaj(prisotnosti, [p], [{ ...p, odseki: p.odseki.toSpliced(mesto, 1, prvi, drugi) }]);
}

/** Vstavi zapis [od, do_). Novi zapis prevlada, prisotnost se po potrebi podaljša, združi ali nastane na novo. */
export function dodaj(prisotnosti, novo, od, do_, zdaj, pas) {
  neVPrihodnost(Math.max(od, do_), zdaj);
  if (do_ <= od) throw new Napaka('VRSTNI_RED');
  let id = novId(prisotnosti);
  const vstavljen = narediOdsek(novo, od, id++);

  const dotaknjene = prisotnosti.filter((p) => prihod(p) <= do_ && aliNeskoncno(p.konec) >= od);
  if (dotaknjene.length === 0) {
    return zamenjaj(prisotnosti, [], [{ id, pas, konec: do_, potrjeno: do_, odseki: [vstavljen] }]);
  }

  const pred = [];
  const za = [];
  for (const p of dotaknjene) {
    p.odseki.forEach((o, i) => {
      const konec = konecOdseka(p, i);
      const prekrit = o.zacetek < do_ && aliNeskoncno(konec) > od;
      if (o.zacetek < od) pred.push(prekrit ? zNovimKoncem(konec === null ? koncanTekoci(p, zdaj) : o, od) : o);
      if (aliNeskoncno(konec) > do_) za.push(prekrit ? zNovimKoncem({ ...o, zacetek: do_, id: o.zacetek < od ? id++ : o.id }, konec) : o);
    });
  }
  const zadnjaDotaknjena = zadnji(dotaknjene);
  return zamenjaj(prisotnosti, dotaknjene, [{
    ...dotaknjene[0],
    konec: zadnjaDotaknjena.konec === null ? null : Math.max(do_, zadnjaDotaknjena.konec),
    potrjeno: zadnjaDotaknjena.potrjeno,
    odseki: zdruziPrazne([...pred, vstavljen, ...za]),
  }]);
}

/** Zapis postane »nezabeleženo«; prihod in odhod ostaneta, kjer sta. */
export function izbrisi(prisotnosti, odsekId) {
  const { prisotnost: p, odsek, mesto, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  if (do_ === null) throw new Napaka('TEKOCI');
  if (odsek.vrsta === 'prazno') throw new Napaka('PRAZNO');
  const prazen = narediOdsek({ vrsta: 'prazno' }, odsek.zacetek, odsek.id);
  return zamenjaj(prisotnosti, [p], [{ ...p, odseki: zdruziPrazne(p.odseki.with(mesto, prazen)) }]);
}

/** »Od … do … nisem bil v službi«: nezabeležen čas ne šteje več v prisotnost. Če je sredi nje, nastaneta odhod in nov prihod. */
export function izvzemi(prisotnosti, odsekId) {
  const { prisotnost: p, odsek, mesto, od } = zahtevajOdsek(prisotnosti, odsekId);
  if (odsek.vrsta !== 'prazno') throw new Napaka('NI_ODSEKA');
  const pred = p.odseki.slice(0, mesto);
  const za = p.odseki.slice(mesto + 1);
  return zamenjaj(prisotnosti, [p], [
    ...(pred.length ? [{ ...p, konec: od, odseki: pred }] : []),
    ...(za.length ? [zNovimPrihodom({ ...p, id: pred.length ? novId(prisotnosti) : p.id, odseki: za })] : []),
  ]);
}

export const izbrisiPrisotnost = (prisotnosti, prisotnostId) => zamenjaj(prisotnosti, [zahtevajPrisotnost(prisotnosti, prisotnostId)], []);

// ---------------------------------------------------------------- pozabljeni dotiki

/** Zakaj je treba pri tekočem zapisu vprašati, ali drži? 'dotik' | 'prihod' | null */
function razlogZaVprasanje(p, zdaj) {
  if (zdaj - Math.max(p.potrjeno, zadnji(p.odseki).zacetek) >= VPRASAJ_PO_DOTIKU) return 'dotik';
  const meja = prihod(p) + VPRASAJ_PO_PRIHODU;
  return zdaj >= meja && p.potrjeno < meja ? 'prihod' : null;
}

/** Ali je treba uporabnika vprašati, če zapis drži? Ure nikoli ne predlaga. Tekoči zapis ima prednost, ker še raste. */
export function vprasanje(prisotnosti, zdaj) {
  const o = odprta(prisotnosti);
  const razlog = o && razlogZaVprasanje(o, zdaj);
  if (razlog) {
    const odsek = zadnji(o.odseki);
    return { vrsta: 'tece', razlog, prisotnostId: o.id, odsekId: odsek.id, od: odsek.zacetek, do: null };
  }
  for (let i = prisotnosti.length - 1; i >= 0; i--) {
    const p = prisotnosti[i];
    const mesto = p.odseki.findLastIndex((o) => o.nepotrjeno);
    if (mesto >= 0) {
      return { vrsta: 'koncan', razlog: null, prisotnostId: p.id, odsekId: p.odseki[mesto].id, od: p.odseki[mesto].zacetek, do: konecOdseka(p, mesto) };
    }
  }
  return null;
}

/** Ali ta zapis čaka na odgovor? Končan, dokler je nepotrjen; tekoči, kadar je vprašanje zanj odprto. */
export function caka(prisotnosti, odsekId, zdaj) {
  const { odsek, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  return do_ === null ? vprasanje(prisotnosti, zdaj)?.odsekId === odsekId : Boolean(odsek.nepotrjeno);
}

/** »Drži« */
export function potrdi(prisotnosti, odsekId, zdaj) {
  const { prisotnost: p, odsek, mesto, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  return zamenjaj(prisotnosti, [p], [{
    ...p,
    potrjeno: do_ === null ? zdaj : p.potrjeno,
    odseki: p.odseki.with(mesto, brezVprasanja(odsek)),
  }]);
}

function zahtevajZnotraj(minuta, od, do_, zdaj) {
  if (do_ === null) neVPrihodnost(minuta, zdaj);
  if (minuta <= od || minuta > aliNeskoncno(do_)) throw new Napaka('VRSTNI_RED');
}

/** »Odšel sem ob …«: kar zapisu sledi, je nov prihod. */
export function odselOb(prisotnosti, odsekId, minuta, zdaj) {
  const { prisotnost: p, odsek, mesto, od, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  zahtevajZnotraj(minuta, od, do_, zdaj);
  const koncan = zNovimKoncem(do_ === null ? koncanTekoci(p, zdaj) : odsek, minuta);
  const koncana = { ...p, konec: minuta, odseki: [...p.odseki.slice(0, mesto), koncan] };
  const ostanek = p.odseki.slice(mesto + 1);
  const prviZapis = ostanek.findIndex((o) => o.vrsta !== 'prazno');
  const nadaljevanje = prviZapis < 0 ? [] : [zNovimPrihodom({ ...p, id: novId(prisotnosti), odseki: ostanek.slice(prviZapis) })];
  return zamenjaj(prisotnosti, [p], [koncana, ...nadaljevanje]);
}

/**
 * »Začel sem drugo delo ob …«: od te ure do starega konca velja `novo`; null pomeni nezabeleženo.
 * Če bi tudi novo delo trajalo 12 ur ali več, čaka na odgovor še to.
 */
export function vmesOb(prisotnosti, odsekId, minuta, novo, zdaj) {
  const { do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  if (do_ === null && novo === null) throw new Napaka('TEKOCI');
  const razdeljene = razdeli(prisotnosti, odsekId, minuta, zdaj);
  const { prisotnost: p, mesto } = najdi(razdeljene, odsekId);
  const drugi = p.odseki[mesto + 1];
  const predolg = (do_ ?? zdaj) - minuta >= VPRASAJ_PO_PRIHODU;
  const zamenjan = { ...narediOdsek(novo ?? { vrsta: 'prazno' }, minuta, drugi.id), ...(predolg && do_ !== null && novo && { nepotrjeno: true }) };
  return zamenjaj(razdeljene, [p], [{
    ...p,
    potrjeno: do_ === null && !predolg ? zdaj : p.potrjeno,
    odseki: zdruziPrazne(p.odseki.with(mesto + 1, zamenjan)),
  }]);
}

// ---------------------------------------------------------------- varovalki

/** Kaj se je z zapisi zgodilo? Po tem shramba ve, ali mora pred zapisom vprašati. */
export function primerjaj(prej, potem, zdaj) {
  const zapisi = (prisotnosti, brez) => new Map(prisotnosti.filter((p) => !brez.has(p)).flatMap((p) => p.odseki
    .map((odsek, i) => [odsek.id, { odsek, od: odsek.zacetek, do: konecOdseka(p, i) ?? Math.max(zdaj, odsek.zacetek) }])
    .filter(([, z]) => z.odsek.vrsta !== 'prazno')));
  const stari = zapisi(prej, new Set(potem));
  const novi = zapisi(potem, new Set(prej));
  return {
    izbrisani: [...stari].filter(([id, z]) => !novi.has(id) && z.do > z.od).map(([, z]) => z),
    spremenjeni: [...novi]
      .filter(([id, z]) => stari.has(id) && (stari.get(id).od !== z.od || stari.get(id).do !== z.do))
      .map(([id, z]) => ({ odsek: z.odsek, prejOd: stari.get(id).od, prejDo: stari.get(id).do, od: z.od, do: z.do })),
    novi: [...novi].filter(([id]) => !stari.has(id)).map(([, z]) => z),
  };
}

const znaniPasovi = new Set();
function jePas(pas) {
  if (znaniPasovi.has(pas)) return true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: pas });
  } catch {
    return false;
  }
  znaniPasovi.add(pas);
  return true;
}

/** Ustavi vsak zapis, ki krši pravila podatkovnega modela. Kliče se pred shranjevanjem in ob uvozu. */
export function preveri(prisotnosti) {
  const zahtevaj = (pogoj, razlog) => { if (!pogoj) throw new Napaka('NEVELJAVNO', { razlog }); };
  const jeMinuta = (x) => Number.isInteger(x) && x > NAJMANJSA_MINUTA && x < NAJVECJA_MINUTA;
  const idji = new Set();
  const preveriId = (id) => {
    zahtevaj(Number.isInteger(id) && id > 0, 'id ni pozitivno celo število');
    zahtevaj(!idji.has(id), `id ${id} se ponovi`);
    idji.add(id);
  };

  zahtevaj(Array.isArray(prisotnosti), 'prisotnosti niso seznam');
  prisotnosti.forEach((p, i) => {
    preveriId(p.id);
    zahtevaj(typeof p.pas === 'string' && jePas(p.pas), 'neznan časovni pas');
    zahtevaj(jeMinuta(p.potrjeno), 'čas zadnjega dotika ni minuta');
    zahtevaj(p.konec === null || jeMinuta(p.konec), 'odhod ni minuta');
    zahtevaj(Array.isArray(p.odseki) && p.odseki.length > 0, 'prisotnost brez zapisov');

    p.odseki.forEach((o, j) => {
      preveriId(o.id);
      zahtevaj(jeMinuta(o.zacetek), 'začetek ni minuta');
      zahtevaj(aliNeskoncno(konecOdseka(p, j)) > o.zacetek, 'zapis se ne konča po svojem začetku');
      zahtevaj(['delo', 'odmor', 'prazno'].includes(o.vrsta), 'neznana vrsta zapisa');
      zahtevaj(typeof o.izredno === 'boolean' && typeof o.predam === 'boolean' && typeof o.opomba === 'string', 'oznake ali opomba napačne vrste');
      zahtevaj(o.nepotrjeno === undefined || (o.nepotrjeno === true && konecOdseka(p, j) !== null), 'nepotrjen je lahko samo končan zapis');
      if (o.vrsta === 'delo') {
        zahtevaj(typeof o.dejavnost === 'string' && o.dejavnost !== '', 'delo brez dejavnosti');
        zahtevaj(o.predmet === null || Number.isInteger(o.predmet), 'projekt ali stroj napačne vrste');
      } else {
        zahtevaj(o.dejavnost === null && !o.izredno && !o.predam && o.predmet === null, 'odmor ali prazen odsek z lastnostmi dela');
      }
      if (o.vrsta === 'prazno') {
        zahtevaj(o.opomba === '' && !o.nepotrjeno, 'prazen odsek z lastnostmi zapisa');
        zahtevaj(konecOdseka(p, j) !== null, 'tekoč prazen odsek');
        zahtevaj(j === 0 || p.odseki[j - 1].vrsta !== 'prazno', 'dva zaporedna prazna odseka');
      }
    });

    const naslednja = prisotnosti[i + 1];
    if (naslednja) {
      zahtevaj(p.konec !== null, 'odprta prisotnost ni zadnja');
      zahtevaj(naslednja.odseki?.[0]?.zacetek >= p.konec, 'prisotnosti se prekrivata');
    }
  });
}
