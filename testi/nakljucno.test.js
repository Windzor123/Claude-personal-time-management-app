// Naključni primerjalni test za js/prisotnost.js in js/povzetek.js.
//
// Vsaka operacija se izvede dvakrat: v kodi in v namenoma preprostem modelu v tej datoteki. Potem se stanji
// primerjata minuto za minuto. V modelu je prisotnost trak minut; vsaka minuta je odsotna, nezabeležena ali
// pripada enemu zapisu. Pravila iz razdelka 4 v docs/zasnova.md zato pomenijo samo »pobarvaj te minute«.
//
// Zaporedja so psevdonaključna z zapisanim semenom, zato je vsak zagon enak. Ob neskladju test izpiše seme,
// vse operacije do napake in klic, s katerim jo je mogoče ponoviti brez zaporedja.
//
// Kjer pogodba ni natančna:
//   – če operacija krši več pravil hkrati, je dobra koda katerekoli od teh kršitev;
//   – kjer ima model več dopustnih vrednosti, je dobra vsaka od njih, naprej pa velja izbrana;
//   – operacije nad nezabeleženim časom, za katere pogodba ne pove nič, se ne preizkušajo;
//   – drugod model uporablja dobesedno branje pogodbe.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as koda from '../js/prisotnost.js';
import { povzetekDneva } from '../js/povzetek.js';

const SEME = 20260329;
const ZAPOREDIJ_NA_OBDOBJE = 50;

// ───────────────────────────────────────────── Čas ─────────────────────────────────────────────

const m = (cas) => Math.floor(Date.parse(cas) / 60000);

const PAS = 'Europe/Ljubljana';

// Leta 2026 velja v Ljubljani poletni čas (+2 h) od 29. marca ob 1.00 UTC do 25. oktobra ob 1.00 UTC, sicer +1 h.
// Pravilo je za vse minute spodnjih obdobij preverjeno s Pythonovim zoneinfo.
const POLETNI_CAS_OD = m('2026-03-29T01:00Z');
const POLETNI_CAS_DO = m('2026-10-25T01:00Z');

/** Krajevni čas, npr. '2026-10-25 02:30+01:00'. */
function krajevno(minuta) {
  const ur = minuta >= POLETNI_CAS_OD && minuta < POLETNI_CAS_DO ? 2 : 1;
  const besedilo = new Date((minuta + ur * 60) * 60000).toISOString();
  return `${besedilo.slice(0, 10)} ${besedilo.slice(11, 16)}+0${ur}:00`;
}

const krajevniDan = (minuta) => krajevno(minuta).slice(0, 10);

// Trak obdobja sega od `od` do `do`; prvi dotik zaporedja je nekje med minutama v `prviDotik`.
const OBDOBJA = [
  {
    ime: 'prehod na poletni čas 28./29. marca 2026',
    od: m('2026-03-26T00:00+01:00'),
    prviDotik: [m('2026-03-27T12:00+01:00'), m('2026-03-28T22:00+01:00')],
    do: m('2026-04-04T00:00+02:00'),
  },
  {
    ime: 'prehod na zimski čas 24./25. oktobra 2026',
    od: m('2026-10-22T00:00+02:00'),
    prviDotik: [m('2026-10-23T12:00+02:00'), m('2026-10-24T22:00+02:00')],
    do: m('2026-10-31T00:00+01:00'),
  },
  {
    ime: 'običajen teden od 15. junija 2026',
    od: m('2026-06-14T00:00+02:00'),
    prviDotik: [m('2026-06-15T12:00+02:00'), m('2026-06-16T22:00+02:00')],
    do: m('2026-06-23T00:00+02:00'),
  },
];

// ─────────────────────────────────────────── Naključje ───────────────────────────────────────────

