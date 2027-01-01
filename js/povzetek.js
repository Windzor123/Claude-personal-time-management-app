// Pregledi: kateremu dnevu prisotnost pripada in koliko časa je šlo za kaj.
// Samo sešteva; zapisov nikoli ne spreminja.

import { danOd } from './cas.js';
import { odprta, tekoci } from './prisotnost.js';

const MINUT_V_DNEVU = 1440;

/** Prisotnost v celoti pripada datumu prihoda, po uri kraja, kjer se je začela. */
export const danPrisotnosti = (prisotnost) => danOd(prisotnost.odseki[0].zacetek, prisotnost.pas);

export const prisotnostiDneva = (prisotnosti, dan) => prisotnosti.filter((p) => danPrisotnosti(p) === dan);

export function privzetiDan(prisotnosti, zdaj, pas) {
  const p = odprta(prisotnosti);
  return p ? danPrisotnosti(p) : danOd(zdaj, pas);
}

/** Prisotnost z izračunanimi konci; tekoči zapis traja do `zdaj`. */
function zMejami(prisotnost, zdaj) {
  const { odseki } = prisotnost;
  const meje = odseki.map((odsek, i) => {
    const tece = i === odseki.length - 1 && prisotnost.konec === null;
    const konec = tece ? Math.max(zdaj, odsek.zacetek) : odseki[i + 1]?.zacetek ?? prisotnost.konec;
    return { ...odsek, od: odsek.zacetek, do: konec, minut: konec - odsek.zacetek, tece };
  });
  const prihod = odseki[0].zacetek;
  return {
    id: prisotnost.id,
    pas: prisotnost.pas,
    prihod,
    odhod: prisotnost.konec,
    tece: prisotnost.konec === null,
    minut: meje[meje.length - 1].do - prihod,
    odseki: meje,
  };
}

export function povzetekDneva(prisotnosti, dan, zdaj) {
  const dneva = prisotnostiDneva(prisotnosti, dan).map((p) => zMejami(p, zdaj));
  const zapisi = dneva.flatMap((p) => p.odseki);
  const vsota = (seznam) => seznam.reduce((minut, z) => minut + z.minut, 0);
  const delo = zapisi.filter((z) => z.vrsta === 'delo');

  const poDejavnosti = [...Map.groupBy(delo, (z) => z.dejavnost)].map(([dejavnost, njeni]) => ({
    dejavnost,
    minut: vsota(njeni),
    izredno: vsota(njeni.filter((z) => z.izredno)),
    predam: vsota(njeni.filter((z) => z.predam)),
    zapisov: njeni.length,
    najdaljsi: Math.max(...njeni.map((z) => z.minut)),
  })).sort((a, b) => b.minut - a.minut);

  return {
    dan,
    prisotnost: dneva.reduce((minut, p) => minut + p.minut, 0),
    delo: vsota(delo),
    odmor: vsota(zapisi.filter((z) => z.vrsta === 'odmor')),
    prazno: vsota(zapisi.filter((z) => z.vrsta === 'prazno')),
    izredno: vsota(delo.filter((z) => z.izredno)),
    predam: vsota(delo.filter((z) => z.predam)),
    poDejavnosti,
    prisotnosti: dneva,
  };
}

/**
 * Zadnja opravila, h katerim se je mogoče z enim dotikom vrniti po prekinitvi.
 * Isto opravilo je ista dejavnost na istem projektu ali stroju; oznaki se vzameta iz njegovega zadnjega zapisa.
 */
export function nadaljuj(prisotnosti, zdaj, najvec = 2) {
  const kljuc = (o) => `${o.dejavnost}|${o.predmet}`;
  const videna = new Set();
  const tece = tekoci(prisotnosti);
  if (tece?.vrsta === 'delo') videna.add(kljuc(tece));

  const opravila = [];
  for (let i = prisotnosti.length - 1; i >= 0; i--) {
    for (const z of zMejami(prisotnosti[i], zdaj).odseki.reverse()) {
      if (z.do < zdaj - MINUT_V_DNEVU || opravila.length === najvec) return opravila;
      if (z.vrsta !== 'delo' || videna.has(kljuc(z))) continue;
      videna.add(kljuc(z));
      opravila.push({ dejavnost: z.dejavnost, izredno: z.izredno, predam: z.predam, predmet: z.predmet });
    }
  }
  return opravila;
}

/** Projekti in stroji za izbiro z dotikom: najprej nazadnje uporabljeni, nato ostali po abecedi. */
export function predlaganiPredmeti(prisotnosti, predmeti, vpisano, najvec = 6) {
  const iskano = vpisano.trim().toLocaleLowerCase('sl');
  const mesto = new Map();
  for (let i = prisotnosti.length - 1; i >= 0; i--) {
    for (const { predmet } of prisotnosti[i].odseki.toReversed()) {
      if (predmet !== null && !mesto.has(predmet)) mesto.set(predmet, mesto.size);
    }
  }
  const ustrezni = predmeti.filter(({ ime, skrit }) => {
    const malo = ime.toLocaleLowerCase('sl');
    return !skrit && malo.includes(iskano) && malo !== iskano;
  });
  return ustrezni
    .sort((a, b) => (mesto.get(a.id) ?? Infinity) - (mesto.get(b.id) ?? Infinity) || a.ime.localeCompare(b.ime, 'sl'))
    .slice(0, najvec);
}
