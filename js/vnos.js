// Razlaga vtipkanih ur. Uporabnik vpiše samo uro; datum določi aplikacija iz okoliščin in ga pokaže.
// Pravilo: najprej isti datum; drug datum samo, če je tako nastali zapis verjeten (izmena čez polnoč).

import { danOd, kandidatiZaUro, minuteZaUro, preberiUro, premakniDan } from './cas.js';

const NAJDALJSA_IZMENA = 960; // 16 ur; daljši zapis čez polnoč je skoraj zagotovo tipkarska napaka
const ODSTOPANJE = 720; // zapis, ki je bil že prej predolg, se sme podaljšati še za toliko

/** '1505' → '15:05'; česar ni mogoče prebrati, pusti pri miru. */
export function oblikujUro(besedilo) {
  const prebrano = preberiUro(besedilo);
  return prebrano ? `${prebrano.ura}:${String(prebrano.minuta).padStart(2, '0')}` : besedilo;
}

/** Med tipkanjem obdrži samo števke in pred zadnji dve vstavi dvopičje: 1 → 15 → 1:50 → 15:05. */
export function oblikujMedTipkanjem(besedilo) {
  const stevke = besedilo.replace(/\D/g, '').slice(0, 4);
  return stevke.length < 3 ? stevke : `${stevke.slice(0, -2)}:${stevke.slice(-2)}`;
}

/**
 * Obdobje zapisa iz vtipkanih ur. Vrne { od, do } | { izbira: [prva, druga], polje } | { napaka, polje }.
 *
 * vnos           { od, do }: besedilo ali že znana minuta; `do` je null pri tekočem zapisu
 * blizu          pri urejanju: stari začetek
 * dan, znotraj   pri dodajanju: izbrani dan in njegove prisotnosti [[od, do]]
 * staroTrajanje  pri urejanju: trajanje pred popravkom
 */
export function razresiObdobje(vnos, { blizu, dan: izbraniDan, znotraj = [], staroTrajanje = 0, zdaj }, pas) {
  const dan = izbraniDan ?? danOd(blizu, pas);
  const tece = vnos.do === null;
  const ure = {}; // samo vtipkana polja
  for (const polje of ['od', 'do']) {
    if (typeof vnos[polje] !== 'string') continue;
    ure[polje] = preberiUro(vnos[polje]);
    if (!ure[polje]) return { napaka: 'oblika', polje };
  }

  /** Trenutki, ko je na dan `d` vtipkana ura: običajno eden, ob premiku ure nobeden ali dva. */
  const naDan = (polje, d) => minuteZaUro(d, ure[polje].ura, ure[polje].minuta, pas);
  const naslednjiDan = (minuta) => premakniDan(danOd(minuta, pas), 1);
  const najvecCezPolnoc = Math.max(NAJDALJSA_IZMENA, staroTrajanje + ODSTOPANJE);
  const verjetno = (od, do_) => do_ <= zdaj
    && (tece ? od <= do_ : od < do_)
    && (danOd(od, pas) === danOd(do_, pas) || do_ - od <= najvecCezPolnoc);

  const konciPo = (od) => {
    if (!ure.do) return [vnos.do ?? zdaj].filter((konec) => verjetno(od, konec));
    const [istiDan, drugiDan] = [danOd(od, pas), naslednjiDan(od)].map((d) => naDan('do', d).filter((konec) => verjetno(od, konec)));
    return istiDan.length ? istiDan : drugiDan;
  };

  const zacetkiPoDnevih = () => {
    if (!ure.od) return [[vnos.od]];
    const [isti, prejsnji, naslednji] = [dan, premakniDan(dan, -1), premakniDan(dan, 1)].map((d) => naDan('od', d));
    if (blizu !== undefined) return [isti, prejsnji, naslednji];
    const vPrisotnosti = (zacetki) => zacetki.filter((z) => znotraj.some(([od, do_]) => z >= od && z < do_));
    return [vPrisotnosti(isti), vPrisotnosti(naslednji), isti];
  };

  for (const zacetki of zacetkiPoDnevih()) {
    const mozni = zacetki.filter((od) => konciPo(od).length > 0);
    if (mozni.length === 2) return { izbira: mozni, polje: 'od' };
    if (mozni.length === 1) {
      const konci = konciPo(mozni[0]);
      if (konci.length === 2) return { izbira: konci, polje: 'do' };
      return { od: mozni[0], do: tece ? null : konci[0] };
    }
  }

  // Nobena razlaga ni verjetna: povejmo, katero polje moti in zakaj.
  const ureNi = (polje, d) => ure[polje] !== undefined && naDan(polje, d).length === 0;
  if (ureNi('od', dan) || ureNi('od', premakniDan(dan, 1))) return { napaka: 'ni-ure', polje: 'od' };
  const od = ure.od ? naDan('od', dan)[0] : vnos.od;
  if (ureNi('do', danOd(od, pas)) || ureNi('do', naslednjiDan(od))) return { napaka: 'ni-ure', polje: 'do' };
  if (od > zdaj) return { napaka: 'PRIHODNOST', polje: 'od' };
  if (ure.do && naDan('do', danOd(od, pas))[0] > zdaj) return { napaka: 'PRIHODNOST', polje: 'do' };
  return { napaka: 'VRSTNI_RED', polje: ure.do ? 'do' : 'od' };
}

/**
 * »Končal sem prej ob …«: prva taka ura po začetku zadnjega zapisa, sicer zadnja pred njim (ta ga izbriše).
 * Vrne { minuta } | { izbira, polje } | { napaka, polje }.
 */
export function razresiOdhod(besedilo, { pas, konec, odseki }, zdaj) {
  const zacetek = odseki[odseki.length - 1].zacetek;
  const r = razresiObdobje({ od: zacetek, do: besedilo }, { blizu: zacetek, staroTrajanje: konec - zacetek, zdaj }, pas);
  if (r.do !== undefined) return { minuta: r.do };
  if (r.napaka === 'VRSTNI_RED' || r.napaka === 'PRIHODNOST') {
    const { ura, minuta } = preberiUro(besedilo);
    const prej = kandidatiZaUro(ura, minuta, odseki[0].zacetek + 1, zacetek, pas);
    if (prej.length) return { minuta: prej[prej.length - 1] };
  }
  return r;
}
