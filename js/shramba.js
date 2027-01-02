// Shramba v telefonu (IndexedDB). Podatki nikoli ne zapustijo telefona.
//
// Vsaka sprememba je ena transakcija: preberi svežo različico, izračunaj, zapiši razliko. Zato se zapis
// shrani v celoti ali sploh ne, dve odprti okni pa si sprememb ne povozita.

import { Napaka } from './prisotnost.js';
import { novoStanje, razlike } from './stanje.js';

const PRISOTNOSTI = 'prisotnosti'; // vsaka prisotnost je svoj zapis
const OSTALO = 'ostalo'; // en zapis: dejavnosti, predmeti, podatek o kopiji, razveljavitev, števca
const KLJUC = 'stanje';
const CAKAJ_NAJVEC_MS = 8000;

const izid = (zahteva) => new Promise((uspeh, napaka) => {
  zahteva.onsuccess = () => uspeh(zahteva.result);
  zahteva.onerror = () => napaka(zahteva.error);
});

const zakljucek = (tx) => new Promise((uspeh, napaka) => {
  tx.oncomplete = () => uspeh();
  tx.onabort = () => napaka(tx.error ?? new DOMException('Transakcija je prekinjena', 'AbortError'));
});

function odpriBazo(ime) {
  const zahteva = indexedDB.open(ime, 1);
  zahteva.onupgradeneeded = () => {
    zahteva.result.createObjectStore(PRISOTNOSTI, { keyPath: 'id' });
    zahteva.result.createObjectStore(OSTALO);
  };
  return izid(zahteva);
}

async function preberiSurovo(tx) {
  const [ostalo, prisotnosti] = await Promise.all([
    izid(tx.objectStore(OSTALO).get(KLJUC)),
    izid(tx.objectStore(PRISOTNOSTI).getAll()),
  ]);
  return { ...novoStanje(), ...ostalo, prisotnosti };
}

async function preberi(tx) {
  const stanje = await preberiSurovo(tx);
  stanje.prisotnosti.sort((a, b) => a.odseki[0].zacetek - b.odseki[0].zacetek);
  return stanje;
}

function sCasovnoOmejitvijo(obljuba) {
  let ura;
  const potekla = new Promise((_, napaka) => {
    ura = setTimeout(() => napaka(new DOMException('Shramba se ne odzove', 'TimeoutError')), CAKAJ_NAJVEC_MS);
  });
  return Promise.race([obljuba, potekla]).finally(() => clearTimeout(ura));
}

/**
 * Vse, kar je v bazi, brez preverjanja: za reševanje podatkov, kadar se aplikacija ne more zagnati. Uredi jih po času,
 * ker kopijo v drugem vrstnem redu obnovitev zavrne; okvarjene vrstice so na koncu.
 */
export async function resiPodatke(ime = 'delovni-cas') {
  const zacetek = (p) => p.odseki?.[0]?.zacetek ?? Infinity;
  const baza = await sCasovnoOmejitvijo(odpriBazo(ime));
  try {
    const stanje = await sCasovnoOmejitvijo(preberiSurovo(baza.transaction([PRISOTNOSTI, OSTALO], 'readonly')));
    stanje.prisotnosti.sort((a, b) => (zacetek(a) < zacetek(b) ? -1 : Number(zacetek(a) > zacetek(b))));
    return stanje;
  } finally { baza.close(); }
}

/**
 * Vrne { stanje, izvedi(f), osvezi(), poVrsti(opravilo), naSpremembo(poslusalec) }.
 * `izvedi(f)` uveljavi čisto funkcijo stanje → novo stanje (glej stanje.js) in vrne shranjeno stanje.
 * Napake pravil (Napaka) pridejo nespremenjene; če telefon ne more shraniti, je napaka SHRAMBA { vzrok }.
 */