/** Psevdonaključna števila mulberry32: isto seme vedno da isto zaporedje. */
function nakljucje(seme) {
  let stanje = seme;
  const delez = () => {
    stanje = (stanje + 0x6d2b79f5) | 0;
    let x = Math.imul(stanje ^ (stanje >>> 15), stanje | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const celo = (od, do_) => od + Math.floor(delez() * (do_ - od + 1)); // obe meji sta vključeni
  const izmed = (seznam) => seznam[celo(0, seznam.length - 1)];
  const moznost = (verjetnost) => delez() < verjetnost;
  /** Iz parov [utež, vrednost] izbere vrednost z verjetnostjo, sorazmerno uteži. */
  const utezeno = (pari) => {
    let preostane = delez() * pari.reduce((vsota, [utez]) => vsota + utez, 0);
    return pari.find(([utez]) => (preostane -= utez) < 0)[1];
  };
  return { celo, izmed, moznost, utezeno };
}

// ───────────────────────────────────────────── Model ─────────────────────────────────────────────

const ODSOTEN = null; // v tej minuti ni nobene prisotnosti
// Prisotnost brez zapisa, »nezabeleženo«.
const PRAZNO = Object.freeze({
  kljuc: 0,
  vrsta: 'prazno',
  dejavnost: null,
  izredno: false,
  predam: false,
  predmet: null,
  opomba: '',
  nepotrjeno: false,
});

/** Trak minut: za vsako minuto obdobja ena celica z vsebino ODSOTEN, PRAZNO ali zapis. */
class Trak {
  constructor(od, do_, celice = new Array(do_ - od).fill(ODSOTEN)) {
    this.od = od;
    this.do = do_;
    this.celice = celice;
  }

  kopija() {
    return new Trak(this.od, this.do, this.celice.slice());
  }

  beri(minuta) {
    return this.celice[minuta - this.od] ?? ODSOTEN;
  }

  /** Minute [od, do_) dobijo novo vsebino. Če do_ ni za od, se ne zgodi nič. */
  pobarvaj(od, do_, vsebina) {
    for (let minuta = od; minuta < do_; minuta += 1) this.celice[minuta - this.od] = vsebina;
  }

  /** Isti zapis (isti ključ) z drugačnimi lastnostmi, v vseh njegovih minutah. */
  spremeni(zapis, lastnosti) {
    const spremenjen = { ...zapis, ...lastnosti };
    for (let minuta = this.od; minuta < this.do; minuta += 1) {
      if (this.beri(minuta) === zapis) this.pobarvaj(minuta, minuta + 1, spremenjen);
    }
    return spremenjen;
  }

  /** Ali je zasedena vsaj ena minuta v [od, do_)? */
  zasedenKje(od, do_) {
    for (let minuta = od; minuta < do_; minuta += 1) if (this.beri(minuta) !== ODSOTEN) return true;
    return false;
  }
}

/** Odsek na traku prisotnosti: od dane minute levo in desno, dokler je vsebina ista. */
function odsekOb(p, minuta) {
  const zapis = p.trak.beri(minuta);
  let od = minuta;
  let do_ = minuta + 1;
  while (p.trak.beri(od - 1) === zapis) od -= 1;
  while (p.trak.beri(do_) === zapis) do_ += 1;
  return { p, zapis, od, do: do_, tece: do_ === p.trak.do };
}

/** Vsi odseki prisotnosti po vrsti. */
function odsekiOd(p) {
  const odseki = [];
  const konec = p.odhod ?? p.trak.do;
  for (let minuta = p.prihod; minuta < konec; minuta = odseki.at(-1).do) odseki.push(odsekOb(p, minuta));
  return odseki;
}

/** Ali je dotik `novo` isto opravilo kot zapis? Lastnosti štejejo samo, kadar so v `novo` podane. */
function istoOpravilo(zapis, novo) {
  if (zapis === ODSOTEN || zapis.vrsta !== novo.vrsta || zapis.dejavnost !== (novo.dejavnost ?? null)) return false;
  return ['izredno', 'predam', 'predmet'].every((ime) => novo[ime] === undefined || novo[ime] === zapis[ime]);
}

/** Model zavrne operacijo; `kode` so kode vseh pravil, ki jih operacija krši. */
class Zavrnjeno extends Error {
  constructor(kode) {
    super(`Model zavrne: ${kode.join(', ')}`);
    this.kode = kode;
  }
}

function zavrniCe(krsitve) {
  const kode = Object.keys(krsitve).filter((ime) => krsitve[ime]);
  if (kode.length > 0) throw new Zavrnjeno(kode);
}

/**
 * Model ima iste operacije kot js/prisotnost.js, le da namesto id-ja dobi `cilj`, to je odsek na traku (gl. odsekOb),
 * ali prisotnost `p`; null pomeni, da takega id-ja ni.
 *
 * Zapis, ki teče, je pobarvan do konca traku, zato zanj skoraj ni treba posebnih pravil. Prisotnost, ki je operacija
 * ne spremeni, ostane isti objekt.
 */
class Model {
  constructor(od, do_) {
    this.od = od;
    this.do = do_;
    this.prisotnosti = []; // { trak, prihod, odhod, potrjeno }; potrjeno je množica dopustnih vrednosti
    this.zadnjiKljuc = 0;
  }

  novKljuc() {
    this.zadnjiKljuc += 1;
    return this.zadnjiKljuc;
  }

  novZapis({ vrsta, dejavnost = null, izredno = false, predam = false, predmet = null, opomba = '' }) {
    return { kljuc: this.novKljuc(), vrsta, dejavnost, izredno, predam, predmet, opomba, nepotrjeno: false };
  }

  /** Stare prisotnosti zamenja s tistimi, ki jih kažejo novi trakovi. Trak brez zasedene minute ni prisotnost. */
  zamenjaj(stare, ...noviTrakovi) {
    const nove = [];
    for (const { trak, potrjeno } of noviTrakovi) {
      let prihod = this.od;
      while (prihod < this.do && trak.beri(prihod) === ODSOTEN) prihod += 1;
      let odhod = prihod;
      while (odhod < this.do && trak.beri(odhod) !== ODSOTEN) odhod += 1;
      assert.ok(!trak.zasedenKje(odhod, this.do), 'Napaka v modelu: trak prisotnosti ima luknjo.');
      if (odhod === prihod) continue;
      nove.push({ trak, prihod, odhod: odhod === this.do ? null : odhod, potrjeno: new Set(potrjeno) });
    }
    const ostale = this.prisotnosti.filter((p) => !stare.includes(p));
    this.prisotnosti = [...ostale, ...nove].sort((a, b) => a.prihod - b.prihod);
  }

  /** Zapis, ki teče, ali null. */
  tekoci() {
    const zadnja = this.prisotnosti.at(-1);
    return zadnja?.odhod === null ? odsekOb(zadnja, this.do - 1) : null;
  }

  /** Začetek tekočega zapisa ali zadnji odhod. */
  zadnjiShranjeniCas() {
    return this.tekoci()?.od ?? this.prisotnosti.at(-1)?.odhod ?? -Infinity;
  }

  /** Zakaj bi aplikacija ob `zdaj` vprašala za tekoči zapis; prazen seznam pomeni, da vprašanja ni. */
  razlogiZaVprasanje(zdaj) {
    const tekoci = this.tekoci();
    if (tekoci === null) return [];
    const [zadnjiDotik] = tekoci.p.potrjeno;
    const dvanajstUr = tekoci.p.prihod + 720;
    const razlogi = [];
    if (zdaj - Math.max(zadnjiDotik, tekoci.od) >= 240) razlogi.push('dotik');
    if (zdaj >= dvanajstUr && zadnjiDotik < dvanajstUr) razlogi.push('prihod');
    return razlogi;
  }

  /** Zapis se na dani minuti razdeli: prvi del ostane isti zapis, drugi je nov z enakimi lastnostmi. */
  razpolovi(trak, minuta) {
    const prvi = trak.beri(minuta);
    const drugi = { ...prvi, kljuc: this.novKljuc() };
    for (let i = minuta; trak.beri(i) === prvi; i += 1) trak.pobarvaj(i, i + 1, drugi);
  }

  /** Popravek bo tekočemu zapisu določil konec. Če zanj že čaka vprašanje, ga zapis obdrži. */
  prenesiVprasanje(trak, cilj, zdaj) {
    if (cilj?.tece && this.razlogiZaVprasanje(zdaj).length > 0) trak.spremeni(cilj.zapis, { nepotrjeno: true });
  }

  /**
   * Nov konec je odgovor na vprašanje o zapisu v dani minuti, če ta zdaj traja manj kot `najvec` minut. Del, ki teče
   * naprej, oznake nima nikoli.
   */
  odgovori(trak, minuta, najvec) {
    const zapis = trak.beri(minuta);
    const tece = zapis === trak.beri(this.do - 1);
    if (zapis?.nepotrjeno && (tece || trak.celice.filter((celica) => celica === zapis).length < najvec)) {
      trak.spremeni(zapis, { nepotrjeno: false });
    }
  }

  /** Ob poznejšem prihodu vprašanje ostane samo pri zapisih, ki trajajo vsaj 4 ure ali se končajo vsaj 12 ur po njem. */
  pozabiPrejsnjiPrihod(trak) {
    const prihod = trak.celice.findIndex((celica) => celica !== ODSOTEN);
    for (const zapis of new Set(trak.celice)) {
      const minut = trak.celice.filter((celica) => celica === zapis).length;
      const poPrihodu = trak.celice.lastIndexOf(zapis) + 1 - prihod;
      if (zapis?.nepotrjeno && minut < 240 && poPrihodu < 720) trak.spremeni(zapis, { nepotrjeno: false });
    }
  }

  preklopi(novo, zdaj) {
    const zadnja = this.prisotnosti.at(-1);
    const tekoci = this.tekoci();
    const shranjeno = this.zadnjiShranjeniCas();
    const istaMinuta = shranjeno - 2 <= zdaj && zdaj <= shranjeno; // ura telefona sme zaostati do 2 minuti
    zavrniCe({
      URA_NAZAJ: zdaj < shranjeno - 2,
      NI_PRISOTNOSTI: novo.vrsta === 'odmor' && tekoci === null && !istaMinuta,
    });

    if (tekoci === null && !istaMinuta) {
      // Nov prihod.
      const trak = new Trak(this.od, this.do);
      trak.pobarvaj(zdaj, this.do, this.novZapis(novo));
      this.zamenjaj([], { trak, potrjeno: [zdaj] });
      return;
    }

    // Dotik velja od te minute naprej. Zapis, ki je trajal 0 minut, ali odhod v isti minuti s tem izgine sam.
    const cas = istaMinuta ? shranjeno : zdaj;
    const trak = zadnja.trak.kopija();
    const prejsnji = trak.beri(cas - 1);
    if (istaMinuta && istoOpravilo(prejsnji, novo) && !prejsnji.nepotrjeno) {
      // Vrnitev v isti minuti: prejšnji zapis teče naprej, kot da vmesnega dotika ni bilo.
      // Po razdelku 2 velja to za vsak vmesni dotik, torej tudi za »Konec dela«, ne pa za zapis, ki čaka na odgovor.
      trak.pobarvaj(cas, this.do, prejsnji);
    } else {
      trak.pobarvaj(cas, this.do, this.novZapis(novo));
      if (!istaMinuta && this.razlogiZaVprasanje(zdaj).length > 0) trak.spremeni(prejsnji, { nepotrjeno: true });
    }
    // Pogodba ne pove, ali je ob uri, ki gre nazaj, zadnji dotik ob `zdaj` ali ob shranjenem času.
    this.zamenjaj([zadnja], { trak, potrjeno: [zdaj, cas] });
  }

  konecDela(zdaj) {
    const tekoci = this.tekoci();
    const shranjeno = this.zadnjiShranjeniCas();
    zavrniCe({ NI_PRISOTNOSTI: tekoci === null, URA_NAZAJ: zdaj < shranjeno - 2 });
    const trak = tekoci.p.trak.kopija();
    if (this.razlogiZaVprasanje(zdaj).length > 0) trak.spremeni(tekoci.zapis, { nepotrjeno: true });
    // Če je tekoči zapis dolg 0 minut, s tem izgine; če je bil edini, izgine cela prisotnost.
    trak.pobarvaj(Math.max(zdaj, shranjeno), this.do, ODSOTEN);
    this.zamenjaj([tekoci.p], { trak, potrjeno: [] });
  }

  uredi(cilj, { od, do: do_, lastnosti }, zdaj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    const { p, zapis, tece } = cilj;
    const novOd = od ?? cilj.od;
    const novDo = do_ ?? cilj.do;
    const edini = cilj.od === p.prihod && cilj.do === (p.odhod ?? this.do);
    // Ali imata stari in novi čas kako skupno minuto? Zapisu, ki teče, pripada tudi minuta `zdaj`.
    let prekrivaStarega = false;
    for (let minuta = novOd; minuta < novDo && minuta <= zdaj; minuta += 1) {
      if (cilj.od <= minuta && minuta < cilj.do) prekrivaStarega = true;
    }
    zavrniCe({
      PRAZNO: zapis === PRAZNO,
      TEKOCI: tece && do_ !== undefined,
      PRIHODNOST: od > zdaj || do_ > zdaj,
      VRSTNI_RED: novDo <= novOd,
      PREMIK: !edini && !prekrivaStarega,
      // Velja tudi, kadar konec ni po začetku ali je podan tekočemu zapisu, ki sicer sega do konca traku.
      PREKRIVANJE: this.prisotnosti.some((druga) => druga !== p
        && druga.trak.zasedenKje(Math.min(novOd, novDo), tece ? this.do : Math.max(novOd + 1, novDo))),
    });
    // Na vprašanje odgovori samo nov konec, in še ta le, če zapis potem traja manj kot 12 ur.
    const nepotrjeno = zapis.nepotrjeno && (novDo === cilj.do || novDo - novOd >= 720);
    const popravljen = { ...zapis, ...lastnosti, nepotrjeno };
    if (popravljen.vrsta === 'odmor') {
      Object.assign(popravljen, { dejavnost: null, izredno: false, predam: false, predmet: null });
    }
    const trak = p.trak.kopija();
    // Minute, ki jih zapis zapusti, dobi sosed na tisti strani; če jih je več kot 60, ostanejo nezabeležene.
    // Če soseda ni, se premakne prihod oziroma odhod.
    const zaSoseda = (sosed, minut) => (sosed !== ODSOTEN && minut > 60 ? PRAZNO : sosed);
    trak.pobarvaj(cilj.od, Math.min(novOd, cilj.do), zaSoseda(p.trak.beri(cilj.od - 1), novOd - cilj.od));
    trak.pobarvaj(Math.max(novDo, cilj.od), cilj.do, zaSoseda(p.trak.beri(cilj.do), cilj.do - novDo));
    // Minute novega časa dobi zapis. Odsek, ki mu tako ne ostane nobena minuta, izgine.
    trak.pobarvaj(novOd, novDo, popravljen);
    // Premaknjen začetek odgovori tudi za zapis pred njim, če ta ni več sumljiv.
    if (novOd !== cilj.od && cilj.od < p.prihod + 720) this.odgovori(trak, novOd - 1, 240);
    if (cilj.od === p.prihod && novOd > cilj.od) this.pozabiPrejsnjiPrihod(trak);
    // Sprememba tekočega zapisa je dotik, dokler zanj ne čaka vprašanje.
    const jeDotik = tece && this.razlogiZaVprasanje(zdaj).length === 0;
    this.zamenjaj([p], { trak, potrjeno: jeDotik ? [zdaj] : p.potrjeno });
  }

  premakniOdhod(p, minuta, zdaj) {
    zavrniCe({ NI_PRISOTNOSTI: p === null });
    zavrniCe({
      TEKOCI: p.odhod === null,
      VRSTNI_RED: minuta <= p.prihod,
      PRIHODNOST: minuta > zdaj,
      PREKRIVANJE: this.prisotnosti.some((druga) => druga !== p && druga.trak.zasedenKje(p.prihod, minuta)),
    });
    const trak = p.trak.kopija();
    trak.pobarvaj(p.odhod, minuta, p.trak.beri(p.odhod - 1)); // kasnejši odhod podaljša zadnji odsek
    trak.pobarvaj(minuta, p.odhod, ODSOTEN); // zgodnejši odhod odreže, kar je za njim
    this.odgovori(trak, minuta - 1, 720);
    this.zamenjaj([p], { trak, potrjeno: [] });
  }

  razdeli(cilj, minuta, zdaj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    zavrniCe({ VRSTNI_RED: !this.jeZnotraj(cilj, minuta, zdaj), PRIHODNOST: minuta > zdaj });
    const trak = cilj.p.trak.kopija();
    this.prenesiVprasanje(trak, cilj, zdaj);
    this.razpolovi(trak, minuta);
    this.odgovori(trak, minuta - 1, 720);
    this.odgovori(trak, minuta, 720);
    this.zamenjaj([cilj.p], { trak, potrjeno: cilj.p.potrjeno });
  }

  /** Strogo znotraj zapisa; pri tekočem je dovoljen tudi `zdaj`. */
  jeZnotraj(cilj, minuta, zdaj) {
    return cilj.od < minuta && (cilj.tece ? minuta <= zdaj : minuta < cilj.do);
  }

  dodaj(novo, od, do_, zdaj) {
    zavrniCe({ VRSTNI_RED: do_ <= od, PRIHODNOST: od > zdaj || do_ > zdaj });
    // Prekrivanje ali stik: zasedena je vsaj ena minuta od zadnje pred začetkom do prve po koncu novega zapisa.
    const zadete = this.prisotnosti.filter((p) => p.trak.zasedenKje(od - 1, do_ + 1));
    const trak = new Trak(this.od, this.do);
    for (const p of zadete) {
      for (const odsek of odsekiOd(p)) trak.pobarvaj(odsek.od, odsek.do, odsek.zapis);
    }
    if (this.tekoci()?.od < do_) this.prenesiVprasanje(trak, this.tekoci(), zdaj);
    const skrajsaSpredaj = trak.beri(od - 1) === trak.beri(od);
    const skrajsaZadaj = trak.beri(do_) === trak.beri(do_ - 1);
    // Kadar je isti zapis na obeh straneh novega, razpade na dva.
    const okoli = trak.beri(do_);
    if (okoli !== ODSOTEN && okoli !== PRAZNO && okoli === trak.beri(od - 1)) this.razpolovi(trak, do_);
    trak.pobarvaj(od, do_, this.novZapis(novo));
    if (skrajsaSpredaj) this.odgovori(trak, od - 1, 720);
    if (skrajsaZadaj) this.odgovori(trak, do_, 720);
    this.zamenjaj(zadete, { trak, potrjeno: zadete.find((p) => p.odhod === null)?.potrjeno ?? [] });
  }

  izbrisi(cilj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    zavrniCe({ TEKOCI: cilj.tece, PRAZNO: cilj.zapis === PRAZNO });
    const trak = cilj.p.trak.kopija();
    trak.pobarvaj(cilj.od, cilj.do, PRAZNO);
    this.zamenjaj([cilj.p], { trak, potrjeno: cilj.p.potrjeno });
  }

  izbrisiPrisotnost(p) {
    zavrniCe({ NI_PRISOTNOSTI: p === null });
    this.zamenjaj([p]);
  }

  izvzemi(cilj) {
    zavrniCe({ NI_ODSEKA: cilj?.zapis !== PRAZNO });
    const prvi = cilj.p.trak.kopija();
    prvi.pobarvaj(cilj.od, this.do, ODSOTEN);
    const drugi = cilj.p.trak.kopija();
    drugi.pobarvaj(this.od, cilj.do, ODSOTEN);
    this.pozabiPrejsnjiPrihod(drugi);
    this.zamenjaj([cilj.p], { trak: prvi, potrjeno: [] }, { trak: drugi, potrjeno: cilj.p.potrjeno });
  }

  potrdi(cilj, zdaj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    const trak = cilj.p.trak.kopija();
    trak.spremeni(cilj.zapis, { nepotrjeno: false });
    this.zamenjaj([cilj.p], { trak, potrjeno: cilj.tece ? [zdaj] : cilj.p.potrjeno });
  }

  odselOb(cilj, minuta, zdaj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    zavrniCe({ VRSTNI_RED: minuta <= cilj.od || minuta > (cilj.tece ? zdaj : cilj.do), PRIHODNOST: minuta > zdaj });
    // Prva prisotnost: vse do odhoda.
    const prvi = cilj.p.trak.kopija();
    this.prenesiVprasanje(prvi, cilj, zdaj);
    prvi.pobarvaj(minuta, this.do, ODSOTEN);
    this.odgovori(prvi, minuta - 1, 720);
    // Druga prisotnost: kar zapisu sledi, brez nezabeleženega časa na začetku. Za tekočim zapisom ni ničesar.
    const drugi = cilj.p.trak.kopija();
    drugi.pobarvaj(this.od, cilj.do, ODSOTEN);
    for (let i = cilj.do; drugi.beri(i) === PRAZNO; i += 1) drugi.pobarvaj(i, i + 1, ODSOTEN);
    this.pozabiPrejsnjiPrihod(drugi);
    this.zamenjaj([cilj.p], { trak: prvi, potrjeno: [] }, { trak: drugi, potrjeno: cilj.p.potrjeno });
  }

  vmesOb(cilj, minuta, novo, zdaj) {
    zavrniCe({ NI_ODSEKA: cilj === null });
    zavrniCe({
      VRSTNI_RED: !this.jeZnotraj(cilj, minuta, zdaj),
      PRIHODNOST: minuta > zdaj,
      TEKOCI: cilj.tece && novo === null,
    });
    // Če bi tudi novo delo trajalo 12 ur ali več, čaka na odgovor še to.
    const predolgo = (cilj.tece ? zdaj : cilj.do) - minuta >= 720;
    const trak = cilj.p.trak.kopija();
    const vmes = novo === null ? PRAZNO : { ...this.novZapis(novo), nepotrjeno: predolgo && !cilj.tece };
    this.prenesiVprasanje(trak, cilj, zdaj);
    trak.pobarvaj(minuta, cilj.do, vmes);
    this.odgovori(trak, minuta - 1, 720);
    this.zamenjaj([cilj.p], { trak, potrjeno: cilj.tece && !predolgo ? [zdaj] : cilj.p.potrjeno });
  }
}

// ─────────────────────────────────────────── Primerjava ───────────────────────────────────────────

/** Vrednost za izpis; vsaki minuti doda krajevni čas. */
function opis(vrednost) {
  const besedilo = JSON.stringify(vrednost) ?? String(vrednost);
  return besedilo.replace(/\b\d{8}\b/g, (minuta) => `${minuta} «${krajevno(Number(minuta))}»`);
}

function enako(dobljeno, pricakovano, kaj) {
  if (Object.is(dobljeno, pricakovano)) return;
  try {
    assert.deepEqual(dobljeno, pricakovano);
  } catch {
    assert.fail(`${kaj}: je ${opis(dobljeno)}, mora pa biti ${opis(pricakovano)}`);
  }
}

const sestej = (stevila) => stevila.reduce((vsota, stevilo) => vsota + stevilo, 0);

/** Seznam prisotnosti iz kode primerja z modelom v vsaki minuti. Vrne povezavo: ključ zapisa v modelu → id v kodi. */
function primerjajStanje(model, prisotnosti, ura, prejsnjiIdi) {
  const idi = new Map();
  const vsiIdi = [];
  enako(prisotnosti.length, model.prisotnosti.length, 'Število prisotnosti');
  prisotnosti.forEach((p, i) => {
    const vModelu = model.prisotnosti[i];
    const katera = `${i + 1}. prisotnost`;
    vsiIdi.push(p.id);
    enako(p.pas, PAS, `${katera}, pas`);
    enako(p.odseki[0].zacetek, vModelu.prihod, `${katera}, prihod`);
    enako(p.konec, vModelu.odhod, `${katera}, odhod`);

    p.odseki.forEach((odsek, j) => {
      const { id, zacetek } = odsek;
      const zapis = vModelu.trak.beri(zacetek);
      if (zapis === ODSOTEN) assert.fail(`${katera}, odsek ${id}: v modelu ob ${opis(zacetek)} ni prisotnosti`);
      // Vsaka minuta odseka pripada v modelu istemu zapisu, minuta pred začetkom pa ne.
      if (vModelu.trak.beri(zacetek - 1) === zapis) {
        assert.fail(`${katera}, odsek ${id}: v modelu se začne že pred ${opis(zacetek)}`);
      }
      for (let minuta = zacetek; minuta < (p.odseki[j + 1]?.zacetek ?? p.konec ?? ura); minuta += 1) {
        const drug = vModelu.trak.beri(minuta);
        if (drug !== zapis) enako(odsek, drug, `${katera}, vsebina minute ${opis(minuta)}`);
      }

      vsiIdi.push(id);
      if (zapis !== PRAZNO) {
        idi.set(zapis.kljuc, id);
        enako(id, prejsnjiIdi.get(zapis.kljuc) ?? id, `${katera}, id zapisa, ki je ostal`);
      }
      const { kljuc, nepotrjeno, ...lastnosti } = zapis;
      enako(odsek, { id, zacetek, ...lastnosti, ...(nepotrjeno ? { nepotrjeno } : {}) }, `${katera}, odsek ${id}`);
    });
    // Tekoči zapis, ki se je začel šele to minuto, še nima nobene minute; zato se primerja tudi število odsekov.
    enako(p.odseki.length, odsekiOd(vModelu).length, `${katera}, število odsekov`);

    if (p.konec === null) {
      const dopustno = [...vModelu.potrjeno];
      enako(p.potrjeno, dopustno.find((minuta) => minuta === p.potrjeno) ?? dopustno, `${katera}, potrjeno`);
      vModelu.potrjeno = new Set([p.potrjeno]);
    }
  });
  const napacniIdi = vsiIdi.filter((id, i) => !Number.isInteger(id) || id <= 0 || vsiIdi.indexOf(id) !== i);
  enako(napacniIdi, [], 'Neveljavni ali ponovljeni id-ji');
  return idi;
}

/** Prisotnost, ki je v modelu ostala isti objekt, mora tudi v kodi ostati isti objekt. */
function primerjajNespremenjene(prejModel, prej, potemModel, potem) {
  potemModel.forEach((p, i) => {
    const mesto = prejModel.indexOf(p);
    if (mesto < 0) return;
    assert.ok(potem[i] === prej[mesto], 'Prisotnost, ki je operacija ne spremeni, mora ostati isti objekt.');
  });
}

/** primerjaj().izbrisani so natanko zapisi, ki so trajali vsaj minuto in jih v modelu ni več. */
function primerjajIzbrisane(prejModel, prej, prejsnjiIdi, potemModel, potem, zdaj) {
  const ostali = new Set(potemModel.flatMap(odsekiOd).map(({ zapis }) => zapis.kljuc));
  const pricakovani = prejModel.flatMap(odsekiOd)
    .map((odsek) => (odsek.tece ? { ...odsek, do: zdaj } : odsek))
    .filter(({ zapis, od, do: do_ }) => zapis !== PRAZNO && do_ - od >= 1 && !ostali.has(zapis.kljuc))
    .map(({ zapis, od, do: do_ }) => ({ id: prejsnjiIdi.get(zapis.kljuc), od, do: do_ }));
  const dobljeni = koda.primerjaj(prej, potem, zdaj).izbrisani
    .map(({ odsek, od, do: do_ }) => ({ id: odsek.id, od, do: do_ }))
    .sort((a, b) => a.od - b.od);
  enako(dobljeni, pricakovani, 'primerjaj().izbrisani');
}

/** Vsako minuto prisotnosti pripiše dnevu prihoda. Vrne: dan → vsote minut. */
function prestejDneve(model, ura) {
  const dnevi = new Map();
  for (const p of model.prisotnosti) {
    const dan = krajevniDan(p.prihod);
    if (!dnevi.has(dan)) {
      const nic = { prisotnost: 0, delo: 0, odmor: 0, prazno: 0, izredno: 0, predam: 0 };
      dnevi.set(dan, { ...nic, dejavnosti: {}, prisotnosti: [] });
    }
    const vsote = dnevi.get(dan);
    for (let minuta = p.prihod; minuta < (p.odhod ?? ura); minuta += 1) {
      const zapis = p.trak.beri(minuta);
      vsote.prisotnost += 1;
      vsote[zapis.vrsta] += 1; // delo, odmor ali prazno
      if (zapis.vrsta !== 'delo') continue;
      const dejavnost = vsote.dejavnosti[zapis.dejavnost] ??= { minut: 0, izredno: 0, predam: 0 };
      dejavnost.minut += 1;
      if (zapis.izredno) {
        vsote.izredno += 1;
        dejavnost.izredno += 1;
      }
      if (zapis.predam) {
        vsote.predam += 1;
        dejavnost.predam += 1;
      }
    }
    const minut = (p.odhod ?? ura) - p.prihod;
    vsote.prisotnosti.push({ prihod: p.prihod, odhod: p.odhod, tece: p.odhod === null, minut, minutVOdsekih: minut });
  }
  return dnevi;
}

/** Povzetki vseh dni obdobja: vsote se ujemajo med seboj, z modelom in s časom od prihodov do odhodov. */
function primerjajPovzetke(model, prisotnosti, ura, dnevi) {
  const vModelu = prestejDneve(model, ura);
  // Od dneva pred prvim prihodom do dneva zadnjega odhoda. Če bi koda kaj pripisala drugam, se vsota ne bi izšla.
  const prvi = dnevi.indexOf(krajevniDan(model.prisotnosti[0]?.prihod ?? ura));
  const zadnji = dnevi.indexOf(krajevniDan(model.prisotnosti.at(-1)?.odhod ?? ura));
  let vsiDnevi = 0;
  for (const dan of dnevi.slice(Math.max(0, prvi - 1), zadnji + 1)) {
    const povzetek = povzetekDneva(prisotnosti, dan, ura);
    const { delo, odmor, prazno, prisotnost, poDejavnosti } = povzetek;
    enako(povzetek.dan, dan, 'Dan povzetka');
    enako(delo + odmor + prazno, prisotnost, `${dan}, delo + odmor + nezabeleženo glede na prisotnost`);
    enako(sestej(poDejavnosti.map(({ minut }) => minut)), delo, `${dan}, vsota po dejavnostih glede na delo`);
    vsiDnevi += prisotnost;

    const { dejavnosti = {}, prisotnosti: pricakovane = [], ...vsote } = vModelu.get(dan) ?? {};
    for (const ime of ['prisotnost', 'delo', 'odmor', 'prazno', 'izredno', 'predam']) {
      enako(povzetek[ime], vsote[ime] ?? 0, `${dan}, ${ime}`);
    }
    // Pogodba ne pove, ali je dejavnost, ki se je začela šele to minuto, že na seznamu; zato brez ničelnih.
    const dobljene = poDejavnosti.filter(({ minut }) => minut > 0)
      .map(({ dejavnost, minut, izredno, predam }) => [dejavnost, { minut, izredno, predam }]);
    enako(Object.fromEntries(dobljene), dejavnosti, `${dan}, po dejavnostih`);
    const minute = poDejavnosti.map(({ minut }) => minut);
    enako(minute, [...minute].sort((a, b) => b - a), `${dan}, padajoč vrstni red dejavnosti`);

    const dobljenePrisotnosti = povzetek.prisotnosti.map(({ prihod, odhod, tece, minut, odseki }) => (
      { prihod, odhod, tece, minut, minutVOdsekih: sestej(odseki.map((odsek) => odsek.minut)) }));
    enako(dobljenePrisotnosti, pricakovane, `${dan}, prisotnosti`);
  }
  const odPrihodaDoOdhoda = sestej(prisotnosti.map((p) => (p.konec ?? ura) - p.odseki[0].zacetek));
  enako(vsiDnevi, odPrihodaDoOdhoda, 'Vsota vseh dni glede na čas od prihodov do odhodov');
}

/** Najprej vprašanje za tekoči zapis, če predolgo teče brez dotika, sicer za zadnjega, ki je ostal nepotrjen. */
function primerjajVprasanje(model, prisotnosti, ura, idi) {
  const razlogi = model.razlogiZaVprasanje(ura);
  const odseki = model.prisotnosti.flatMap(odsekiOd);
  for (const { zapis, tece } of odseki) {
    const id = idi.get(zapis.kljuc);
    if (id) enako(koda.caka(prisotnosti, id, ura), tece ? razlogi.length > 0 : zapis.nepotrjeno, `caka(${id})`);
  }
  const nepotrjeni = odseki.filter(({ zapis }) => zapis.nepotrjeno);
  const cilj = razlogi.length > 0 ? model.tekoci() : nepotrjeni.at(-1) ?? null;
  const dobljeno = koda.vprasanje(prisotnosti, ura);
  const pricakovano = cilj && {
    vrsta: cilj.tece ? 'tece' : 'koncan',
    // Kadar veljata oba razloga, je dober katerikoli.
    razlog: razlogi.includes(dobljeno?.razlog) ? dobljeno.razlog : razlogi[0] ?? null,
    prisotnostId: prisotnosti[model.prisotnosti.indexOf(cilj.p)].id,
    odsekId: idi.get(cilj.zapis.kljuc),
    od: cilj.od,
    do: cilj.tece ? null : cilj.do,
  };
  enako(dobljeno, pricakovano, 'vprasanje');
}

// ───────────────────────────────────────── Izbira operacij ─────────────────────────────────────────

const DEJAVNOSTI = ['planiranje', 'sestanek', 'vzdrzevanje'];
const STROJ_A = 901;
const PROJEKT_B = 902;
const NEOBSTOJEC_ID = 999999;

function novoOpravilo(n, smeImetiOpombo) {
  const novo = n.moznost(0.2) ? { vrsta: 'odmor' } : { vrsta: 'delo', dejavnost: n.izmed(DEJAVNOSTI) };
  if (novo.vrsta === 'delo' && n.moznost(0.4)) novo.izredno = n.moznost(0.7);
  if (novo.vrsta === 'delo' && n.moznost(0.4)) novo.predam = n.moznost(0.7);
  if (novo.vrsta === 'delo' && n.moznost(0.3)) novo.predmet = n.izmed([STROJ_A, PROJEKT_B, null]);
  if (smeImetiOpombo && n.moznost(0.3)) novo.opomba = 'Opomba A';
  return novo;
}

/** Dotik, ki ponovi eno zadnjih opravil: samo dejavnost, vse lastnosti (»Nadaljuj«) ali dejavnost z eno drugačno. */
function ponovljenoOpravilo(n, odseki) {
  const zadnji = [-1, -1, -2, -2, -3].map((mesto) => odseki.at(mesto))
    .filter((odsek) => odsek && odsek.vrsta !== 'prazno');
  if (zadnji.length === 0) return novoOpravilo(n, false);
  const { vrsta, dejavnost, izredno, predam, predmet } = n.izmed(zadnji);
  if (vrsta === 'odmor') return { vrsta };
  const drugPredmet = predmet === null ? STROJ_A : null;
  const drugacna = n.izmed([{ izredno: !izredno }, { predam: !predam }, { predmet: drugPredmet }]);
  return n.utezeno([
    [5, { vrsta, dejavnost }],
    [3, { vrsta, dejavnost, izredno, predam, predmet }],
    [2, { vrsta, dejavnost, ...drugacna }],
  ]);
}

/** Lastnosti za popravek zapisa; odmor dobi samo tiste, ki jih sme imeti. */
function noveLastnosti(n, odsek) {
  const moznosti = [
    { vrsta: 'odmor' },
    { vrsta: 'delo', dejavnost: n.izmed(DEJAVNOSTI), izredno: n.moznost(0.5) },
    { opomba: n.izmed(['', 'Opomba B']) },
  ];
  if (odsek.vrsta === 'delo') {
    moznosti.push({ dejavnost: n.izmed(DEJAVNOSTI) }, { izredno: !odsek.izredno }, { predam: !odsek.predam },
      { predmet: n.izmed([STROJ_A, PROJEKT_B, null]) });
  }
  return n.izmed(moznosti);
}

/** Koliko minut mine do naslednje operacije: včasih nič, včasih natanko do vprašanja, po odhodu pogosto čez noč. */
function premikUre(n, model, ura) {
  const tekoci = model.tekoci();
  if (tekoci === null) return n.utezeno([[15, 0], [15, n.celo(1, 3)], [40, n.celo(4, 180)], [30, n.celo(300, 900)]]);
  const doVprasanja = [Math.max(...tekoci.p.potrjeno, tekoci.od) + 240, tekoci.p.prihod + 720]
    .map((meja) => meja + n.izmed([-1, 0, 1]) - ura)
    .filter((minut) => minut > 0);
  return n.utezeno([
    [20, 0],
    [15, n.celo(1, 3)],
    [45, n.celo(4, 90)],
    [doVprasanja.length > 0 ? 14 : 0, n.izmed(doVprasanja)],
    [6, n.celo(240, 720)],
  ]);
}

/** Naslednja operacija. Argumenti izhajajo iz stanja: večinoma so veljavni, pogosto točno na meji, včasih napačni. */
function izberiOperacijo(n, prisotnosti, ura, zacetekTraku) {
  const odseki = prisotnosti.flatMap((p) => p.odseki.map((odsek, j) => ({
    ...odsek,
    od: odsek.zacetek,
    do: p.odseki[j + 1]?.zacetek ?? p.konec ?? ura,
    idPrisotnosti: p.id,
    edini: p.odseki.length === 1,
  })));
  const meje = [...odseki.map(({ od }) => od), ...prisotnosti.map((p) => p.konec ?? ura), ura];

  // Ena od mej pred minuto in za njo: večinoma sosednja, včasih katera od naslednjih. Če je ni, do pet ur stran.
  const korakov = () => n.utezeno([[6, 0], [2, 1], [1, 2], [1, 3]]);
  const mejaPred = (minuta) => meje.filter((meja) => meja < minuta).sort((a, b) => b - a)[korakov()]
    ?? Math.max(zacetekTraku, minuta - 300);
  const mejaZa = (minuta) => meje.filter((meja) => meja > minuta).sort((a, b) => a - b)[korakov()]
    ?? Math.max(minuta, Math.min(ura, minuta + 300));

  /** Minuta za [od, do_]: kjerkoli vmes, na robu ali tik ob njem, ob kaki drugi meji ali v prihodnosti. */
  const minutaOb = (od, do_) => Math.max(zacetekTraku, n.utezeno([
    [46, n.celo(od, do_)],
    [38, n.izmed([od, do_]) + n.izmed([-1, 0, 0, 0, 1])],
    [10, n.izmed(meje) + n.izmed([-1, 0, 1])],
    [6, ura + n.izmed([1, 1, 30])],
  ]));

  const zadnja = prisotnosti.at(-1);
  const shranjeno = zadnja?.konec ?? zadnja?.odseki.at(-1).zacetek ?? -Infinity; // zadnji odhod ali začetek tekočega
  const ime = n.utezeno(prisotnosti.length === 0 ? [[7, 'preklopi'], [2, 'dodaj'], [1, 'konecDela']] : [
    [36, 'preklopi'], [shranjeno === ura ? 10 : 5, 'konecDela'], [20, 'uredi'], [7, 'premakniOdhod'], [7, 'razdeli'],
    [10, 'dodaj'], [13, 'izbrisi'], [1, 'izbrisiPrisotnost'], [4, 'izvzemi'], [4, 'potrdi'], [7, 'odselOb'], [8, 'vmesOb'],
  ]);

  // Čas operacije je `ura`; včasih pa je telefon pred dotikom popravil uro za nekaj minut nazaj.
  const gredoNazaj = (ime === 'preklopi' || ime === 'konecDela') && ura - shranjeno <= 20 && n.moznost(0.3);
  const zdaj = gredoNazaj ? shranjeno - n.celo(1, 4) : ura;

  const odsek = n.izmed(n.utezeno([[3, odseki.slice(-2)], [3, odseki.slice(-5)], [4, odseki]]));
  const prisotnost = n.izmed(prisotnosti);
  // Napačen id je id druge vrste (prisotnosti namesto odseka in obratno) ali tak, ki ga ni.
  const napacen = n.moznost(ime === 'izbrisiPrisotnost' ? 0.4 : 0.06);
  const idOdseka = odsek && (napacen ? n.izmed([odsek.idPrisotnosti, NEOBSTOJEC_ID]) : odsek.id);
  const prazni = odseki.filter(({ vrsta }) => vrsta === 'prazno');
  const idPrisotnosti = prisotnost && (napacen ? n.izmed([prisotnost.odseki[0].id, NEOBSTOJEC_ID]) : prisotnost.id);

  const argumenti = {
    preklopi: () => [n.moznost(0.4) ? ponovljenoOpravilo(n, odseki) : novoOpravilo(n, false), zdaj, PAS],
    konecDela: () => [zdaj],
    uredi: () => {
      const spremembe = {};
      const kaj = n.utezeno([[3, 'od'], [3, 'do'], [2, 'oboje'], [odsek.edini ? 5 : 1, 'premik'], [2, 'lastnosti']]);
      if (kaj === 'od' || kaj === 'oboje') spremembe.od = minutaOb(mejaPred(odsek.od), odsek.do);
      if (kaj === 'do' || kaj === 'oboje') spremembe.do = minutaOb(odsek.od, mejaZa(odsek.do));
      if (kaj === 'premik') {
        const minut = Math.max(zacetekTraku - odsek.od, n.celo(-2000, 600));
        Object.assign(spremembe, { od: odsek.od + minut, do: odsek.do + minut });
      }
      if (kaj === 'lastnosti' || n.moznost(0.25)) spremembe.lastnosti = noveLastnosti(n, odsek);
      return [idOdseka, spremembe, zdaj];
    },
    premakniOdhod: () => {
      const zacetki = prisotnost.odseki.map(({ zacetek }) => zacetek);
      const minuta = n.moznost(0.3) ? n.izmed(zacetki) : minutaOb(zacetki[0], mejaZa(prisotnost.konec ?? ura));
      return [idPrisotnosti, minuta, zdaj];
    },
    razdeli: () => [idOdseka, minutaOb(odsek.od, odsek.do), zdaj],
    dodaj: () => {
      const meja = n.izmed(meje);
      let od = minutaOb(mejaPred(meja), meja);
      let do_ = minutaOb(meja, mejaZa(meja));
      if (prisotnosti.length > 1 && n.moznost(0.15)) {
        // Vrzel med prisotnostma: natanko, z majhnim prekrivanjem ali minuto premalo.
        const i = n.celo(1, prisotnosti.length - 1);
        od = prisotnosti[i - 1].konec + n.izmed([0, 0, -10, 1]);
        do_ = prisotnosti[i].odseki[0].zacetek + n.izmed([0, 0, 10, -1]);
      }
      return [novoOpravilo(n, true), od, do_, zdaj, PAS];
    },
    izbrisi: () => [idOdseka],
    izbrisiPrisotnost: () => [idPrisotnosti],
    izvzemi: () => [napacen || prazni.length === 0 ? idOdseka : n.izmed(prazni).id],
    potrdi: () => [idOdseka, zdaj],
    odselOb: () => [idOdseka, minutaOb(odsek.od, odsek.do), zdaj],
    vmesOb: () => [idOdseka, minutaOb(odsek.od, odsek.do), n.moznost(0.4) ? null : novoOpravilo(n, true), zdaj],
  };
  return { ime, argumenti: argumenti[ime](), zdaj };
}

/** Kaj te operacije naredijo z nezabeleženim časom, pogodba ne pove; za `uredi` in `izbrisi` je določeno PRAZNO. */
const pogodbaMolci = (ime, cilj) => cilj?.zapis === PRAZNO && ['razdeli', 'potrdi', 'odselOb', 'vmesOb'].includes(ime);

// ─────────────────────────────────────────── Zaporedje ───────────────────────────────────────────

/** Zamrzne vrednost do dna: poskus spremembe argumenta v modulu ES vrže TypeError. */
function zamrzni(vrednost) {
  if (vrednost !== null && typeof vrednost === 'object') {
    Object.freeze(vrednost);
    Object.values(vrednost).forEach(zamrzni);
  }
  return vrednost;
}

/** Id v prvem argumentu zamenja s tem, kar mu ustreza v modelu: z odsekom na traku, s prisotnostjo ali z null. */
function argumentiZaModel(model, prisotnosti, { ime, argumenti }) {
  const [id, ...ostali] = argumenti;
  if (['uredi', 'razdeli', 'izbrisi', 'izvzemi', 'potrdi', 'odselOb', 'vmesOb'].includes(ime)) {
    for (const [i, p] of prisotnosti.entries()) {
      const odsek = p.odseki.find((o) => o.id === id);
      if (odsek) return [odsekOb(model.prisotnosti[i], odsek.zacetek), ...ostali];
    }
    return [null, ...ostali];
  }
  if (['premakniOdhod', 'izbrisiPrisotnost'].includes(ime)) {
    const i = prisotnosti.findIndex((p) => p.id === id);
    return [i < 0 ? null : model.prisotnosti[i], ...ostali];
  }
  return argumenti;
}

/** Kode, s katerimi model operacijo zavrne; prazen seznam pomeni, da mora uspeti. */
function izvediVModelu(model, ime, argumenti) {
  try {
    model[ime](...argumenti);
    return [];
  } catch (napaka) {
    if (napaka instanceof Zavrnjeno) return napaka.kode;
    throw napaka;
  }
}

/** Nov seznam prisotnosti; če mora operacija spodleteti, preveri kodo napake in vrne nespremenjenega. */
function izvediVKodi(prisotnosti, { ime, argumenti }, kode) {
  let potem;
  try {
    potem = koda[ime](prisotnosti, ...argumenti);
  } catch (napaka) {
    if (napaka instanceof koda.Napaka && kode.includes(napaka.koda)) return prisotnosti;
    const pricakovano = kode.length === 0 ? 'uspeti' : `spodleteti s kodo ${kode.join(' ali ')}`;
    throw new Error(`Operacija bi morala ${pricakovano}, vrgla pa je: ${napaka.koda ?? napaka}`, { cause: napaka });
  }
  assert.equal(kode.length, 0, `Operacija bi morala spodleteti s kodo ${kode.join(' ali ')}, pa je uspela.`);
  return zamrzni(potem);
}

/** Izvede eno zaporedje v kodi in v modelu ter po vsaki operaciji primerja vse. V `izidi` šteje, kaj se je zgodilo. */
function izvediZaporedje(obdobje, seme, izidi) {
  const n = nakljucje(seme);
  const model = new Model(obdobje.od, obdobje.do);
  const dnevi = [];
  for (let opoldne = obdobje.od + 720; opoldne < obdobje.do; opoldne += 1440) dnevi.push(krajevniDan(opoldne));

  const dnevnik = [];
  const dolzina = n.celo(30, 60);
  let ura = n.celo(...obdobje.prviDotik);
  let hitrih = 0; // koliko naslednjih operacij se zgodi še v isti minuti
  let prisotnosti = zamrzni([]);
  let idi = new Map();
  try {
    while (dnevnik.length < dolzina) {
      const operacija = zamrzni(izberiOperacijo(n, prisotnosti, ura, obdobje.od));
      const zaModel = argumentiZaModel(model, prisotnosti, operacija);
      if (!pogodbaMolci(operacija.ime, zaModel[0])) {
        const { ime, zdaj } = operacija;
        dnevnik.push({ ...operacija, prisotnosti, kode: [] });
        const prejModel = model.prisotnosti;
        const kode = izvediVModelu(model, ime, zaModel);
        dnevnik.at(-1).kode = kode;
        const potem = izvediVKodi(prisotnosti, operacija, kode);

        const potemIdi = primerjajStanje(model, potem, ura, idi);
        try {
          koda.preveri(potem);
        } catch (napaka) {
          assert.fail(`Stanje se ujema z modelom, preveri() pa ga zavrne: ${napaka} ${opis(napaka.podatki)}`);
        }
        if (kode.length === 0) {
          primerjajNespremenjene(prejModel, prisotnosti, model.prisotnosti, potem);
          primerjajIzbrisane(prejModel, prisotnosti, idi, model.prisotnosti, potem, zdaj);
        }
        primerjajPovzetke(model, potem, ura, dnevi);
        primerjajVprasanje(model, potem, ura, potemIdi);

        for (const izid of kode.length === 0 ? ['uspeh'] : kode) {
          izidi.set(`${ime} ${izid}`, (izidi.get(`${ime} ${izid}`) ?? 0) + 1);
        }
        prisotnosti = potem;
        idi = potemIdi;
      }
      if (hitrih > 0) {
        hitrih -= 1;
      } else {
        ura = Math.min(ura + premikUre(n, model, ura), obdobje.do - 400);
        hitrih = n.moznost(0.15) ? n.celo(2, 6) : 0;
      }
    }
  } catch (napaka) {
    throw new Error(porocilo(obdobje, seme, dnevnik, model, ura, napaka), { cause: napaka });
  }
}

/** Vse, kar je potrebno za ponovitev napake: seme, operacije, pričakovano stanje in zadnji klic. */
function porocilo(obdobje, seme, dnevnik, model, ura, napaka) {
  const vrstica = ({ ime, argumenti, kode }) => (
    `${ime}(${argumenti.map(opis).join(', ')})${kode.length > 0 ? ` → mora spodleteti: ${kode.join(' ali ')}` : ''}`);
  const { ime, argumenti, prisotnosti } = dnevnik.at(-1);
  return [
    `${napaka.message}`,
    '',
    `Obdobje: ${obdobje.ime}; seme ${seme}; ura ob napaki ${opis(ura)}`,
    'Operacije od začetka zaporedja:',
    ...dnevnik.map((operacija, i) => `  ${i + 1}. ${vrstica(operacija)}`),
    'Model po zadnji operaciji:',
    ...model.prisotnosti.flatMap((p) => [
      ...odsekiOd(p).map(({ zapis, od }) => `  ${krajevno(od)} ${opis(zapis)}`),
      `  ${p.odhod === null ? 'še traja' : `${krajevno(p.odhod)} odhod`}`,
    ]),
    'Zadnji klic za ponovitev:',
    `  ${ime}(${[prisotnosti, ...argumenti].map((argument) => JSON.stringify(argument)).join(', ')})`,
  ].join('\n');
}

// ───────────────────────────────────────────── Testi ─────────────────────────────────────────────

test('Model daje vrednosti, izračunane na roko', () => {
  const ob = (ura) => m(`2026-06-15T${ura}+02:00`);
  const delo = (dejavnost) => ({ vrsta: 'delo', dejavnost });
  const krajevnaUra = (minuta) => krajevno(minuta).slice(11, 16);
  /** Začetki odsekov in odhodi, npr. ['07:00 planiranje', '08:00 odhod']. */
  const slika = (model) => model.prisotnosti.flatMap((p) => [
    ...odsekiOd(p).map(({ zapis, od }) => (
      `${krajevnaUra(od)} ${zapis.dejavnost ?? zapis.vrsta}${zapis.nepotrjeno ? ' (nepotrjeno)' : ''}`)),
    p.odhod === null ? 'teče' : `${krajevnaUra(p.odhod)} odhod`,
  ]);
  /** Planiranje 7.00–8.00, sestanek 8.00–9.00, vzdrževanje 9.00–10.00; potem dana operacija ob 18.00. */
  const poDnevu = (operacija) => {
    const model = new Model(m('2026-06-14T00:00+02:00'), m('2026-06-17T00:00+02:00'));
    model.preklopi(delo('planiranje'), ob('07:00'));
    model.preklopi(delo('sestanek'), ob('08:00'));
    model.preklopi(delo('vzdrzevanje'), ob('09:00'));
    model.konecDela(ob('10:00'));
    const [p] = model.prisotnosti;
    operacija(model, { p, planiranje: odsekOb(p, ob('07:00')), sestanek: odsekOb(p, ob('08:00')) });
    return slika(model);
  };
  const zdaj = ob('18:00');

  assert.deepEqual(poDnevu(() => {}), ['07:00 planiranje', '08:00 sestanek', '09:00 vzdrzevanje', '10:00 odhod']);
  // Skupna meja: sestanek se podaljša, planiranje skrajša.
  assert.deepEqual(poDnevu((model, { sestanek }) => model.uredi(sestanek, { od: ob('07:40') }, zdaj)),
    ['07:00 planiranje', '07:40 sestanek', '09:00 vzdrzevanje', '10:00 odhod']);
  // Sestanek v celoti prekrije planiranje in postane prvi zapis, zato se z njim premakne prihod.
  assert.deepEqual(poDnevu((model, { sestanek }) => model.uredi(sestanek, { od: ob('06:30'), do: ob('09:15') }, zdaj)),
    ['06:30 sestanek', '09:15 vzdrzevanje', '10:00 odhod']);
  // Začetek prvega zapisa je prihod.
  assert.deepEqual(poDnevu((model, { planiranje }) => model.uredi(planiranje, { od: ob('07:10') }, zdaj)),
    ['07:10 planiranje', '08:00 sestanek', '09:00 vzdrzevanje', '10:00 odhod']);
  // Nov čas, ki se starega samo dotika, ga ne prekriva.
  assert.throws(
    () => poDnevu((model, { sestanek }) => model.uredi(sestanek, { od: ob('09:00'), do: ob('09:30') }, zdaj)),
    { kode: ['PREMIK'] },
  );
  // Dodani odmor razreže sestanek na dva dela.
  assert.deepEqual(poDnevu((model) => model.dodaj({ vrsta: 'odmor' }, ob('08:20'), ob('08:40'), zdaj)),
    ['07:00 planiranje', '08:00 sestanek', '08:20 odmor', '08:40 sestanek', '09:00 vzdrzevanje', '10:00 odhod']);
  // Zgodnejši odhod odreže vse, kar se začne ob njem ali po njem.
  assert.deepEqual(poDnevu((model, { p }) => model.premakniOdhod(p, ob('09:00'), zdaj)),
    ['07:00 planiranje', '08:00 sestanek', '09:00 odhod']);
  // Od 8.30 do starega konca sestanka ostane nezabeleženo.
  assert.deepEqual(poDnevu((model, { sestanek }) => model.vmesOb(sestanek, ob('08:30'), null, zdaj)),
    ['07:00 planiranje', '08:00 sestanek', '08:30 prazno', '09:00 vzdrzevanje', '10:00 odhod']);
  // Po odhodu ob 7.50 je nov prihod šele z vzdrževanjem, ker vodilno nezabeleženo odpade.
  assert.deepEqual(poDnevu((model, { planiranje, sestanek }) => {
    model.izbrisi(sestanek);
    model.odselOb(odsekOb(model.prisotnosti[0], planiranje.od), ob('07:50'), zdaj);
  }), ['07:00 planiranje', '07:50 odhod', '09:00 vzdrzevanje', '10:00 odhod']);
  // Zapis, ki se dotika obeh prisotnosti, ju združi.
  assert.deepEqual(poDnevu((model) => {
    model.preklopi(delo('sestanek'), ob('14:00'));
    model.dodaj(delo('planiranje'), ob('10:00'), ob('14:00'), zdaj);
  }), ['07:00 planiranje', '08:00 sestanek', '09:00 vzdrzevanje', '10:00 planiranje', '14:00 sestanek', 'teče']);
  // Konec planiranja se premakne za natanko 60 minut nazaj: sestanek se podaljša. Pri 61 minutah ostane vmes vrzel.
  for (const [konec, pricakovano] of [
    ['16:00', ['14:00 planiranje', '16:00 sestanek', 'teče']],
    ['15:59', ['14:00 planiranje', '15:59 prazno', '17:00 sestanek', 'teče']],
  ]) {
    assert.deepEqual(poDnevu((model) => {
      model.preklopi(delo('planiranje'), ob('14:00'));
      model.preklopi(delo('sestanek'), ob('17:00'));
      model.uredi(odsekOb(model.prisotnosti[1], ob('14:00')), { do: ob(konec) }, zdaj);
    }).slice(4), pricakovano);
  }
  // »Od … do … nisem bil v službi«: iz nezabeleženega sestanka nastaneta odhod ob 8.00 in nov prihod ob 9.00.
  assert.deepEqual(poDnevu((model, { sestanek }) => {
    model.izbrisi(sestanek);
    model.izvzemi(odsekOb(model.prisotnosti[0], ob('08:00')));
  }), ['07:00 planiranje', '08:00 odhod', '09:00 vzdrzevanje', '10:00 odhod']);
  // Napačen dotik in v isti minuti vrnitev: planiranje teče, kot da napačnega dotika ni bilo.
  assert.deepEqual(poDnevu((model) => {
    model.preklopi(delo('planiranje'), ob('14:00'));
    model.preklopi(delo('sestanek'), ob('15:00'));
    model.preklopi(delo('planiranje'), ob('15:00'));
  }).slice(4), ['14:00 planiranje', 'teče']);

  // Od 7. do 11. ure ni bilo dotika, zato »Konec dela« zapis označi. Dotik v isti minuti odhod prekliče in začne nov
  // zapis, tudi če je dejavnost ista: zapis, ki čaka na odgovor, se ne nadaljuje.
  const poKoncuDela = (...dotiki) => {
    const model = new Model(m('2026-06-14T00:00+02:00'), m('2026-06-17T00:00+02:00'));
    model.preklopi(delo('planiranje'), ob('07:00'));
    model.konecDela(ob('11:00'));
    for (const novo of dotiki) model.preklopi(novo, ob('11:00'));
    return slika(model);
  };
  assert.deepEqual(poKoncuDela(), ['07:00 planiranje (nepotrjeno)', '11:00 odhod']);
  assert.deepEqual(poKoncuDela(delo('sestanek')), ['07:00 planiranje (nepotrjeno)', '11:00 sestanek', 'teče']);
  const nadaljevano = ['07:00 planiranje (nepotrjeno)', '11:00 planiranje', 'teče'];
  assert.deepEqual(poKoncuDela(delo('planiranje')), nadaljevano);
  assert.deepEqual(poKoncuDela(delo('sestanek'), delo('planiranje')), nadaljevano);

  // Prihod 7.00, ob 20.00 delitev tekočega zapisa: prvi del čaka na odgovor, če traja vsaj 12 ur.
  for (const [minuta, prvi] of [['19:00', '07:00 planiranje (nepotrjeno)'], ['18:59', '07:00 planiranje']]) {
    const model = new Model(m('2026-06-14T00:00+02:00'), m('2026-06-17T00:00+02:00'));
    model.preklopi(delo('planiranje'), ob('07:00'));
    model.razdeli(model.tekoci(), ob(minuta), ob('20:00'));
    assert.deepEqual(slika(model), [prvi, `${minuta} planiranje`, 'teče']);
  }

  // Prihod 7.00, zadnji dotik 14.20: vprašanje čaka od 18.20 (4 ure), od 19.00 tudi zaradi 12 ur od prihoda.
  const dan = new Model(m('2026-06-14T00:00+02:00'), m('2026-06-17T00:00+02:00'));
  dan.preklopi(delo('planiranje'), ob('07:00'));
  dan.preklopi(delo('sestanek'), ob('14:20'));
  assert.deepEqual(['18:19', '18:20', '18:59', '19:00'].map((ura) => dan.razlogiZaVprasanje(ob(ura)).join(' in ')),
    ['', 'dotik', 'dotik', 'dotik in prihod']);

  // Izmena od 22. do 6. ure je v celoti v dnevu začetka; marca traja 7 ur, oktobra 9 ur.
  for (const [obdobje, prihod, odhod, prviDan, minut] of [
    [OBDOBJA[0], '2026-03-28T22:00+01:00', '2026-03-29T06:00+02:00', '2026-03-28', 420],
    [OBDOBJA[1], '2026-10-24T22:00+02:00', '2026-10-25T06:00+01:00', '2026-10-24', 540],
  ]) {
    const noc = new Model(obdobje.od, obdobje.do);
    noc.preklopi(delo('vzdrzevanje'), m(prihod));
    noc.konecDela(m(odhod));
    const dnevi = prestejDneve(noc, m(odhod));
    assert.deepEqual([...dnevi.keys()], [prviDan]);
    assert.equal(dnevi.get(prviDan).delo, minut);
  }
});

// Izidi, ki jih pogodba predvideva za posamezno operacijo. Zaporedja morajo v vsakem obdobju doseči vse.
const IZIDI = {
  preklopi: ['uspeh', 'URA_NAZAJ', 'NI_PRISOTNOSTI'],
  konecDela: ['uspeh', 'URA_NAZAJ', 'NI_PRISOTNOSTI'],
  uredi: ['uspeh', 'NI_ODSEKA', 'PRAZNO', 'TEKOCI', 'PRIHODNOST', 'VRSTNI_RED', 'PREMIK', 'PREKRIVANJE'],
  premakniOdhod: ['uspeh', 'NI_PRISOTNOSTI', 'TEKOCI', 'PRIHODNOST', 'VRSTNI_RED', 'PREKRIVANJE'],
  razdeli: ['uspeh', 'NI_ODSEKA', 'PRIHODNOST', 'VRSTNI_RED'],
  dodaj: ['uspeh', 'PRIHODNOST', 'VRSTNI_RED'],
  izbrisi: ['uspeh', 'NI_ODSEKA', 'TEKOCI', 'PRAZNO'],
  izbrisiPrisotnost: ['uspeh', 'NI_PRISOTNOSTI'],
  izvzemi: ['uspeh', 'NI_ODSEKA'],
  potrdi: ['uspeh', 'NI_ODSEKA'],
  odselOb: ['uspeh', 'NI_ODSEKA', 'PRIHODNOST', 'VRSTNI_RED'],
  vmesOb: ['uspeh', 'NI_ODSEKA', 'PRIHODNOST', 'VRSTNI_RED', 'TEKOCI'],
};

for (const [i, obdobje] of OBDOBJA.entries()) {
  test(`Naključna zaporedja se v vsaki minuti ujemajo z modelom: ${obdobje.ime}`, () => {
    const izidi = new Map();
    for (let j = 0; j < ZAPOREDIJ_NA_OBDOBJE; j += 1) izvediZaporedje(obdobje, SEME + 1000 * i + j, izidi);

    const vsi = Object.entries(IZIDI).flatMap(([ime, seznam]) => seznam.map((izid) => `${ime} ${izid}`));
    assert.deepEqual(vsi.filter((izid) => !izidi.has(izid)), [], 'Zaporedja nekaterih izidov ne dosežejo.');
  });
}
