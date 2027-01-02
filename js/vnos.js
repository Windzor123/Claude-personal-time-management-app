// Razlaga vtipkanih ur. Uporabnik vpiše samo uro; datum določi aplikacija iz okoliščin in ga pokaže.
// Pravilo: najprej datum, šele nato preverjanje, ali je ura že bila in ali ta dan sploh obstaja. V obratnem vrstnem
// redu bi ura, ki bo šele čez pet minut, tiho postala včerajšnja.

import { danOd, lokalno, minuteZaUro, preberiUro, premakniDan, razresiUro } from './cas.js';

const NAJDALJSA_IZMENA = 960; // 16 ur; daljši zapis čez polnoč je skoraj zagotovo tipkarska napaka
const ODSTOPANJE = 720; // za toliko se sme podaljšati že prej dolg zapis, kadar krajše razlage ni
const OKOLICA = 180; // 3 ure: ura tako blizu staremu zapisu ali sedanjosti sodi k njima, čeprav je na drugi strani polnoči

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
 * Obdobje zapisa iz vtipkanih ur. Vrne { od, do } | { izbira: [minute], polje } | { napaka, polje }.
 * Izbira so trenutki na različnih dnevih ali ista ura, ki je v noči premika dvakrat; izbrano pošlji kot znano minuto.
 *
 * vnos          { od, do }: besedilo ali že znana minuta; `do` je null pri tekočem zapisu
 * stari         pri urejanju: [od, do] pred popravkom, pri tekočem do zdaj
 * dan, znotraj  pri dodajanju: izbrani dan in njegove prisotnosti [[od, do]], odprta do zdaj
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

  /**
   * Trenutki, ko je na dan `d` vtipkana ura: običajno eden, jeseni lahko dva. Uro, ki je spomladi ni, nadomesti rob
   * premika, da izbira dneva deluje enako; `zakajNe` jo nato zavrne.
   */
  const naDan = (polje, d) => {
    const { ura, minuta } = ure[polje];
    const trenutki = minuteZaUro(d, ura, minuta, pas);
    return trenutki.length ? trenutki : minuteZaUro(d, ura + 1, 0, pas).map((poPremiku) => poPremiku - Number(polje === 'od'));
  };

  let najvecCezPolnoc;
  const verjetno = (od, do_) => (tece ? od <= do_ : od < do_)
    && (danOd(od, pas) === danOd(do_, pas) || do_ - od <= najvecCezPolnoc);

  /** Verjetne razlage [od, do], ki se začnejo `n` dni od izbranega dne. Več jih je samo, kadar je ura na ta dan dvakrat. */
  const razlage = (n) => {
    if (!ure.od && n !== 0) return [];
    const zacetni = ure.od ? premakniDan(dan, n) : danOd(vnos.od, pas);
    const konciPo = (od) => {
      if (!ure.do) return [vnos.do ?? zdaj].filter((konec) => verjetno(od, konec));
      const [istiDan, naslednji] = [zacetni, premakniDan(zacetni, 1)].map((d) => naDan('do', d).filter((konec) => verjetno(od, konec)));
      return istiDan.length ? istiDan : naslednji;
    };
    const vse = (ure.od ? naDan('od', zacetni) : [vnos.od]).flatMap((od) => konciPo(od).map((konec) => [od, konec]));
    const pretekle = vse.filter(([od, konec]) => !(ure.od && od > zdaj) && !(ure.do && konec > zdaj));
    return pretekle.length ? pretekle : vse;
  };

  /** Kaj je z razlago narobe? Polje, ki ga uporabnik ni vtipkal, ne more biti napačno. */
  const zakajNe = ([od, konec]) => {
    const ureNi = (polje, minuta) => {
      if (!ure[polje]) return false;
      const k = lokalno(minuta, pas);
      return k.ura !== ure[polje].ura || k.minuta !== ure[polje].minuta;
    };
    if (ureNi('od', od)) return { napaka: 'ni-ure', polje: 'od' };
    if (ureNi('do', konec)) return { napaka: 'ni-ure', polje: 'do' };
    if (ure.od && od > zdaj) return { napaka: 'PRIHODNOST', polje: 'od' };
    if (!ure.do || konec <= zdaj) return null;
    const kmalu = danOd(konec, pas) === danOd(od, pas) || konec - zdaj <= OKOLICA;
    return { napaka: kmalu ? 'PRIHODNOST' : 'VRSTNI_RED', polje: 'do' };
  };

  const seTece = (odhod) => odhod >= zdaj;
  const okolica = stari ? [[stari[0] - OKOLICA, stari[1] + OKOLICA]] : znotraj.map(([prihod, odhod]) => [prihod, seTece(odhod) ? odhod + OKOLICA : odhod]);
  const seDotika = (n) => razlage(n).some(([od, konec]) => okolica.some(([zacetek, zadnja]) => od <= zadnja && konec >= zacetek));
  const jeZnotraj = (n) => razlage(n).some(([od, konec]) => znotraj.some(([prihod, odhod]) => od >= prihod && od <= odhod && (konec <= odhod || seTece(odhod))));

  /** Dnevi (odmik od izbranega), na katerih bi zapis lahko bil. Več kot en pomeni, da mora izbrati uporabnik. */
  const mogociDnevi = () => {
    const ob = [0, -1, 1].filter(seDotika);
    if (stari || ob.length === 0) return ob.length ? [ob[0]] : [0];
    const samoSosednji = ob.length === 1 && ob[0] !== 0 && !jeZnotraj(ob[0]);
    return samoSosednji && razlage(0).some((r) => !zakajNe(r)) ? [0, ...ob] : ob;
  };

  // Zapis, ki je bil že prej dolg, se sme podaljšati tudi čez 16 ur, vendar šele, če krajše razlage ni.
  for (const najvec of [NAJDALJSA_IZMENA, ...(stari ? [stari[1] - stari[0] + ODSTOPANJE] : [])]) {
    najvecCezPolnoc = najvec;
    const mozne = mogociDnevi().flatMap(razlage);
    if (!mozne.length) continue;
    const napake = mozne.map(zakajNe);
    const napaka = napake.every(Boolean) ? napake[0] : napake.find((n) => n?.napaka === 'ni-ure');
    if (napaka) return napaka;
    for (const [mesto, polje] of ['od', 'do'].entries()) {
      const razlicne = [...new Set(mozne.map((r) => r[mesto]))].sort((a, b) => a - b);
      if (razlicne.length > 1) return { izbira: razlicne, polje };
    }
    return { od: mozne[0][0], do: tece ? null : mozne[0][1] };
  }

  // Nobena razlaga ni verjetna.
  if (tece || (ure.od && naDan('od', dan)[0] > zdaj)) return { napaka: 'PRIHODNOST', polje: 'od' };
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
  if (r.izbira || r.napaka === 'oblika') return r;
  const prej = razresiUro(besedilo, { od: odseki[0].zacetek + 1, do: zacetek, blizu: zacetek }, pas);
  if (prej.minuta !== undefined) return prej;
  return prej.napaka === 'izven' ? r : { ...prej, polje: 'do' };
}
