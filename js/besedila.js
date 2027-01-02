// Besedila, ki jih uporablja več zaslonov: imena, obdobja, števne oblike, posledice popravkov in razlage napak.

import { danOd, izpisDneva, izpisTrajanja, izpisUre, lokalno } from './cas.js';
import { VPRASAJ_PO_DOTIKU, VPRASAJ_PO_PRIHODU, primerjaj, tekoci, vprasanje, zahtevajOdsek } from './prisotnost.js';

export const zVeliko = (besedilo) => besedilo[0].toUpperCase() + besedilo.slice(1);

/** oblike: [1 zapis, 2 zapisa, 3 zapisi, 5 zapisov] */
function stevno(n, [ednina, dvojina, mnozina, rodilnik]) {
  const ostanek = n % 100;
  const oblika = ostanek === 1 ? ednina : ostanek === 2 ? dvojina : ostanek === 3 || ostanek === 4 ? mnozina : rodilnik;
  return `${n} ${oblika}`;
}
export const zapisov = (n) => stevno(n, ['zapis', 'zapisa', 'zapisi', 'zapisov']);
export const dnevov = (n) => stevno(n, ['dan', 'dneva', 'dni', 'dni']);

/** '6:55–15:05' ali 'od 6:55', kadar zapis še teče */
export const casi = (od, do_, pas) => (do_ === null ? `od ${izpisUre(od, pas)}` : `${izpisUre(od, pas)}–${izpisUre(do_, pas)}`);

const kratekDatum = (minuta, pas) => { const { mesec, dan } = lokalno(minuta, pas); return `${dan}.\u00A0${mesec}.`; };

/** Vprašanje, kadar vpisana ura ni enolična: lahko je na različnih dnevih ali pa je bila v noči premika dvakrat. */
export function katera(moznosti, pas) {
  const dnevi = moznosti.map((m) => danOd(m, pas));
  if (new Set(dnevi).size === 1) return { vprasanje: 'To noč je bila ta ura dvakrat. Katera velja?', napisi: ['Pred premikom ure', 'Po premiku ure'] };
  const napis = (m, i) => {
    const [danVTednu] = izpisDneva(dnevi[i]).split(',');
    const pripis = dnevi[i] === dnevi[i + 1] ? ', pred premikom ure' : dnevi[i] === dnevi[i - 1] ? ', po premiku ure' : '';
    return `${zVeliko(danVTednu)}, ${kratekDatum(m, pas)}${pripis}`;
  };
  return { vprasanje: 'Kateri dan?', napisi: moznosti.map(napis) };
}

/**
 * '15:00–7:00 (30. 12.)' ali 'od 7:00': datum začetka doda samo, kadar ni današnji. Zapis, dolg vsaj 24 ur, je
 * '72 h 5 min, od 6:55 (28. 12.)', ker bi se '6:55–7:00' bralo kot pet minut.
 */
export function kdaj(od, do_, zdaj, pas) {
  const obdobje = do_ !== null && do_ - od >= 1440 ? `${izpisTrajanja(do_ - od)}, ${casi(od, null, pas)}` : casi(od, do_, pas);
  return obdobje + (danOd(od, pas) === danOd(zdaj, pas) ? '' : ` (${kratekDatum(od, pas)})`);
}

export const imeDejavnosti = ({ dejavnosti }, id) => dejavnosti.find((d) => d.id === id)?.ime ?? id;
export const imePredmeta = ({ predmeti }, id) => predmeti.find((p) => p.id === id)?.ime ?? '';

export function imeOdseka(stanje, odsek) {
  if (odsek.vrsta === 'odmor') return 'Odmor';
  if (odsek.vrsta === 'prazno') return 'Nezabeleženo';
  return imeDejavnosti(stanje, odsek.dejavnost);
}

/** Vse, kar o zapisu vemo poleg dejavnosti in časa: 'izredno, Stroj A, opomba' */
export const podrobnosti = (stanje, { izredno, predam, predmet, opomba }) => [
  izredno && 'izredno', predam && 'lahko predam', imePredmeta(stanje, predmet), opomba,
].filter(Boolean).join(', ');

