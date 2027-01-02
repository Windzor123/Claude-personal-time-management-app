// Zagon aplikacije in skupna opravila zaslonov: shranjevanje z vprašanji, zavihki, osveževanje, nova različica.

import { minutaZdaj, pasNaprave } from './cas.js';
import { opisNapake, opisZapisa } from './besedila.js';
import { gumb, h, prezriDvojneDotike, sporoci, vprasaj } from './gradniki.js';
import { izdelajKopijo } from './kopija.js';
import { odpriShrambo, resiPodatke } from './shramba.js';
import { opozoriloKopije, razveljavi, uveljavi } from './stanje.js';
import { prenesi } from './telefon.js';
import { zaslonDan } from './zaslon-dan.js';
import { zaslonKopija } from './zaslon-kopija.js';
import { zaslonZdaj } from './zaslon-zdaj.js';

const POSODOBITEV_NA_MS = 6 * 3600_000;

async function zazeni() {
  const shramba = await odpriShrambo();
  let zasloni = null;

  const app = {
    get stanje() { return shramba.stanje; },
    zdaj: () => minutaZdaj(),
    pas: pasNaprave,
    novaRazlicica: null,
    poVrsti: (opravilo) => shramba.poVrsti(opravilo),

    /** Shrani novo stanje `f(stanje)`; ob napaki jo pojasni in vrne false. */
    async izvedi(f) {
      try {
        await shramba.izvedi(f);
        return true;
      } catch (e) {
        if (e.koda === 'POTRDI_IZBRIS') throw e;
        await sporoci('Sprememba ni shranjena', opisNapake(e, pasNaprave()));
        return false;
      }
    },

    /**
     * Sprememba zapisov: `f(stanje, zdaj)` vrne spremenjene dele, `opis` pove, kaj se je zgodilo (glej `uveljavi`).
     * Če bi izbrisala še kak drug zapis, ga imenuje in počaka na potrditev.
     */
    async spremeni(f, opis, dovoljeniIzbrisi = []) {
      const zdaj = app.zdaj();
      try {
        return await app.izvedi((s) => uveljavi(s, (x) => f(x, zdaj), { zdaj, opis, dovoljeniIzbrisi }));
      } catch ({ podatki: { izbrisani, stanje } }) {
        const idji = izbrisani.map((z) => z.odsek.id);
        const da = await vprasaj({ naslov: 'S tem izbrišeš tudi:', besedilo: idji.map((id) => opisZapisa(stanje, id, zdaj)), da: 'Izbriši in shrani' });
        return da && app.spremeni(f, opis, [...dovoljeniIzbrisi, ...idji]);
      }
    },

    razveljavi() {
      const zdaj = app.zdaj();
      return app.izvedi((s) => razveljavi(s, zdaj));
    },

    /** Kliče se samo ob dotiku: gesta nazaj tako iz vsakega zavihka pelje na »Zdaj« in od tam iz aplikacije. */
    pokazi(zavihek) {
      const prejsnji = trenutniZavihek();
      if (zavihek === prejsnji) { document.querySelector('main').scrollTo({ top: 0 }); return; }
      if (zavihek === 'zdaj') { history.back(); return; }
      history[prejsnji === 'zdaj' ? 'pushState' : 'replaceState']({ zavihek }, '');
      preklopiZavihek();
    },

    posodobi() { app.novaRazlicica?.postMessage('prevzemi'); },
    osvezi,
  };

  const trenutniZavihek = () => history.state?.zavihek ?? 'zdaj';

  function preklopiZavihek() {
    const zavihek = trenutniZavihek();
    for (const zaslon of document.querySelectorAll('.zaslon')) zaslon.hidden = zaslon.id !== zavihek;
    for (const gumb of document.querySelectorAll('.zavihki button')) {
      if (gumb.dataset.zavihek === zavihek) gumb.setAttribute('aria-current', 'page'); else gumb.removeAttribute('aria-current');
    }
    document.querySelector('main').scrollTo({ top: 0 });
    if (zavihek === 'dan') zasloni.dan.odpri();
    if (zavihek === 'kopija') zasloni.kopija.poizvedi();
    osvezi();
  }

  function osvezi() {
    const { stanje } = shramba;
    const zdaj = app.zdaj();
    const zavihek = trenutniZavihek();
    if (zavihek === 'zdaj') zasloni.zdaj(stanje, zdaj);
    if (zavihek === 'dan') zasloni.dan.osvezi(stanje, zdaj);
    if (zavihek === 'kopija') zasloni.kopija.osvezi(stanje);
    document.querySelector('[data-zavihek="kopija"]').classList.toggle('pika', opozoriloKopije(stanje, zdaj) !== null);
  }

  zasloni = { zdaj: zaslonZdaj(app), dan: zaslonDan(app), kopija: zaslonKopija(app) };
  shramba.naSpremembo(osvezi);
  for (const gumb of document.querySelectorAll('.zavihki button')) gumb.addEventListener('click', () => app.pokazi(gumb.dataset.zavihek));
  addEventListener('popstate', preklopiZavihek);
  preklopiZavihek();
  prezriDvojneDotike();

  // Trajanje se vedno računa iz shranjenega začetka; osvežujemo samo prikaz, in to ne med dotikom.
  let dotik = false;
  addEventListener('pointerdown', () => { dotik = true; }, true);
  for (const konec of ['pointerup', 'pointercancel']) addEventListener(konec, () => { setTimeout(() => { dotik = false; }, 50); }, true);
  (function vsakoMinuto() {
    if (!dotik) osvezi();
    setTimeout(vsakoMinuto, dotik ? 300 : 60_000 - (Date.now() % 60_000) + 20);
  }());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    osvezi();
    shramba.osvezi().catch(() => {});
  });

  navigator.storage?.persist?.().catch(() => {});
  spremljajRazlicico(app).catch(() => {}); // aplikacija deluje tudi brez predpomnilnika
}

