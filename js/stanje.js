// Stanje aplikacije: zapisi, šifranti, podatek o varnostni kopiji in zadnja sprememba za »Razveljavi«.
// Vsaka sprememba gre skozi `uveljavi`, zato varovalke veljajo za vse in jih ni mogoče pozabiti.
// Tudi te funkcije so čiste; v telefon jih zapiše shramba.js.

import { Napaka, preveri, primerjaj } from './prisotnost.js';

const RAZVELJAVI_MINUT = 60;
const KOPIJA_VELJA_MINUT = 7 * 1440;

const ZACETNE_DEJAVNOSTI = [
  ['vzdrzevanje', 'Vzdrževalna dela'],
  ['planiranje', 'Planiranje'],
  ['sestanek', 'Sestanek'],
  ['nadzor', 'Nadzor izvajalcev'],
  ['resitve', 'Tehnične rešitve'],
  ['nabava', 'Nabava in ponudbe'],
  ['administracija', 'Administracija in e-pošta'],
  ['vodenje', 'Vodenje in uvajanje ljudi'],
].map(([id, ime]) => ({ id, ime, skrita: false }));

/**
 * razlicica  poveča se ob vsakem zapisu v shrambo; po njej okno opazi spremembo iz drugega okna
 * sprememb   poveča se ob vsaki spremembi podatkov; po njej vemo, ali kopija vsebuje vse
 * kopija     null | { ob: minuta zajema, sprememb: števec ob zajemu }
 * razveljavi null | { opis, ob, ponovi, shrani, odstrani, sifranti } – obratna sprememba
 */
export const novoStanje = () => ({
  razlicica: 0, sprememb: 0, prisotnosti: [], dejavnosti: ZACETNE_DEJAVNOSTI, predmeti: [], kopija: null, razveljavi: null,
});

/** Katere prisotnosti je treba shraniti in katere odstraniti, da iz `prej` nastane `potem`. */
export function razlike(prej, potem) {
  const stare = new Set(prej);
  const idji = new Set(potem.map((p) => p.id));
  return {
    shrani: potem.filter((p) => !stare.has(p)),
    odstrani: prej.filter((p) => !idji.has(p.id)).map((p) => p.id),
  };
}

function zRazveljavitvijo(prej, potem, { zdaj, opis, ponovi = false }) {
  const sifranti = {};
  for (const kaj of ['dejavnosti', 'predmeti', 'kopija']) if (prej[kaj] !== potem[kaj]) sifranti[kaj] = prej[kaj];
  return {
    ...potem,
    razlicica: prej.razlicica + 1,
    sprememb: prej.sprememb + 1,
    razveljavi: { opis, ob: zdaj, ponovi, ...razlike(potem.prisotnosti, prej.prisotnosti), sifranti },
  };
}

/**
 * Uveljavi spremembo. `f(stanje)` vrne samo spremenjene dele: { prisotnosti?, dejavnosti?, predmeti? }.
 * `opis` za »Razveljavi« je besedilo ali funkcija novega stanja, kadar mora povedati, kaj se je res zgodilo.
 * Če bi z njo izginil kak zapis, ki ni v `dovoljeniIzbrisi`, se ne zgodi nič: napaka POTRDI_IZBRIS
 * zapise našteje in priloži stanje, v katerem so, da lahko vmesnik vpraša.
 */
export function uveljavi(stanje, f, { zdaj, opis, dovoljeniIzbrisi = [] }) {
  const novo = { ...stanje, ...f(stanje) };
  preveri(novo.prisotnosti);
  const { izbrisani } = primerjaj(stanje.prisotnosti, novo.prisotnosti, zdaj);
  if (izbrisani.some((z) => !dovoljeniIzbrisi.includes(z.odsek.id))) throw new Napaka('POTRDI_IZBRIS', { izbrisani, stanje });
  return zRazveljavitvijo(stanje, novo, { zdaj, opis: typeof opis === 'function' ? opis(novo) : opis });
}

export const lahkoRazveljavi = ({ razveljavi: r }, zdaj) => r !== null && zdaj - r.ob <= RAZVELJAVI_MINUT;

/** Vrne stanje pred zadnjo spremembo. Tudi to je sprememba, zato jo naslednji klic ponovi. */
export function razveljavi(stanje, zdaj) {
  if (!lahkoRazveljavi(stanje, zdaj)) throw new Napaka('NI_RAZVELJAVITVE');
  const { opis, ponovi, shrani, odstrani, sifranti } = stanje.razveljavi;
  const zamenjane = new Set([...odstrani, ...shrani.map((p) => p.id)]);
  const prisotnosti = [...stanje.prisotnosti.filter((p) => !zamenjane.has(p.id)), ...shrani]
    .sort((a, b) => a.odseki[0].zacetek - b.odseki[0].zacetek);
  return zRazveljavitvijo(stanje, { ...stanje, ...sifranti, prisotnosti }, { zdaj, opis, ponovi: !ponovi });
}

// ---------------------------------------------------------------- varnostna kopija

/** Zamenja vse podatke s tistimi iz preverjene kopije (glej preberiKopijo). */
export function uvozi(stanje, { prisotnosti, dejavnosti, predmeti, izdelana }, zdaj) {
  preveri(prisotnosti);
  const kopija = { ob: izdelana ? Math.floor(Date.parse(izdelana) / 60000) : zdaj, sprememb: stanje.sprememb + 1 };
  return zRazveljavitvijo(stanje, { ...stanje, prisotnosti, dejavnosti, predmeti, kopija }, { zdaj, opis: 'Obnovitev iz kopije' });
}

/** Uporabnik je potrdil, da je kopija shranjena. `sprememb` je števec ob pripravi kopije, ne ob potrditvi. */
export const potrdiKopijo = (stanje, { ob, sprememb }) => ({ ...stanje, razlicica: stanje.razlicica + 1, kopija: { ob, sprememb } });

/** null, kadar je vse v redu; sicer { dni } od zadnje kopije ali { dni: null }, če je še ni. */
export function opozoriloKopije({ prisotnosti, kopija, sprememb }, zdaj) {
  if (prisotnosti.length === 0 || kopija?.sprememb === sprememb) return null;
  const od = kopija ? kopija.ob : prisotnosti[0].odseki[0].zacetek;
  if (zdaj - od <= KOPIJA_VELJA_MINUT) return null;
  return { dni: kopija ? Math.floor((zdaj - od) / 1440) : null };
}

// ---------------------------------------------------------------- projekti in stroji

const kljucImena = (ime) => ime.trim().replace(/\s+/g, ' ').toLocaleLowerCase('sl');

/** Poišče projekt ali stroj po imenu, če ga ni, ga doda. Prazno ime pomeni brez projekta. */
export function sPredmetom(predmeti, vpisanoIme) {
  const kljuc = kljucImena(vpisanoIme);
  if (!kljuc) return { predmeti, id: null };
  const znan = predmeti.find((p) => kljucImena(p.ime) === kljuc);
  if (znan) return { predmeti: znan.skrit ? predmeti.map((p) => (p === znan ? { ...p, skrit: false } : p)) : predmeti, id: znan.id };
  const id = Math.max(0, ...predmeti.map((p) => p.id)) + 1;
  return { predmeti: [...predmeti, { id, ime: vpisanoIme.trim().replace(/\s+/g, ' '), skrit: false }], id };
}
