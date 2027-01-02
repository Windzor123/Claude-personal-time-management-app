// Zaslon »Dan«: časovnica, vsote, ure po dejavnostih in seznam zapisov, ki jih je mogoče popraviti.

import { danOd, izpisDneva, izpisTrajanja, izpisUre, izpisUrMinut, lokalno, premakniDan } from './cas.js';
import { casi, imeDejavnosti, imeOdseka, opisSpremembe, podrobnosti, zVeliko, zapisov } from './besedila.js';
import { gumb, h, narisi, vprasaj } from './gradniki.js';
import { dodajZapis, odpriZapis } from './okno-zapis.js';
import { danPrisotnosti, povzetekDneva, privzetiDan } from './povzetek.js';
import { caka, izbrisiPrisotnost } from './prisotnost.js';
import { lahkoRazveljavi } from './stanje.js';

const VRSTE = [['', 'načrtovano'], ['izredno', 'izredno'], ['odmor', 'odmor'], ['prazno', 'nezabeleženo']];
const vrstaZnaka = (o) => (o.vrsta === 'delo' ? (o.izredno ? 'izredno' : '') : o.vrsta);
const delez = (del, celota) => `${celota ? Math.round((100 * del) / celota) : 0}\u00A0%`;

export function zaslonDan(app) {
  let izbran = null; // null: privzeti dan, ki se ob polnoči zamenja sam
  let obVstopu; // različica stanja, ko se je zavihek odprl; »Razveljavi« ponudimo samo za poznejše spremembe
  let prikazano = null; // zadnji izris: { dan, razlicica, prisotnosti: id-ji }

  const privzeti = () => privzetiDan(app.stanje.prisotnosti, app.zdaj(), app.pas());
  const trenutni = () => izbran ?? privzeti();
  const danes = () => danOd(app.zdaj(), app.pas());
  const izberiDan = (dan) => { izbran = dan === privzeti() ? null : dan; };
  const pokaziDan = (dan) => { izberiDan(dan); app.osvezi(); };

  /** Popravek lahko zamenja privzeti dan, zaslon pa ostane na istem; če so prikazani zapisi prešli na drug dan, gre z njimi. */
  function ostaniNaDnevu({ prisotnosti, razlicica }) {
    if (!prikazano || prikazano.razlicica === razlicica) return;
    const dnevi = prisotnosti.filter((p) => prikazano.prisotnosti.includes(p.id)).map(danPrisotnosti);
    izberiDan(dnevi.length === 0 || dnevi.includes(prikazano.dan) ? prikazano.dan : dnevi[0]);
  }

  /** Odpre okno zapisa in po shranitvi pokaže dan, h kateremu zapis spada; pri nočni izmeni to ni nujno njegov datum. */
  const sledi = (odpri) => async () => {
    const zacetek = await odpri();
    const p = app.stanje.prisotnosti.find(({ odseki }) => odseki.some((o) => o.zacetek === zacetek));
    if (p) pokaziDan(danPrisotnosti(p));
  };

  // ---------------------------------------------------------------- izbira dneva

  const koledar = h('input', { type: 'date', tabindex: -1, 'aria-hidden': 'true', onchange: () => { if (koledar.value && koledar.value <= danes()) pokaziDan(koledar.value); } });
  const datum = gumb('datum', '', () => {
    koledar.value = trenutni();
    koledar.max = danes();
    koledar.showPicker();
  });
  const puscica = (ime, razred, n) => gumb('', h('span', { class: `puscica ${razred}` }), () => pokaziDan(premakniDan(trenutni(), n)), { 'aria-label': ime, 'data-ponavljaj': true });
  const naprej = puscica('Naslednji dan', 'naprej', 1);
  const vsebina = h('div');
  const naDnu = h('div', { class: 'na-dnu', role: 'status' });
  document.getElementById('dan').append(h('div', { class: 'izbira-dne' }, puscica('Prejšnji dan', '', -1), datum, naprej, koledar), vsebina, naDnu);

  // ---------------------------------------------------------------- deli pregleda

  function trak(prisotnosti) {
    const od = prisotnosti[0].prihod;
    const zadnja = prisotnosti.at(-1);
    const do_ = zadnja.prihod + zadnja.minut;
    const dolzina = Math.max(do_ - od, 1);
    const mesto = (minuta) => `${(100 * (minuta - od)) / dolzina}%`;
    const korak = 60 * ([1, 2, 3, 4, 6].find((ur) => dolzina / 60 / ur <= 7) ?? 12);

    const odseki = prisotnosti.flatMap((p) => p.odseki).filter((o) => o.minut > 0).map((o) => {
      const e = h('span', { class: `odsek ${vrstaZnaka(o)} ${o.minut < dolzina / 100 ? 'kratek' : ''}` });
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
    return h('figure', { class: 'trak', role: 'img', 'aria-label': `Časovnica od ${izpisUre(od, pas)} do ${izpisUre(do_, pas)}; podrobnosti so v seznamu zapisov.` },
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

  function zapis(stanje, cakajo, p, o) {
    const opis = podrobnosti(stanje, o);
    return h('li', {}, gumb('zapis', [
      h('i', { class: `znak ${vrstaZnaka(o)}` }),
      h('span', {}, casi(o.od, o.tece ? null : o.do, p.pas)),
      h('span', { class: 'kaj' }, imeOdseka(stanje, o), opis && h('small', {}, opis), cakajo.includes(o.id) && h('small', {}, 'čaka na potrditev')),
      h('span', {}, izpisTrajanja(o.minut)),
    ], sledi(() => (o.vrsta === 'prazno' ? dodajZapis(app, trenutni(), o) : odpriZapis(app, o.id)))));
  }

  function seznam(stanje, cakajo, d) {
    return [h('h2', {}, 'Zapisi'), d.prisotnosti.map((p) => {
      let dan = d.dan;
      const vrstice = p.odseki.flatMap((o) => {
        const njegov = danOd(o.od, p.pas);
        const noviDan = njegov !== dan;
        dan = njegov;
        return [noviDan && h('li', { class: 'datum-vmes' }, `Po polnoči, ${izpisDneva(njegov)}`), zapis(stanje, cakajo, p, o)];
      });
      return [
        h('p', { class: 'tiho' }, `Prihod ${izpisUre(p.prihod, p.pas)}, ${p.tece ? 'odhoda še ni' : `odhod ${izpisUre(p.odhod, p.pas)}`}`),
        h('ol', { class: 'zapisi' }, vrstice),
        h('div', { class: 'pod-zapisi' }, gumb('besedni', 'Izbriši cel prihod–odhod', () => izbrisiCelo(p))),
      ];
    })];
  }

  async function izbrisiCelo(p) {
    const obdobje = casi(p.prihod, p.odhod, p.pas);
    const zapisi = p.odseki.filter((o) => o.vrsta !== 'prazno');
    const besedilo = `${obdobje}, ${zapisov(zapisi.length)}. Ta čas ne bo več štel v prisotnost${p.tece ? ', beleženje pa se bo ustavilo' : ''}.`;
    if (!await vprasaj({ naslov: 'Izbrišem cel prihod–odhod?', besedilo: zVeliko(besedilo), da: 'Izbriši' })) return;
    await app.spremeni((s) => ({ prisotnosti: izbrisiPrisotnost(s.prisotnosti, p.id) }), `Izbrisan prihod–odhod ${obdobje}`, zapisi.map((o) => o.id));
  }

  // ---------------------------------------------------------------- izris

  function osvezi(stanje, zdaj) {
    ostaniNaDnevu(stanje);
    const dan = trenutni();
    datum.textContent = izpisDneva(dan);
    naprej.disabled = dan >= danes();
    const { dejavnosti, predmeti, razlicica } = stanje;
    const povzetek = povzetekDneva(stanje.prisotnosti, dan, zdaj);
    prikazano = { dan, razlicica, prisotnosti: povzetek.prisotnosti.map((p) => p.id) };
    const vsiCakajo = povzetek.prisotnosti.flatMap((p) => p.odseki).map((o) => o.id).filter((id) => caka(stanje.prisotnosti, id, zdaj));
    narisi(vsebina, { d: povzetek, cakajo: vsiCakajo, dejavnosti, predmeti }, ({ d, cakajo }) => [
      d.prisotnosti.length === 0
        ? h('p', { class: 'uvod' }, 'Ta dan ni zapisov.')
        : [trak(d.prisotnosti), legenda(d.prisotnosti), vsote(d), d.poDejavnosti.length > 0 && poDejavnostih(stanje, d), seznam(stanje, cakajo, d)],
      gumb('tipka nizka sredinska polna', 'Dodaj zapis', sledi(() => dodajZapis(app, trenutni()))),
    ]);
    narisi(naDnu, stanje.razlicica !== obVstopu && lahkoRazveljavi(stanje, zdaj) && stanje.razveljavi, (r) => r && h('div', { class: 'sprememba' },
      h('p', {}, opisSpremembe(r)), gumb('besedni', r.ponovi ? 'Ponovi' : 'Razveljavi', () => app.razveljavi())));
  }
  return { osvezi, odpri: () => { izbran = null; prikazano = null; obVstopu = app.stanje.razlicica; } };
}