export async function odpriShrambo(ime = 'delovni-cas') {
  let baza = null;
  let stanje = null;
  let vrsta = Promise.resolve();
  const poslusalci = new Set();

  async function povezava() {
    if (!baza) {
      const nova = await odpriBazo(ime);
      nova.onversionchange = () => { nova.close(); if (baza === nova) baza = null; };
      baza = nova;
    }
    return baza;
  }

  /** Telefon povezavo včasih zapre sam. Tedaj jo enkrat odpremo znova, šele nato obupamo. */
  async function vztrajno(f) {
    try {
      return await sCasovnoOmejitvijo(f());
    } catch (prva) {
      if (prva instanceof Napaka) throw prva;
      baza?.close();
      baza = null;
      try {
        return await sCasovnoOmejitvijo(f());
      } catch (druga) {
        if (druga instanceof Napaka) throw druga;
        throw new Napaka('SHRAMBA', { vzrok: druga?.name ?? 'Error' });
      }
    }
  }

  const zaporedno = (f) => {
    const rezultat = vrsta.then(() => vztrajno(f));
    vrsta = rezultat.catch(() => {});
    return rezultat;
  };

  function prevzemi(novo) {
    const spremenjeno = novo.razlicica !== stanje?.razlicica;
    stanje = novo;
    if (spremenjeno) for (const poslusalec of poslusalci) poslusalec(stanje);
    return stanje;
  }

  async function zapisi(f, ukaz) {
    const tx = (await povezava()).transaction([PRISOTNOSTI, OSTALO], 'readwrite', { durability: 'strict' });
    const konec = zakljucek(tx);
    konec.catch(() => {}); // napako javi spodnji await ali izjema, ki je transakcijo prekinila
    try {
      const shranjeno = await izid(tx.objectStore(OSTALO).get(KLJUC));
      const sveze = (shranjeno?.razlicica ?? 0) === stanje.razlicica ? stanje : await preberi(tx);
      if (shranjeno?.ukaz === ukaz) return prevzemi(sveze); // prvi poskus se je vendarle shranil

      const novo = { ...f(sveze), ukaz };
      const { prisotnosti, ...ostalo } = novo;
      const { shrani, odstrani } = razlike(sveze.prisotnosti, prisotnosti);
      for (const p of shrani) tx.objectStore(PRISOTNOSTI).put(p);
      for (const id of odstrani) tx.objectStore(PRISOTNOSTI).delete(id);
      tx.objectStore(OSTALO).put(ostalo, KLJUC);
      await konec;
      kanal?.postMessage(novo.razlicica);
      return prevzemi(novo);
    } catch (e) {
      try { tx.abort(); } catch { /* je že zaključena */ }
      throw e;
    }
  }

  async function osvezi() {
    const tx = (await povezava()).transaction([PRISOTNOSTI, OSTALO], 'readonly');
    const shranjeno = await izid(tx.objectStore(OSTALO).get(KLJUC));
    if (stanje && (shranjeno?.razlicica ?? 0) === stanje.razlicica) return stanje;
    return prevzemi(await preberi(tx));
  }

  const kanal = typeof BroadcastChannel === 'function' ? new BroadcastChannel(ime) : null;
  if (kanal) kanal.onmessage = ({ data }) => { if (data !== stanje?.razlicica) zaporedno(osvezi).catch(() => {}); };

  await zaporedno(osvezi);
  return {
    get stanje() { return stanje; },
    izvedi: (f) => { const ukaz = `${Date.now()}-${Math.random()}`; return zaporedno(() => zapisi(f, ukaz)); },
    osvezi: () => zaporedno(osvezi),
    /** Opravi, ko so shranjeni vsi prejšnji ukazi; tako `stanje` že upošteva dotik tik pred tem in vrstni red ostane. */
    async poVrsti(opravilo) {
      for (let prejsnji = null; prejsnji !== vrsta;) { prejsnji = vrsta; await prejsnji; }
      return opravilo();
    },
    naSpremembo: (poslusalec) => { poslusalci.add(poslusalec); },
  };
}
