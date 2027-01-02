// Besedila, ki jih uporablja več zaslonov: imena, obdobja, števne oblike, posledice popravkov in razlage napak.

import { danOd, izpisTrajanja, izpisUre, lokalno } from './cas.js';
import { VPRASAJ_PO_DOTIKU, najdi, primerjaj, tekoci, vprasanje } from './prisotnost.js';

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

/** '15:00–7:00 (30. 12.)' ali 'od 7:00': datum začetka doda samo, kadar ni današnji. */
export function kdaj(od, do_, zdaj, pas) {
  const { mesec, dan } = lokalno(od, pas);
  return casi(od, do_, pas) + (danOd(od, pas) === danOd(zdaj, pas) ? '' : ` (${dan}.\u00A0${mesec}.)`);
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
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(stanje.prisotnosti, odsekId);
  return `${imeOdseka(stanje, odsek)}, ${kdaj(od, do_, zdaj, pas)}`;
}

/** 'Planiranje od 7:00': kaj po spremembi res teče in od kdaj. */
export function opisTekocega(stanje) {
  const odsek = tekoci(stanje.prisotnosti);
  return `${imeOdseka(stanje, odsek)} ${casi(odsek.zacetek, null, stanje.prisotnosti.at(-1).pas)}`;
}

/** Zakaj sprašujemo, ali zapis drži. */
export function zakajVprasamo(prisotnosti, odsekId, zdaj) {
  const { prisotnost: p, od, do: do_ } = najdi(prisotnosti, odsekId);
  const prihod = p.odseki[0].zacetek;
  if (do_ === null) {
    return vprasanje(prisotnosti, zdaj).razlog === 'dotik' ? `Brez dotika že ${izpisTrajanja(zdaj - Math.max(p.potrjeno, od))}.` : `Od prihoda že ${izpisTrajanja(zdaj - prihod)}.`;
  }
  return do_ - od >= VPRASAJ_PO_DOTIKU ? `Zapis traja ${izpisTrajanja(do_ - od)} brez vmesnega dotika.` : `Zapis se konča ${izpisTrajanja(do_ - prihod)} po prihodu.`;
}

/** Vrstica ob »Razveljavi« ali »Ponovi«. */
export const opisSpremembe = ({ ponovi, opis }) => `${ponovi ? 'Razveljavljeno: ' : ''}${opis}`;

/**
 * Kaj bo popravek naredil z drugimi zapisi: [{ besedilo: 'Izbriše: Planiranje, 9:50–10:00.', izbris: true }, …].
 * Zapisa `brezId`, ki ga uporabnik prav zdaj ureja, ne našteje.
 */
export function posledice(stanje, potem, zdaj, pas, brezId) {
  const { izbrisani, spremenjeni, novi } = primerjaj(stanje.prisotnosti, potem, zdaj);
  const drugi = (zapisi) => zapisi.filter((z) => z.odsek.id !== brezId);
  const tecePrej = tekoci(stanje.prisotnosti)?.id;
  const tecePotem = tekoci(potem)?.id;
  const obdobje = (id, tece, od, do_) => casi(od, id === tece ? null : do_, pas);
  const deli = (z) => [z, ...novi.filter((n) => n.od > z.do && n.do === z.prejDo)] // zapis, ki ga dodani razdeli, ostane na obeh straneh
    .map((d) => obdobje(d.odsek.id, tecePotem, d.od, d.do)).join(' in ');
  return [
    ...drugi(izbrisani).map((z) => ({ izbris: true, besedilo: `Izbriše: ${imeOdseka(stanje, z.odsek)}, ${casi(z.od, z.do, pas)}.` })),
    ...drugi(spremenjeni).map((z) => ({ besedilo: `${imeOdseka(stanje, z.odsek)}: ${deli(z)}, prej ${obdobje(z.odsek.id, tecePrej, z.prejOd, z.prejDo)}.` })),
  ];
}

const NAPAKE = {
  URA_NAZAJ: ({ zadnji }, pas) => `Ura telefona je pred zadnjim zapisom (${izpisUre(zadnji, pas)}). Preveri uro telefona ali popravi zadnji zapis.`,
  PRIHODNOST: () => 'Ta ura je še v prihodnosti.',
  VRSTNI_RED: () => 'Konec mora biti po začetku.',
  izven: ({ od, do: do_ }, pas) => `Ura mora biti med ${izpisUre(od, pas)} in ${izpisUre(do_, pas)}.`,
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
  KOPIJA_TUJA: () => 'Ta datoteka ni varnostna kopija te aplikacije.',
  KOPIJA_NOVEJSA: () => 'Kopija je iz novejše različice aplikacije. Najprej posodobi aplikacijo.',
  KOPIJA_POKVARJENA: ({ razlog }) => `Kopija je poškodovana (${razlog}). Podatki v telefonu so ostali nespremenjeni.`,
  oblika: () => 'Vpiši uro, na primer 15:05.',
  'ni-ure': () => 'Te ure ta dan ni bilo, ker se je ura premaknila naprej.',
};

/** Razlaga napake za uporabnika. `e` je Napaka ali { koda, podatki }. */
export function opisNapake(e, pas) {
  const razlaga = NAPAKE[e.koda];
  return razlaga ? razlaga(e.podatki ?? {}, pas) : `Nepričakovana napaka: ${e.message}.`;
}
