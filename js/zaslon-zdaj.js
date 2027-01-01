// Zaslon »Zdaj«: kaj teče, popravki tekočega zapisa in ploščice za preklop z enim dotikom.

import { danOd, izpisDneva, izpisTrajanja, izpisUre } from './cas.js';
import { casi, dnevov, imeDejavnosti, imeOdseka, imePredmeta } from './besedila.js';
import { gumb, h, narisi, stikalo } from './gradniki.js';
import { drzi, koncalSemPrej, odselSem, vmesDrugoDelo, vprasajOKoncanem, zacelSemPrej } from './okna.js';
import { urediZapis } from './okno-zapis.js';
import { danPrisotnosti, nadaljuj, povzetekDneva } from './povzetek.js';
import { konecDela, preklopi, razdeli, tekoci, uredi, vprasanje } from './prisotnost.js';
import { lahkoRazveljavi, opozoriloKopije } from './stanje.js';
import { naIPhonu, zIkone } from './telefon.js';

const KONCAL_PREJ_NAJVEC = 720; // 12 ur po odhodu; starejše odhode popravi na zaslonu Dan

export function zaslonZdaj(app) {
  const el = (id) => document.getElementById(id);
  let vklopIzrednega = null; // različica stanja takoj po vklopu; dokler velja, ponudimo »Šele od zdaj«

  // ---------------------------------------------------------------- dejanja

  function zacni(novo) {
    const zdaj = app.zdaj();
    const pas = app.pas();
    app.spremeni((s) => ({ prisotnosti: preklopi(s.prisotnosti, novo, zdaj, pas) }), { zdaj, opis: `${imeOdseka(app.stanje, novo)} od ${izpisUre(zdaj, pas)}` });
  }

  /** Ploščica, ki že teče, ne naredi novega zapisa, ampak odpre podrobnosti tekočega. */
  function dotikPloscice(novo) {
    const t = tekoci(app.stanje.prisotnosti);
    const zeTece = t && t.vrsta === novo.vrsta && (novo.vrsta === 'odmor' || t.dejavnost === novo.dejavnost);
    if (zeTece) urediZapis(app, t.id); else zacni(novo);
  }

  async function preklopiOznako(oznaka, napisi) {
    const t = tekoci(app.stanje.prisotnosti);
    const zdaj = app.zdaj();
    const nova = !t[oznaka];
    const shranjeno = await app.spremeni((s) => ({ prisotnosti: uredi(s.prisotnosti, t.id, { lastnosti: { [oznaka]: nova } }, zdaj) }), {
      zdaj, opis: nova ? `${napisi[0]} od ${izpisUre(t.zacetek, app.pas())}` : napisi[1],
    });
    vklopIzrednega = shranjeno && oznaka === 'izredno' && nova && t.zacetek < zdaj ? app.stanje.razlicica : null;
    app.osvezi();
  }

  /** Delo je postalo izredno šele zdaj: prejšnji del ostane načrtovan. */
  function seleOdZdaj() {
    const t = tekoci(app.stanje.prisotnosti);
    const zdaj = app.zdaj();
    app.spremeni((s) => ({
      prisotnosti: uredi(razdeli(s.prisotnosti, t.id, zdaj, zdaj), t.id, { lastnosti: { izredno: false } }, zdaj),
    }), { zdaj, opis: `Izredno od ${izpisUre(zdaj, app.pas())}` });
  }

  el('odmor').addEventListener('click', () => dotikPloscice({ vrsta: 'odmor' }));
  el('konec-dela').addEventListener('click', () => {
    const zdaj = app.zdaj();
    app.spremeni((s) => ({ prisotnosti: konecDela(s.prisotnosti, zdaj) }), { zdaj, opis: `Konec dela ob ${izpisUre(zdaj, app.pas())}` });
  });
  el('sele-od-zdaj').addEventListener('click', seleOdZdaj);
  el('razveljavi').addEventListener('click', () => app.razveljavi());

  // ---------------------------------------------------------------- izris

  function narisiSporocilo(stanje, zdaj) {
    const r = lahkoRazveljavi(stanje, zdaj) ? stanje.razveljavi : null;
    el('sporocilo').textContent = r ? `${r.ponovi ? 'Razveljavljeno: ' : ''}${r.opis}` : izpisDneva(danOd(zdaj, app.pas()));
    el('razveljavi').hidden = !r;
    el('razveljavi').textContent = r?.ponovi ? 'Ponovi' : 'Razveljavi';
    el('sele-od-zdaj').hidden = vklopIzrednega !== stanje.razlicica;
  }

  /** '10:05' ali '22:00 (31. 12.)', kadar začetek ni na današnji datum */
  function uraZDatumom(minuta, zdaj, pas) {
    const dan = danOd(minuta, pas);
    const [, mesec, d] = dan.split('-').map(Number);
    return dan === danOd(zdaj, pas) ? izpisUre(minuta, pas) : `${izpisUre(minuta, pas)} (${d}. ${mesec}.)`;
  }

  function narisiTekocega(stanje, zdaj) {
    const t = tekoci(stanje.prisotnosti);
    const p = stanje.prisotnosti.at(-1);
    if (!t) return narisiProsto(stanje, zdaj, p);
    const v = vprasanje(stanje.prisotnosti, zdaj);
    const model = {
      id: t.id, vrsta: t.vrsta, ime: imeOdseka(stanje, t), cas: `${izpisTrajanja(Math.max(0, zdaj - t.zacetek))}, od ${uraZDatumom(t.zacetek, zdaj, p.pas)}`,
      izredno: t.izredno, predam: t.predam, podrobnosti: [imePredmeta(stanje, t.predmet), t.opomba].filter(Boolean).join(', '),
      vprasanje: v?.vrsta === 'tece' && (v.razlog === 'dotik'
        ? `Brez dotika že ${izpisTrajanja(zdaj - Math.max(p.potrjeno, t.zacetek))}. Ali zapis še drži?`
        : `Od prihoda že ${izpisTrajanja(zdaj - p.odseki[0].zacetek)}. Ali zapis še drži?`),
    };
    narisi(el('tekoci'), model, (m) => [
      h('h1', {}, m.ime),
      m.vprasanje
        ? [h('p', { class: 'cas' }, m.cas), h('p', {}, m.vprasanje), h('div', { class: 'vrsta' },
          gumb('tipka nizka sredinska', 'Drži', () => drzi(app, m.id)),
          gumb('tipka nizka sredinska', 'Odšel sem ob …', () => odselSem(app, m.id)),
          gumb('tipka nizka sredinska', 'Vmes drugo delo', () => vmesDrugoDelo(app, m.id)))]
        : [h('div', { class: 's-popravkom' }, h('p', { class: 'cas' }, m.cas), gumb('tipka nizka', 'Začel sem prej', () => zacelSemPrej(app, m.id))),
          gumb('podrobnosti', h('span', {}, m.podrobnosti || (m.vrsta === 'odmor' ? 'Dodaj opombo' : 'Dodaj projekt, stroj ali opombo')), () => urediZapis(app, m.id)),
          m.vrsta === 'delo' && h('div', { class: 'oznaki' },
            stikalo('izredno', 'Izredno', m.izredno, () => preklopiOznako('izredno', ['Izredno', 'Ni več izredno'])),
            stikalo('sivo', 'Lahko predam', m.predam, () => preklopiOznako('predam', ['Lahko predam', 'Ne predam'])))],
    ]);
  }

  /** Ni odprtega prihoda: po odhodu povzetek dneva, sicer navodilo za začetek. */
  function narisiProsto(stanje, zdaj, zadnja) {
    const loceno = !zadnja && naIPhonu && !zIkone(); // aplikacija z ikone ima na iPhonu svojo shrambo
    const svez = zadnja && zdaj - zadnja.konec <= KONCAL_PREJ_NAJVEC;
    const dan = svez && povzetekDneva(stanje.prisotnosti, danPrisotnosti(zadnja), zdaj);
    const model = svez
      ? {
        naslov: `Konec dela ob ${izpisUre(zadnja.konec, zadnja.pas)}`,
        vrstice: [`Ta dan ${izpisTrajanja(dan.delo)} dela${dan.izredno ? `, od tega izredno ${izpisTrajanja(dan.izredno)}` : ''}.`],
        popravek: true,
      }
      : loceno ? {
        naslov: 'Aplikacijo najprej dodaj na začetni zaslon',
        vrstice: ['V Safariju tapni Deli (Share), nato Dodaj na začetni zaslon (Add to Home Screen). Beleži šele v aplikaciji, odprti z ikone: zapisi iz Safarija vanjo ne pridejo.'],
      } : {
        naslov: 'Zdaj se nič ne beleži',
        vrstice: [zadnja ? `Zadnji odhod: ${izpisDneva(danOd(zadnja.konec, zadnja.pas))} ob ${izpisUre(zadnja.konec, zadnja.pas)}.` : 'Prvi dotik dejavnosti je prihod, »Konec dela« je odhod.'],
        obnovi: !zadnja,
      };
    narisi(el('tekoci'), model, (m) => [
      h('h1', {}, m.naslov),
      m.popravek
        ? h('div', { class: 's-popravkom' }, h('p', {}, m.vrstice), gumb('tipka nizka', 'Končal sem prej', () => koncalSemPrej(app, app.stanje.prisotnosti.at(-1))))
        : m.vrstice.map((v) => h('p', {}, v)),
      m.obnovi && gumb('podrobnosti', h('span', {}, 'Imaš varnostno kopijo? Obnovi jo.'), () => app.pokazi('kopija')),
    ]);
  }

  /** Vrstica pod tekočim zapisom: čakajoče vprašanje ali »Nadaljuj«. Višina je vedno enaka, da se ploščice ne premikajo. */
  function narisiPrehod(stanje, zdaj) {
    const v = vprasanje(stanje.prisotnosti, zdaj);
    if (v?.vrsta === 'koncan') {
      const { pas } = stanje.prisotnosti.find((p) => p.id === v.prisotnostId);
      const odsek = stanje.prisotnosti.flatMap((p) => p.odseki).find((o) => o.id === v.odsekId);
      narisi(el('prehod'), { v, napis: `Ali drži: ${imeOdseka(stanje, odsek)}, ${casi(v.od, v.do, pas)}?` }, (m) => gumb('tipka vprasanje', m.napis, () => vprasajOKoncanem(app, m.v)));
      return;
    }
    const vidne = new Set(stanje.dejavnosti.filter((d) => !d.skrita).map((d) => d.id));
    const opravila = nadaljuj(stanje.prisotnosti, zdaj).filter((o) => vidne.has(o.dejavnost))
      .map((o) => ({ ...o, ime: imeDejavnosti(stanje, o.dejavnost), pripis: [imePredmeta(stanje, o.predmet), o.izredno && 'izredno'].filter(Boolean).join(', ') }));
    narisi(el('prehod'), opravila, (seznam) => seznam.length > 0 && [
      h('p', { id: 'oznaka-nadaljuj' }, 'Nadaljuj'),
      seznam.map(({ ime, pripis, ...o }) => gumb('tipka', [h('span', {}, ime), pripis && h('small', {}, pripis)], () => zacni({ vrsta: 'delo', ...o }), { 'aria-label': `Nadaljuj: ${ime}${pripis && `, ${pripis}`}` })),
    ]);
  }

  function narisiPloscice(stanje) {
    const t = tekoci(stanje.prisotnosti);
    narisi(el('ploscice'), stanje.dejavnosti.filter((d) => !d.skrita), (dejavnosti) => dejavnosti
      .map((d) => gumb('tipka', d.ime, () => dotikPloscice({ vrsta: 'delo', dejavnost: d.id }), { 'data-dejavnost': d.id })));
    for (const ploscica of el('ploscice').children) {
      const tece = t?.dejavnost === ploscica.dataset.dejavnost;
      ploscica.setAttribute('aria-pressed', String(tece));
      ploscica.classList.toggle('izredno', tece && t.izredno);
    }
    el('odmor').setAttribute('aria-pressed', String(t?.vrsta === 'odmor'));
    el('odmor').classList.add('sivo');
    el('odmor').disabled = !t;
    el('konec-dela').disabled = !t;
  }

  function narisiObvestila(stanje, zdaj) {
    const kopija = opozoriloKopije(stanje, zdaj);
    const model = {
      kopija: kopija && (kopija.dni === null ? 'Varnostne kopije še ni. Naredi jo.' : `Zadnja varnostna kopija je stara ${dnevov(kopija.dni)}.`),
      posodobitev: app.novaRazlicica !== null,
    };
    narisi(el('obvestila'), model, (m) => [
      m.kopija && gumb('', m.kopija, () => app.pokazi('kopija')),
      m.posodobitev && gumb('', 'Nova različica aplikacije je pripravljena. Posodobi.', () => app.posodobi()),
    ]);
  }

  return (stanje, zdaj) => {
    narisiSporocilo(stanje, zdaj);
    narisiTekocega(stanje, zdaj);
    narisiPrehod(stanje, zdaj);
    narisiPloscice(stanje);
    narisiObvestila(stanje, zdaj);
  };
}
