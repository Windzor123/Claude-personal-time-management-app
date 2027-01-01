// Besedila, ki jih uporablja več zaslonov: imena, obdobja, števne oblike in razlage napak.

import { izpisUre } from './cas.js';

/** oblike: [1 zapis, 2 zapisa, 3 zapisi, 5 zapisov] */
export function stevno(n, [ednina, dvojina, mnozina, rodilnik]) {
  const ostanek = n % 100;
  const oblika = ostanek === 1 ? ednina : ostanek === 2 ? dvojina : ostanek === 3 || ostanek === 4 ? mnozina : rodilnik;
  return `${n} ${oblika}`;
}
export const zapisov = (n) => stevno(n, ['zapis', 'zapisa', 'zapisi', 'zapisov']);
export const dnevov = (n) => stevno(n, ['dan', 'dneva', 'dni', 'dni']);

export const casi = (od, do_, pas) => `${izpisUre(od, pas)}–${izpisUre(do_, pas)}`;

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

const NAPAKE = {
  URA_NAZAJ: ({ zadnji }, pas) => `Ura telefona je pred zadnjim zapisom (${izpisUre(zadnji, pas)}). Preveri uro telefona ali popravi zadnji zapis.`,
  PRIHODNOST: () => 'Ta ura je še v prihodnosti.',
  VRSTNI_RED: () => 'Konec mora biti po začetku.',
  PREKRIVANJE: ({ meja }, pas) => `Zapis bi segel v drug prihod–odhod. Skrajna mogoča ura je ${izpisUre(meja, pas)}.`,
  PREMIK: () => 'Zapisa ni mogoče prestaviti mimo sosednjih. Izbriši ga in dodaj na novem mestu.',
  TEKOCI: () => 'Zapis še teče, zato to zdaj ni mogoče.',
  PRAZNO: () => 'Nezabeležen čas lahko samo zapolniš z novim zapisom.',
  NI_PRISOTNOSTI: () => 'Ta prihod–odhod ne obstaja več.',
  NI_ODSEKA: () => 'Ta zapis ne obstaja več. Morda je bil spremenjen v drugem oknu.',
  NI_RAZVELJAVITVE: () => 'Te spremembe ni več mogoče razveljaviti.',
  NEVELJAVNO: ({ razlog }) => `Sprememba ni shranjena, ker bi pokvarila zapise (${razlog}).`,
  SHRAMBA: ({ vzrok }) => (vzrok === 'QuotaExceededError'
    ? 'Ni shranjeno: v telefonu je zmanjkalo prostora.'
    : `Ni shranjeno: telefon ni mogel zapisati podatkov (${vzrok}). Zapri aplikacijo in jo znova odpri.`),
  KOPIJA_NEBERLJIVA: () => 'Datoteke ni mogoče prebrati. Izberi datoteko, ki se začne z »delovni-cas-kopija«.',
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
