// Zaslon »Dan«: časovnica, vsote, ure po dejavnostih in seznam zapisov, ki jih je mogoče popraviti.

import { danOd, izpisDneva, izpisTrajanja, izpisUre, izpisUrMinut, lokalno, premakniDan } from './cas.js';
import { casi, imeDejavnosti, imeOdseka, podrobnosti, zapisov } from './besedila.js';
import { gumb, h, narisi, vprasaj } from './gradniki.js';
import { dodajZapis, urediZapis } from './okno-zapis.js';
import { povzetekDneva, privzetiDan } from './povzetek.js';
import { izbrisiPrisotnost } from './prisotnost.js';

const VRSTE = [['', 'načrtovano'], ['izredno', 'izredno'], ['odmor', 'odmor'], ['prazno', 'nezabeleženo']];
const vrstaZnaka = (o) => (o.vrsta === 'delo' ? (o.izredno ? 'izredno' : '') : o.vrsta);
const delez = (del, celota) => `${celota ? Math.round((100 * del) / celota) : 0}\u00A0%`;

export function zaslonDan(app) {
  let izbran = null; // null: dan odprtega prihoda, sicer današnji

  const trenutni = () => izbran ?? privzetiDan(app.stanje.prisotnosti, app.zdaj(), app.pas());
  const danes = () => danOd(app.zdaj(), app.pas());
  function pokaziDan(dan) {
    izbran = dan === privzetiDan(app.stanje.prisotnosti, app.zdaj(), app.pas()) ? null : dan;
    app.osvezi();
  }

  // ---------------------------------------------------------------- izbira dneva

  const koledar = h('input', { type: 'date', tabindex: -1, 'aria-hidden': 'true', onchange: () => { if (koledar.value && koledar.value <= danes()) pokaziDan(koledar.value); } });
  const datum = gumb('datum', '', () => {
    koledar.value = trenutni();
    koledar.max = danes();
    koledar.showPicker();
  });
  const naprej = gumb('', h('span', { class: 'puscica naprej' }), () => pokaziDan(premakniDan(trenutni(), 1)), { 'aria-label': 'Naslednji dan' });
  const vsebina = h('div');
  document.getElementById('dan').append(
    h('div', { class: 'izbira-dne' },
      gumb('', h('span', { class: 'puscica' }), () => pokaziDan(premakniDan(trenutni(), -1)), { 'aria-label': 'Prejšnji dan' }), datum, naprej, koledar),
    vsebina,
  );

  // ---------------------------------------------------------------- deli pregleda

  function trak(prisotnosti) {
    const od = prisotnosti[0].prihod;
    const zadnja = prisotnosti.at(-1);
    const do_ = zadnja.prihod + zadnja.minut;
    const dolzina = Math.max(do_ - od, 1);
    const mesto = (minuta) => `${(100 * (minuta - od)) / dolzina}%`;
    const korak = 60 * ([1, 2, 3, 4, 6].find((ur) => dolzina / 60 / ur <= 7) ?? 12);

    const odseki = prisotnosti.flatMap((p) => p.odseki).filter((o) => o.minut > 0).map((o) => {
      const e = h('span', { class: `odsek ${vrstaZnaka(o)}` });
      e.style.left = mesto(o.od);
      e.style.width = mesto(od + o.minut);
      return e;
    });
    const ure = [];
    const { pas } = prisotnosti[0];
    for (let m = od + ((60 - lokalno(od, pas).minuta) % 60); m <= do_; m += 60) {
      if ((lokalno(m, pas).ura * 60) % korak !== 0) continue;
      const e = h('span', {}, String(lokalno(m, pas).ura));
      e.style.left = mesto(m);
      ure.push(e);
    }
    return h('figure', { class: 'trak', role: 'img', 'aria-label': `Časovnica od ${casi(od, do_, pas)}; podrobnosti so v seznamu zapisov.` },
      h('div', { class: 'tir' }, odseki), h('div', { class: 'ure' }, ure));
  }

  const legenda = (prisotnosti) => {
    const prisotne = new Set(prisotnosti.flatMap((p) => p.odseki).map(vrstaZnaka));
    return h('ul', { class: 'legenda' }, VRSTE.filter(([vrsta]) => prisotne.has(vrsta)).map(([vrsta, ime]) => h('li', {}, h('i', { class: `znak ${vrsta}` }), ime)));
  };

  function vsote(d) {
    const vrstica = (ime, minut, pripis, razred) => h('tr', { class: razred }, h('th', { scope: 'row' }, ime), h('td', {}, izpisUrMinut(minut)), h('td', {}, pripis));
    return h('table', { class: 'vsote' },
      h('thead', {}, h('tr', {}, h('th', {}), h('th', { scope: 'col' }, 'h:min'), h('th', { scope: 'col' }, 'delež dela'))),
      h('tbody', {},
        vrstica('Prisotnost', d.prisotnost, '', 'glavna'),
        vrstica('Delo', d.delo, ''),
        vrstica('od tega izredno', d.izredno, delez(d.izredno, d.delo), 'podvrsta'),
        d.predam > 0 && vrstica('od tega lahko predam', d.predam, delez(d.predam, d.delo), 'podvrsta'),
        d.odmor > 0 && vrstica('Odmor', d.odmor, ''),
        d.prazno > 0 && vrstica('Nezabeleženo', d.prazno, '')));
  }

  function poDejavnostih(stanje, d) {
    const najvec = d.poDejavnosti[0].minut;
    const del = (minut, razred) => {
      const e = h('i', { class: razred });
      e.style.width = `${(100 * minut) / Math.max(najvec, 1)}%`;
      return e;
    };
    return [h('h2', {}, 'Ure po dejavnostih'), h('table', { class: 'dejavnosti' },
      h('thead', {}, h('tr', {}, ['Dejavnost', 'izredno', 'skupaj', 'delež'].map((ime) => h('th', { scope: 'col' }, ime)))),
      h('tbody', {}, d.poDejavnosti.map((v) => [
        h('tr', {}, h('th', { scope: 'row' }, imeDejavnosti(stanje, v.dejavnost)),
          h('td', {}, v.izredno ? izpisUrMinut(v.izredno) : '–'), h('td', {}, izpisUrMinut(v.minut)), h('td', {}, delez(v.minut, d.delo))),
        h('tr', { class: 'stolpec', 'aria-hidden': 'true' }, h('td', { colspan: 4 }, h('div', {}, v.minut > v.izredno && del(v.minut - v.izredno, ''), v.izredno > 0 && del(v.izredno, 'izredno')))),
      ])))];
  }

  function zapis(stanje, p, o) {
    const naslov = o.tece ? `od ${izpisUre(o.od, p.pas)}` : casi(o.od, o.do, p.pas);
    const opis = podrobnosti(stanje, o);
    return h('li', {}, gumb('zapis', [
      h('i', { class: `znak ${vrstaZnaka(o)}` }),
      h('span', {}, naslov),
      h('span', { class: 'kaj' }, imeOdseka(stanje, o), opis && h('small', {}, opis), o.nepotrjeno && h('small', {}, 'čaka na potrditev')),
      h('span', {}, izpisTrajanja(o.minut)),
    ], () => (o.vrsta === 'prazno' ? dodajZapis(app, trenutni(), { od: o.od, do: o.do }) : urediZapis(app, o.id))));
  }

  function seznam(stanje, d) {
    return [h('h2', {}, 'Zapisi'), d.prisotnosti.map((p) => {
      let dan = d.dan;
      const vrstice = p.odseki.flatMap((o) => {
        const njegov = danOd(o.od, p.pas);
        const noviDan = njegov !== dan;
        dan = njegov;
        return [noviDan && h('li', { class: 'datum-vmes' }, `Po polnoči, ${izpisDneva(njegov)}`), zapis(stanje, p, o)];
      });
      return [
        h('p', { class: 'tiho' }, `Prihod ${izpisUre(p.prihod, p.pas)}, ${p.tece ? 'še traja' : `odhod ${izpisUre(p.odhod, p.pas)}`}`),
        h('ol', { class: 'zapisi' }, vrstice),
        h('div', { class: 'pod-zapisi' }, gumb('besedni', 'Izbriši cel prihod–odhod', () => izbrisiCelo(p))),
      ];
    })];
  }

  async function izbrisiCelo(p) {
    const obdobje = p.tece ? `od ${izpisUre(p.prihod, p.pas)}` : casi(p.prihod, p.odhod, p.pas);
    const zapisi = p.odseki.filter((o) => o.vrsta !== 'prazno');
    if (!await vprasaj({ naslov: 'Izbrišem cel prihod–odhod?', besedilo: `${obdobje}, ${zapisov(zapisi.length)}. Ta čas ne bo več štel v prisotnost.`, da: 'Izbriši' })) return;
    const zdaj = app.zdaj();
    await app.spremeni((s) => ({ prisotnosti: izbrisiPrisotnost(s.prisotnosti, p.id) }), { zdaj, opis: `Izbrisan prihod–odhod ${obdobje}`, dovoljeniIzbrisi: zapisi.map((o) => o.id) });
  }

  // ---------------------------------------------------------------- izris

  function osvezi(stanje, zdaj) {
    const dan = trenutni();
    datum.textContent = izpisDneva(dan);
    naprej.disabled = dan >= danes();
    const { dejavnosti, predmeti } = stanje;
    narisi(vsebina, { d: povzetekDneva(stanje.prisotnosti, dan, zdaj), dejavnosti, predmeti }, ({ d }) => [
      d.prisotnosti.length === 0
        ? h('p', { class: 'uvod' }, 'Ta dan ni zapisov.')
        : [trak(d.prisotnosti), legenda(d.prisotnosti), vsote(d), d.poDejavnosti.length > 0 && poDejavnostih(stanje, d), seznam(stanje, d)],
      gumb('tipka nizka sredinska polna', 'Dodaj zapis', () => dodajZapis(app, trenutni())),
    ]);
  }
  return { osvezi, naPrivzetiDan: () => { izbran = null; } };
}
