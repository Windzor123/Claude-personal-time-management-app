// Varnostna kopija: ena datoteka JSON z vsemi podatki.
// Ob uvozu preverimo vse, preden se shranjenih podatkov karkoli dotakne.

import { Napaka, preveri } from './prisotnost.js';

const APLIKACIJA = 'delovni-cas';
const OBLIKA = 1;

export function izdelajKopijo({ prisotnosti, dejavnosti, predmeti }, ms) {
  return JSON.stringify({
    aplikacija: APLIKACIJA,
    oblika: OBLIKA,
    izdelana: new Date(ms).toISOString(),
    prisotnosti,
    dejavnosti,
    predmeti,
  });
}

// Prenesemo samo polja, ki jih poznamo.
const samoOdsek = ({ id, zacetek, vrsta, dejavnost, izredno, predam, predmet, opomba, nepotrjeno }) => ({
  id, zacetek, vrsta, dejavnost, izredno, predam, predmet, opomba, ...(nepotrjeno === undefined ? {} : { nepotrjeno }),
});
const samoPrisotnost = ({ id, pas, konec, potrjeno, odseki }) => ({ id, pas, konec, potrjeno, odseki: odseki.map(samoOdsek) });

function zahtevaj(pogoj, razlog) {
  if (!pogoj) throw new Napaka('KOPIJA_POKVARJENA', { razlog });
}

function preveriSifrant(seznam, kaj, jeId, skritost) {
  zahtevaj(new Set(seznam.map((x) => x.id)).size === seznam.length, `${kaj}: podvojen id`);
  for (const x of seznam) {
    zahtevaj(jeId(x.id), `${kaj}: napačen id`);
    zahtevaj(typeof x.ime === 'string' && x.ime.trim() !== '', `${kaj}: manjka ime`);
    zahtevaj(typeof x[skritost] === 'boolean', `${kaj}: napačna vidnost`);
  }
}

export function preberiKopijo(besedilo) {
  let kopija;
  try {
    kopija = JSON.parse(besedilo.replace(/^\uFEFF/, ''));
  } catch {
    throw new Napaka('KOPIJA_NEBERLJIVA');
  }
  if (kopija?.aplikacija !== APLIKACIJA) throw new Napaka('KOPIJA_TUJA');
  if (Number.isInteger(kopija.oblika) && kopija.oblika > OBLIKA) throw new Napaka('KOPIJA_NOVEJSA');
  zahtevaj(kopija.oblika === OBLIKA, 'neznana oblika');

  try {
    const dejavnosti = kopija.dejavnosti.map(({ id, ime, skrita }) => ({ id, ime, skrita }));
    const predmeti = kopija.predmeti.map(({ id, ime, skrit }) => ({ id, ime, skrit }));
    const prisotnosti = kopija.prisotnosti.map(samoPrisotnost);
    preveriSifrant(dejavnosti, 'dejavnost', (id) => typeof id === 'string' && id !== '', 'skrita');
    preveriSifrant(predmeti, 'projekt ali stroj', (id) => Number.isInteger(id) && id > 0, 'skrit');
    preveri(prisotnosti);

    const znaneDejavnosti = new Set(dejavnosti.map((d) => d.id));
    const znaniPredmeti = new Set(predmeti.map((p) => p.id));
    for (const o of prisotnosti.flatMap((p) => p.odseki)) {
      zahtevaj(o.dejavnost === null || znaneDejavnosti.has(o.dejavnost), 'zapis z neznano dejavnostjo');
      zahtevaj(o.predmet === null || znaniPredmeti.has(o.predmet), 'zapis z neznanim projektom ali strojem');
    }
    return {
      prisotnosti, dejavnosti, predmeti,
      izdelana: Number.isNaN(Date.parse(kopija.izdelana)) ? null : kopija.izdelana,
    };
  } catch (e) {
    if (e instanceof Napaka && e.koda === 'KOPIJA_POKVARJENA') throw e;
    throw new Napaka('KOPIJA_POKVARJENA', { razlog: e instanceof Napaka ? e.podatki.razlog : 'nepričakovana zgradba' });
  }
}