/** Nova različica se prenese v ozadju in počaka; prevzame jo dotik »Posodobi« ali naslednji zagon. */
async function spremljajRazlicico(app) {
  if (!navigator.serviceWorker) return;
  const registracija = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const javi = () => {
    app.novaRazlicica = navigator.serviceWorker.controller ? registracija.waiting : null;
    app.osvezi();
  };
  registracija.addEventListener('updatefound', () => registracija.installing?.addEventListener('statechange', javi));
  javi();

  let zamenjava = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (zamenjava) location.reload(); zamenjava = true; });

  let preverjeno = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - preverjeno < POSODOBITEV_NA_MS) return;
    preverjeno = Date.now();
    registracija.update().catch(() => {}); // brez povezave pač ne
  });
}

addEventListener('unhandledrejection', ({ reason }) => { sporoci(reason?.koda ? 'To ni mogoče' : 'Napaka v aplikaciji', opisNapake(reason, pasNaprave())); });

async function shraniReseno() {
  let stanje;
  try { stanje = await resiPodatke(); } catch { await sporoci('Podatkov ni mogoče prebrati', 'Znova zaženi telefon in poskusi še enkrat.'); return; }
  prenesi('delovni-cas-reseni-podatki.txt', izdelajKopijo(stanje, Date.now()));
}

zazeni().catch((e) => {
  document.querySelector('.zavihki').hidden = true;
  document.querySelector('main').replaceChildren(h('div', { class: 'zaslon', id: 'napaka' },
    h('h1', {}, 'Aplikacije ni mogoče zagnati'),
    h('p', {}, e.koda === 'SHRAMBA' ? `Shranjenih podatkov ni mogoče prebrati (${e.podatki.vzrok}).` : opisNapake(e, pasNaprave())),
    h('p', {}, 'Zapri aplikacijo in jo znova odpri. Če ne pomaga, znova zaženi telefon. Aplikacije ne odstranjuj in podatkov brskalnika ne briši, ker bi izgubil zapise.'),
    gumb('tipka glavna polna', 'Shrani podatke v datoteko', shraniReseno)));
});
