// Zaslon »Kopija«: varnostna kopija v datoteko in obnovitev iz nje.

import { danOd, izpisDatuma, izpisUre, lokalno, minutaZdaj } from './cas.js';
import { opisNapake, zapisov } from './besedila.js';
import { gumb, h, narisi, sporoci, vprasaj } from './gradniki.js';
import { izdelajKopijo, preberiKopijo } from './kopija.js';
import { potrdiKopijo, uvozi } from './stanje.js';
import { naIPhonu, prenesi, zIkone } from './telefon.js';

// Deljenje na Androidu sprejme .txt, .json pa ne, zato je kopija besedilna datoteka.
const VRSTA = 'text/plain';

const dvomestno = (n) => String(n).padStart(2, '0');

export function zaslonKopija(app) {
  const koren = document.getElementById('kopija');
  let caka = null; // ponujena kopija, za katero še ne vemo, ali je res shranjena
  let telefon = {}; // trajna shramba, način zagona, različica

  function pripravi() {
    const { stanje } = app;
    const ms = Date.now();
    const k = lokalno(minutaZdaj(ms), app.pas());
    return {
      ime: `delovni-cas-kopija-${k.leto}-${dvomestno(k.mesec)}-${dvomestno(k.dan)}-${dvomestno(k.ura)}${dvomestno(k.minuta)}.txt`,
      besedilo: izdelajKopijo(stanje, ms),
      ob: minutaZdaj(ms),
      sprememb: stanje.sprememb,
    };
  }
  const potrdi = ({ ob, sprememb }) => { caka = null; return app.izvedi((s) => potrdiKopijo(s, { ob, sprememb })); };
  const cakajPotrditev = (kopija) => { caka = kopija; app.osvezi(); };

  async function shrani() {
    const kopija = pripravi();
    if (window.showSaveFilePicker) {
      try {
        const datoteka = await window.showSaveFilePicker({ suggestedName: kopija.ime, types: [{ description: 'Varnostna kopija', accept: { [VRSTA]: ['.txt'] } }] });
        const tok = await datoteka.createWritable();
        await tok.write(kopija.besedilo);
        await tok.close();
        const zapisano = await datoteka.getFile().then((f) => f.text()).catch(() => null);
        if (zapisano === kopija.besedilo) await potrdi(kopija); else cakajPotrditev({ ...kopija, ime: datoteka.name });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // uporabnik je izbiro zaprl
      }
    }
    prenesi(kopija.ime, kopija.besedilo);
    cakajPotrditev(kopija);
  }

  async function deli() {
    const kopija = pripravi();
    cakajPotrditev(kopija); // obljuba deljenja se na Androidu včasih ne izteče, zato vprašanja ne vežemo nanjo
    try {
      await navigator.share({ files: [new File([kopija.besedilo], kopija.ime, { type: VRSTA })] });
    } catch (e) {
      caka = null;
      app.osvezi();
      if (e.name !== 'AbortError') sporoci('Deljenje ni uspelo', 'Uporabi gumb »Shrani kopijo«.');
    }
  }
  const lahkoDeli = Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: VRSTA })] }));

  const obseg = ({ prisotnosti }) => {
    const stevilo = prisotnosti.flatMap((p) => p.odseki).filter((o) => o.vrsta !== 'prazno').length;
    if (!stevilo) return 'brez zapisov';
    const [prvi, zadnji] = [prisotnosti[0], prisotnosti.at(-1)].map((p) => izpisDatuma(danOd(p.odseki[0].zacetek, p.pas)));
    return `${zapisov(stevilo)}, ${prvi === zadnji ? prvi : `od ${prvi} do ${zadnji}`}`;
  };
  const kdaj = (minuta) => `${izpisDatuma(danOd(minuta, app.pas()))} ob ${izpisUre(minuta, app.pas())}`;

  async function obnovi(datoteka) {
    let kopija;
    try {
      kopija = preberiKopijo(await datoteka.text());
    } catch (e) {
      await sporoci('Obnovitev ni mogoča', opisNapake(e.koda ? e : { koda: 'KOPIJA_NEBERLJIVA' }));
      return;
    }
    const { prisotnosti } = app.stanje;
    const izdelana = kopija.izdelana && minutaZdaj(Date.parse(kopija.izdelana));
    const novejsi = prisotnosti.length > 0 && izdelana && prisotnosti.at(-1).odseki.at(-1).zacetek > izdelana;
    const da = await vprasaj({
      naslov: 'Zamenjam vse podatke?',
      besedilo: [
        `V telefonu: ${obseg(app.stanje)}.`,
        `V kopiji: ${obseg(kopija)}${izdelana ? `; narejena ${kdaj(izdelana)}` : ''}.`,
        novejsi && 'V telefonu so zapisi, novejši od te kopije. Z zamenjavo jih izgubiš.',
        prisotnosti.length > 0 && 'Zamenjavo lahko razveljaviš na zaslonu Zdaj, vendar samo do naslednje spremembe in največ eno uro.',
      ].filter(Boolean),
      da: 'Zamenjaj',
    });
    if (!da) return;
    const zdaj = app.zdaj();
    if (await app.izvedi((s) => uvozi(s, kopija, zdaj))) await sporoci('Podatki so obnovljeni', `V telefonu: ${obseg(app.stanje)}.`);
  }

  async function poizvedi() {
    const predpomnilniki = window.caches ? await caches.keys() : [];
    telefon = {
      trajno: Boolean(await navigator.storage?.persisted?.()),
      zIkone: zIkone(),
      razlicica: predpomnilniki.filter((ime) => ime.startsWith('delovni-cas-')).map((ime) => ime.slice('delovni-cas-'.length)).join(', ') || 'brez predpomnilnika',
    };
    app.osvezi();
  }

  const izborDatoteke = h('input', {
    type: 'file', class: 'skrito', accept: '.txt,.json,text/plain,application/json,application/octet-stream',
    onchange: async () => { const [datoteka] = izborDatoteke.files; if (datoteka) await obnovi(datoteka); izborDatoteke.value = ''; },
  });

  function osvezi(stanje) {
    const { kopija } = stanje;
    const model = {
      stanjeKopije: !kopija ? 'Varnostne kopije še ni.'
        : kopija.sprememb === stanje.sprememb ? `Zadnja kopija: ${kdaj(kopija.ob)}. Vsebuje vse zapise.`
          : `Zadnja kopija: ${kdaj(kopija.ob)}. Poznejših sprememb v njej ni.`,
      caka: caka?.ime, obseg: obseg(stanje), telefon,
    };
    narisi(koren, model, (m) => [
      h('h1', {}, 'Varnostna kopija'),
      h('p', {}, m.stanjeKopije),
      m.caka
        ? h('div', { class: 'poudarek' }, h('p', {}, `Je datoteka ${m.caka} res shranjena?`), h('div', { class: 'vrsta' },
          gumb('tipka nizka sredinska', 'Ne', () => cakajPotrditev(null)), gumb('tipka nizka glavna', 'Da, shranjena je', () => potrdi(caka))))
        : [
          !(naIPhonu && lahkoDeli) && gumb('tipka glavna polna', 'Shrani kopijo', shrani),
          lahkoDeli && gumb(`tipka polna sredinska ${naIPhonu ? 'glavna' : ''}`, naIPhonu ? 'Shrani kopijo' : 'Deli kopijo', deli),
        ],
      h('p', { class: 'tiho' }, 'Kopija naj bo zunaj telefona, na primer v oblaku ali na računalniku. Vsebuje vse zapise in ni šifrirana.'),
      h('h2', {}, 'Obnovitev'),
      h('p', { class: 'tiho' }, 'Obnovitev zamenja vse podatke v aplikaciji s tistimi iz datoteke.'),
      h('label', { class: 'tipka sredinska polna izbor-datoteke' }, 'Obnovi iz kopije', izborDatoteke),
      h('h2', {}, 'V tem telefonu'),
      h('dl', { class: 'podatki' }, [
        ['Podatki', m.obseg],
        ['Trajna shramba', m.telefon.trajno ? 'da' : 'ne'],
        ['Odprta z ikone', m.telefon.zIkone ? 'da' : 'ne'],
        ['Različica', m.telefon.razlicica ?? ''],
      ].map(([ime, vrednost]) => [h('dt', {}, ime), h('dd', {}, vrednost)])),
      m.telefon.trajno === false && h('p', {}, `Brez trajne shrambe lahko telefon ob pomanjkanju prostora podatke izbriše.${m.telefon.zIkone ? '' : ' Aplikacijo namesti in jo odpiraj z ikone.'} Kopijo naredi vsaj enkrat na teden.`),
      h('p', { class: 'tiho' }, naIPhonu
        ? 'Če aplikacijo odstraniš z začetnega zaslona, izgubiš vse zapise. Pred tem naredi kopijo.'
        : 'Če v Chromu izbrišeš podatke brskanja (»Delete browsing data«) ali v nastavitvah telefona podatke aplikacije Chrome, izgubiš vse zapise. Pred tem naredi kopijo.'),
    ]);
  }
  return { osvezi, poizvedi };
}