/** 'Sestanek, 15:00–7:00 (30. 12.)' ali 'Planiranje, od 7:00' */
export function opisZapisa(stanje, odsekId, zdaj) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = zahtevajOdsek(stanje.prisotnosti, odsekId);
  return `${imeOdseka(stanje, odsek)}, ${kdaj(od, do_, zdaj, pas)}`;
}

/** 'Planiranje od 7:00' ali 'Planiranje 7:00–8:00': kaj po spremembi za ta zapis res velja. */
export function kajVelja(stanje, odsekId) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = zahtevajOdsek(stanje.prisotnosti, odsekId);
  return `${imeOdseka(stanje, odsek)} ${casi(od, do_, pas)}`;
}
export const kajTece = (stanje) => kajVelja(stanje, tekoci(stanje.prisotnosti).id);

/** Zakaj sprašujemo, ali zapis drži. */
export function zakajVprasamo(prisotnosti, odsekId, zdaj) {
  const { prisotnost: p, od, do: do_ } = zahtevajOdsek(prisotnosti, odsekId);
  const prihod = p.odseki[0].zacetek;
  if (do_ === null) {
    return vprasanje(prisotnosti, zdaj).razlog === 'dotik' ? `Brez dotika že ${izpisTrajanja(zdaj - Math.max(p.potrjeno, od))}.` : `Od prihoda že ${izpisTrajanja(zdaj - prihod)}.`;
  }
  const zaradiPrihoda = do_ - od < VPRASAJ_PO_DOTIKU && do_ - prihod >= VPRASAJ_PO_PRIHODU;
  return zaradiPrihoda ? `Zapis se konča ${izpisTrajanja(do_ - prihod)} po prihodu.` : `Zapis traja ${izpisTrajanja(do_ - od)}.`;
}

/** Vrstica ob »Razveljavi« ali »Ponovi«. */
export const opisSpremembe = ({ ponovi, opis }) => `${ponovi ? 'Razveljavljeno: ' : ''}${opis}`;

/** Nezabeleženi deli prisotnosti, ki jih v drugem seznamu ni: [{ od, do }] */
function prazniDeli(prisotnosti, drugje) {
  const enake = new Set(drugje);
  return prisotnosti.filter((p) => !enake.has(p)).flatMap((p) => p.odseki).filter((o) => o.vrsta === 'prazno').map((o) => zahtevajOdsek(prisotnosti, o.id));
}

/**
 * Kaj bo popravek naredil z drugimi zapisi: [{ besedilo: 'Izbriše: Planiranje, 9:50–10:00.', izbris: true }, …],
 * in kateri čas bo na novo ostal prazen. Zapisa `brezId`, ki ga uporabnik prav zdaj ureja, ne našteje.
 */
export function posledice(stanje, potem, zdaj, pas, brezId) {
  const { izbrisani, spremenjeni, novi } = primerjaj(stanje.prisotnosti, potem, zdaj);
  const drugi = (zapisi) => zapisi.filter((z) => z.odsek.id !== brezId);
  const tecePrej = tekoci(stanje.prisotnosti)?.id;
  const tecePotem = tekoci(potem)?.id;
  const obdobje = (od, do_) => (do_ !== null && do_ - od >= 1440 ? kdaj(od, do_, zdaj, pas) : casi(od, do_, pas)); // 16:00–16:05 čez tri dni ni pet minut
  const deli = (z) => [z, ...novi.filter((n) => n.od > z.do && n.do === z.prejDo)] // zapis, ki ga dodani razdeli, ostane na obeh straneh
    .map((d) => obdobje(d.od, d.odsek.id === tecePotem ? null : d.do)).join(' in ');
  const prazniPrej = prazniDeli(stanje.prisotnosti, potem);
  const izpraznjeni = prazniDeli(potem, stanje.prisotnosti).filter((n) => !prazniPrej.some((p) => p.od <= n.od && n.do <= p.do));
  return [
    ...drugi(izbrisani).map((z) => ({ izbris: true, besedilo: `Izbriše: ${imeOdseka(stanje, z.odsek)}, ${obdobje(z.od, z.do)}.` })),
    ...drugi(spremenjeni).map((z) => ({ besedilo: `${imeOdseka(stanje, z.odsek)}: ${deli(z)}, prej ${obdobje(z.prejOd, z.odsek.id === tecePrej ? null : z.prejDo)}.` })),
    ...izpraznjeni.map((n) => ({ besedilo: `Nezabeleženo: ${obdobje(n.od, n.do)}.` })),
  ];
}

