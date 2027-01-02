// Razlaga vtipkanih ur. Uporabnik vpiše samo uro; datum določi aplikacija iz okoliščin in ga pokaže.
// Pravilo: najprej razlaga ob starem zapisu ali prisotnosti, nato isti datum; drug datum samo, če je tako
// nastali zapis verjeten (izmena čez polnoč).

import { danOd, kandidatiZaUro, minuteZaUro, preberiUro, premakniDan } from './cas.js';

const NAJDALJSA_IZMENA = 960; // 16 ur; daljši zapis čez polnoč je skoraj zagotovo tipkarska napaka
const ODSTOPANJE = 720; // za toliko se sme podaljšati zapis, ki je bil že prej predolg
const OKOLICA = 180; // 3 ure: ura tako blizu staremu zapisu sodi k njemu, čeprav je na drugi strani polnoči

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
 * vnos          { od, do }: besedilo ali že znana minuta; `do` je null pri tekočem zapisu
 * stari         pri urejanju: [od, do] pred popravkom, pri tekočem do zdaj
 * dan, znotraj  pri dodajanju: izbrani dan in njegove prisotnosti [[od, do]]
 */
export function razresiObdobje(vnos, { stari, dan: izbraniDan, znotraj = [], zdaj }, pas) {
  const dan = izbraniDan ?? danOd(stari[0], pas);
  const tece = vnos.do === null;
  const ure = {}; // samo vtipkana polja
  for (const polje of ['od', 'do']) {
    if (typeof vnos[polje] !== 'string') continue;
    ure[polje] = preberiUro(vnos[polje]);
    if (!ure[polje]) return { napaka: 'oblika', polje };
  }
  if (!ure.od && !ure.do) return { od: vnos.od, do: vnos.do };

  /** Trenutki, ko je na dan `d` vtipkana ura: običajno eden, ob premiku ure nobeden ali dva. */
  const naDan = (polje, d) => minuteZaUro(d, ure[polje].ura, ure[polje].minuta, pas);
  const naslednjiDan = (minuta) => premakniDan(danOd(minuta, pas), 1);
  let najvecCezPolnoc = NAJDALJSA_IZMENA;
  const verjetno = (od, do_) => (tece ? od <= do_ : od < do_)
    && (danOd(od, pas) === danOd(do_, pas) || do_ - od <= najvecCezPolnoc);

  const konciPo = (od) => {
    if (!ure.do) return [vnos.do ?? zdaj].filter((konec) => verjetno(od, konec));
    const [istiDan, drugiDan] = [danOd(od, pas), naslednjiDan(od)]
      .map((d) => naDan('do', d).filter((konec) => konec <= zdaj && verjetno(od, konec)));
    return istiDan.length ? istiDan : drugiDan;
  };

  /** Se katera od razlag dotika starega zapisa (z okolico) ali prisotnosti izbranega dne? */
  const okolica = stari ? [[stari[0] - OKOLICA, stari[1] + OKOLICA]] : znotraj;
  const sodiZraven = (od) => konciPo(od).some((konec) => okolica.some(([zacetek, zadnja]) => od <= zadnja && konec >= zacetek));

  const zacetkiPoDnevih = () => {
    if (!ure.od) return [[vnos.od]];
    const [isti, prejsnji, naslednji] = [0, -1, 1].map((n) => naDan('od', premakniDan(dan, n)));
    const zraven = [isti, prejsnji, naslednji].map((zacetki) => zacetki.filter(sodiZraven));
    return [...zraven, isti, ...(stari ? [prejsnji, naslednji] : [])];
  };

  // Zapis, ki je bil že prej predolg, se sme še podaljšati, vendar šele, če krajše razlage ni.
  for (const najvec of [NAJDALJSA_IZMENA, ...(stari ? [stari[1] - stari[0] + ODSTOPANJE] : [])]) {
    najvecCezPolnoc = najvec;
    for (const zacetki of zacetkiPoDnevih()) {
      const mozni = zacetki.filter((od) => konciPo(od).length > 0);
      if (mozni.length === 2) return { izbira: mozni, polje: 'od' };
      if (mozni.length === 1) {
        const konci = konciPo(mozni[0]);
        if (konci.length === 2) return { izbira: konci, polje: 'do' };
        return { od: mozni[0], do: tece ? null : konci[0] };
      }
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
  const r = razresiObdobje({ od: zacetek, do: besedilo }, { stari: [zacetek, konec], zdaj }, pas);
  if (r.do !== undefined) return { minuta: r.do };
  if (r.napaka === 'VRSTNI_RED' || r.napaka === 'PRIHODNOST') {
    const { ura, minuta } = preberiUro(besedilo);
    const prej = kandidatiZaUro(ura, minuta, odseki[0].zacetek + 1, zacetek, pas);
    if (prej.length) return { minuta: prej[prej.length - 1] };
  }
  return r;
}