const NAPAKE = {
  URA_NAZAJ: ({ zadnji }, pas) => `Ura telefona je pred zadnjim zapisom (${kratekDatum(zadnji, pas)} ob ${izpisUre(zadnji, pas)}). Preveri uro telefona ali popravi zadnji zapis.`,
  PRIHODNOST: () => 'Ta ura je še v prihodnosti.',
  VRSTNI_RED: () => 'Konec mora biti po začetku.',
  izven: ({ od, do: do_ }, pas) => `Ura mora biti po ${izpisUre(od, pas)} in najpozneje ob ${izpisUre(do_, pas)}.`,
  PREKRIVANJE: ({ meja }, pas) => `Zapis bi segel v drug prihod–odhod. Skrajna mogoča ura je ${izpisUre(meja, pas)}.`,
  PREMIK: () => 'Zapisa ni mogoče prestaviti mimo sosednjih. Izbriši ga in dodaj na novem mestu.',
  TEKOCI: () => 'Zapis še teče, zato to zdaj ni mogoče.',
  PRAZNO: () => 'Nezabeležen čas lahko samo zapolniš z novim zapisom.',
  NI_PRISOTNOSTI: () => 'Ta prihod–odhod ne obstaja več.',
  NI_ODSEKA: () => 'Ta zapis ne obstaja več. Morda je bil spremenjen v drugem oknu.',
  NI_RAZVELJAVITVE: () => 'Te spremembe ni več mogoče razveljaviti.',
  NEVELJAVNO: ({ razlog }) => `Sprememba ni shranjena, ker bi pokvarila zapise (${razlog}).`,
  SHRAMBA: ({ vzrok }) => (vzrok === 'QuotaExceededError'
    ? 'V telefonu je zmanjkalo prostora. Sprosti ga in poskusi znova.'
    : `Telefon ni mogel shraniti podatkov (${vzrok}). Zapri aplikacijo in jo znova odpri.`),
  KOPIJA_NEBERLJIVA: () => 'Datoteka ni kopija ali pa je poškodovana. Izberi drugo; ime kopije se začne z »delovni-cas-kopija«.',
  KOPIJA_TUJA: () => 'Ta datoteka ni kopija te aplikacije. Izberi drugo; ime kopije se začne z »delovni-cas-kopija«.',
  KOPIJA_NOVEJSA: () => 'Kopija je iz novejše različice aplikacije. Poveži telefon z internetom, zapri aplikacijo in jo znova odpri. Ko se pokaže »Posodobi«, ga tapni in poskusi znova.',
  KOPIJA_POKVARJENA: ({ razlog }) => `Kopija je poškodovana (${razlog}). Podatki v telefonu so ostali nespremenjeni. Poskusi s starejšo kopijo.`,
  oblika: () => 'Vpiši uro med 0:00 in 23:59, na primer 15:05.',
  'ni-ure': () => 'Te ure ta dan ni bilo, ker se je ura premaknila naprej.',
};

/** Razlaga napake za uporabnika. `e` je Napaka ali { koda, podatki }. */
export function opisNapake(e, pas) {
  const razlaga = NAPAKE[e.koda];
  return razlaga ? razlaga(e.podatki ?? {}, pas) : `Nepričakovana napaka (${e.message}). Zapri aplikacijo in jo znova odpri.`;
}
