// Zaslon »Zdaj«: kaj teče, popravki tekočega zapisa in ploščice za preklop z enim dotikom.

import { danOd, izpisDneva, izpisTrajanja, izpisUre } from './cas.js';
import { casi, dnevov, imeDejavnosti, imeOdseka, imePredmeta, kdaj, opisSpremembe, kajTece, zVeliko, zakajVprasamo } from './besedila.js';
import { enkrat, gumb, h, narisi, stikalo } from './gradniki.js';
import { drzi, koncalSemPrej, odselSem, vmesDrugoDelo, zacelSemPrej } from './okna.js';
import { odpriZapis, urediZapis } from './okno-zapis.js';
import { danPrisotnosti, nadaljuj, povzetekDneva } from './povzetek.js';
import { caka, konecDela, najdi, odprta, preklopi, razdeli, tekoci, uredi, vprasanje } from './prisotnost.js';
import { lahkoRazveljavi, opozoriloKopije } from './stanje.js';
import { naIPhonu, zIkone } from './telefon.js';

const KONCAL_PREJ_NAJVEC = 720; // 12 ur po odhodu; starejše odhode popravi na zaslonu Dan
const SELE_OD_ZDAJ_NAJVEC = 5; // minut po preklopu; pozneje »zdaj« ne pomeni več trenutka, ko je delo postalo izredno

export function zaslonZdaj(app) {
  const el = (id) => document.getElementById(id);
  let preklopIzrednega = null; // { razlicica, ob }: stanje takoj po preklopu, ko lahko ponudimo »Šele od zdaj«

  // ---------------------------------------------------------------- dejanja

  /** Dotik počaka na prejšnje, ki se še shranjujejo: »Izredno« tik po ploščici tako velja že za novi zapis. */
  const dotik = (opravilo) => () => app.poVrsti(opravilo);
  const sTekocim = (opravilo) => dotik(() => { const t = tekoci(app.stanje.prisotnosti); return t && opravilo(t); });

  const zacni = (novo) => app.spremeni((s, zdaj) => ({ prisotnosti: preklopi(s.prisotnosti, novo, zdaj, app.pas()) }), kajTece);

  /** Ploščica, ki že teče, odpre svoj zapis; če aplikacija prav zanj sprašuje, ali drži, pa začne novega. */
  const ploscica = (novo) => dotik(() => {
    const t = tekoci(app.stanje.prisotnosti);
    const zeTece = t && t.vrsta === novo.vrsta && (novo.vrsta === 'odmor' || t.dejavnost === novo.dejavnost);
    return zeTece && !caka(app.stanje.prisotnosti, t.id, app.zdaj()) ? urediZapis(app, t.id) : zacni(novo);
  });

  const preklopiOznako = (oznaka, vklopljena, izklopljena) => sTekocim(async (t) => {
    const nova = !t[oznaka];
    const shranjeno = await app.spremeni((s, zdaj) => ({ prisotnosti: uredi(s.prisotnosti, t.id, { lastnosti: { [oznaka]: nova } }, zdaj) }),
      nova ? `${vklopljena} ${casi(t.zacetek, null, app.stanje.prisotnosti.at(-1).pas)}` : izklopljena);
    const ob = app.zdaj();
    preklopIzrednega = shranjeno && oznaka === 'izredno' && t.zacetek < ob ? { razlicica: app.stanje.razlicica, ob } : null;
    app.osvezi();
  });

  /** Delo je postalo izredno (ali načrtovano) šele zdaj: prejšnji del ostane, kar je bil pred preklopom. */
  const seleOdZdaj = sTekocim(({ id, izredno }) => app.spremeni(
    (s, zdaj) => ({ prisotnosti: uredi(razdeli(s.prisotnosti, id, zdaj, zdaj), id, { lastnosti: { izredno: !izredno } }, zdaj) }),
    (s) => `${izredno ? 'Izredno' : 'Načrtovano'} ${casi(tekoci(s.prisotnosti).zacetek, null, s.prisotnosti.at(-1).pas)}`,
  ));

  const koncajDelo = dotik(() => {
    const id = odprta(app.stanje.prisotnosti)?.id;
    return app.spremeni((s, zdaj) => ({ prisotnosti: konecDela(s.prisotnosti, zdaj) }), (s) => {
      const p = s.prisotnosti.at(-1);
      return p?.id === id ? `Konec dela ob ${izpisUre(p.konec, p.pas)}` : 'Prihod preklican'; // odhod v minuti prihoda
    });
  });

  el('odmor').addEventListener('click', enkrat(ploscica({ vrsta: 'odmor' })));
  el('konec-dela').addEventListener('click', enkrat(koncajDelo));
  el('sele-od-zdaj').addEventListener('click', enkrat(seleOdZdaj));
  el('razveljavi').addEventListener('click', enkrat(dotik(() => app.razveljavi())));

  // ---------------------------------------------------------------- izris

  function narisiSporocilo(stanje, zdaj) {
    const r = lahkoRazveljavi(stanje, zdaj) ? stanje.razveljavi : null;
    const besedilo = r ? opisSpremembe(r) : izpisDneva(danOd(zdaj, app.pas()));
    if (el('sporocilo').textContent !== besedilo) el('sporocilo').textContent = besedilo; // bralnik zaslona vsako zamenjavo prebere
    el('razveljavi').hidden = !r;
    el('razveljavi').textContent = r?.ponovi ? 'Ponovi' : 'Razveljavi';
    el('sele-od-zdaj').hidden = preklopIzrednega?.razlicica !== stanje.razlicica || zdaj - preklopIzrednega.ob > SELE_OD_ZDAJ_NAJVEC;
  }

  function narisiTekocega(stanje, zdaj) {
    const t = tekoci(stanje.prisotnosti);
    if (!t) return narisiProsto(stanje, zdaj, stanje.prisotnosti.at(-1));
    const { pas } = stanje.prisotnosti.at(-1);
    const model = {
      id: t.id, vrsta: t.vrsta, ime: imeOdseka(stanje, t),
      cas: `${izpisTrajanja(Math.max(0, zdaj - t.zacetek))}, ${kdaj(t.zacetek, null, zdaj, pas)}`,
      izredno: t.izredno, predam: t.predam, podrobnosti: [imePredmeta(stanje, t.predmet), t.opomba].filter(Boolean).join(', '),
      vprasanje: caka(stanje.prisotnosti, t.id, zdaj) && `${zakajVprasamo(stanje.prisotnosti, t.id, zdaj)} Ali drži?`,
    };
    narisi(el('tekoci'), model, (m) => [
      h('h1', {}, m.ime),
      m.vprasanje
        ? [h('p', { class: 'cas' }, m.cas), h('p', {}, m.vprasanje), h('div', { class: 'vrsta' },
          gumb('tipka nizka sredinska', 'Drži', () => drzi(app, m.id)),
          gumb('tipka nizka sredinska', 'Odšel sem ob …', () => odselSem(app, m.id)),
          gumb('tipka nizka sredinska', 'Drugo delo od …', () => vmesDrugoDelo(app, m.id)))]
        : [h('div', { class: 's-popravkom' }, h('p', { class: 'cas' }, m.cas), gumb('tipka nizka', 'Začel sem prej', sTekocim((t) => zacelSemPrej(app, t.id)))),
          gumb('podrobnosti', h('span', {}, m.podrobnosti || (m.vrsta === 'odmor' ? 'Dodaj opombo' : 'Dodaj projekt, stroj ali opombo')), sTekocim((t) => urediZapis(app, t.id))),
          m.vrsta === 'delo' && h('div', { class: 'oznaki' },
            stikalo('izredno', 'Izredno', m.izredno, preklopiOznako('izredno', 'Izredno', 'Ni več izredno')),
            stikalo('sivo', 'Lahko predam', m.predam, preklopiOznako('predam', 'Lahko predam', 'Ne predam')))],
    ]);
  }

  /** Ni odprtega prihoda: po odhodu povzetek dneva, sicer navodilo za začetek. */
  function narisiProsto(stanje, zdaj, zadnja) {
    const loceno = !zadnja && naIPhonu && !zIkone(); // aplikacija z ikone ima na iPhonu svojo shrambo
    const svez = zadnja && zdaj - zadnja.konec <= KONCAL_PREJ_NAJVEC;
    const dan = svez && povzetekDneva(stanje.prisotnosti, danPrisotnosti(zadnja), zdaj);
    const katerega = dan && (dan.dan === danOd(zdaj, app.pas()) ? 'Danes' : `${zVeliko(izpisDneva(dan.dan))}:`);
    const model = svez
      ? {
        naslov: `Konec dela ob ${izpisUre(zadnja.konec, zadnja.pas)}`,
        besedilo: `${katerega} ${izpisTrajanja(dan.delo)} dela${dan.izredno ? `, od tega izredno ${izpisTrajanja(dan.izredno)}` : ''}.`,
        popravek: true,
      }
      : loceno ? {
        naslov: 'Aplikacijo najprej dodaj na začetni zaslon',
        besedilo: 'V Safariju tapni Deli (Share), nato Dodaj na začetni zaslon (Add to Home Screen). Beleži šele v aplikaciji, odprti z ikone: zapisi iz Safarija vanjo ne pridejo.',
      } : {
        naslov: 'Zdaj se nič ne beleži',
        besedilo: zadnja ? `Zadnji odhod: ${izpisDneva(danOd(zadnja.konec, zadnja.pas))}, ob ${izpisUre(zadnja.konec, zadnja.pas)}.` : 'Prvi dotik dejavnosti je prihod, »Konec dela« je odhod.',
        obnovi: !zadnja,
      };
    narisi(el('tekoci'), model, (m) => [
      h('h1', {}, m.naslov),
      m.popravek
        ? h('div', { class: 's-popravkom' }, h('p', {}, m.besedilo), gumb('tipka nizka', 'Končal sem prej', dotik(() => { const p = app.stanje.prisotnosti.at(-1); return p.konec !== null && koncalSemPrej(app, p); })))
        : h('p', {}, m.besedilo),
      m.obnovi && gumb('podrobnosti', h('span', {}, 'Imaš varnostno kopijo? Obnovi podatke iz nje.'), () => app.pokazi('kopija')),
    ]);
  }

  /** Vrstica pod tekočim zapisom: vprašanje o končanem zapisu in »Nadaljuj«. Višina je vedno enaka, da se ploščice ne premikajo. */
  function narisiPrehod(stanje, zdaj) {
    const v = vprasanje(stanje.prisotnosti, zdaj);
    let vprasaj = null;
    if (v?.vrsta === 'koncan') {
      const { prisotnost, odsek } = najdi(stanje.prisotnosti, v.odsekId);
      vprasaj = { id: odsek.id, ime: imeOdseka(stanje, odsek), kdaj: kdaj(v.od, v.do, zdaj, prisotnost.pas) };
    }
    const vidne = new Set(stanje.dejavnosti.filter((d) => !d.skrita).map((d) => d.id));
    const opravila = nadaljuj(stanje.prisotnosti, zdaj).filter((o) => vidne.has(o.dejavnost)).slice(0, vprasaj ? 1 : 2)
      .map((o) => ({ ...o, ime: imeDejavnosti(stanje, o.dejavnost), stroj: imePredmeta(stanje, o.predmet) }));
    narisi(el('prehod'), { vprasaj, opravila }, (m) => [
      m.vprasaj && gumb('tipka vprasanje', [h('small', {}, `Ali drži? ${m.vprasaj.kdaj}`), h('span', {}, m.vprasaj.ime)], () => odpriZapis(app, m.vprasaj.id),
        { 'aria-label': `Ali drži? ${m.vprasaj.ime}, ${m.vprasaj.kdaj}` }),
      m.opravila.map(({ ime, stroj, ...o }) => gumb('tipka', [
        h('small', {}, stroj ? `Nadaljuj: ${ime}` : 'Nadaljuj'),
        h('span', {}, o.izredno && h('i', { class: 'znak izredno' }), stroj || ime),
      ], dotik(() => zacni({ vrsta: 'delo', ...o })), { 'aria-label': `Nadaljuj: ${[ime, stroj, o.izredno && 'izredno'].filter(Boolean).join(', ')}` })),
    ]);
  }

  function narisiPloscice(stanje) {
    const t = tekoci(stanje.prisotnosti);
    narisi(el('ploscice'), stanje.dejavnosti.filter((d) => !d.skrita), (dejavnosti) => dejavnosti
      .map((d) => gumb('tipka', d.ime, ploscica({ vrsta: 'delo', dejavnost: d.id }), { 'data-dejavnost': d.id })));
    for (const tipka of el('ploscice').children) {
      const tece = t?.dejavnost === tipka.dataset.dejavnost;
      tipka.setAttribute('aria-pressed', String(tece));
      tipka.classList.toggle('izredno', tece && t.izredno);
    }
    el('odmor').setAttribute('aria-pressed', String(t?.vrsta === 'odmor'));
    el('odmor').classList.add('sivo');
    el('odmor').disabled = !t;
    el('konec-dela').disabled = !t;
  }

  /** Največ eno obvestilo, ker je pod ploščicami prostor samo za eno vrstico. Na kopijo medtem opozarja pika na zavihku. */
  function narisiObvestila(stanje, zdaj) {
    const kopija = opozoriloKopije(stanje, zdaj);
    const model = {
      posodobitev: app.novaRazlicica !== null,
      kopija: kopija && (kopija.dni === null ? 'Varnostne kopije še ni. Naredi jo.' : `Zadnja kopija je stara ${dnevov(kopija.dni)}. Naredi novo.`),
    };
    narisi(el('obvestila'), model, (m) => (m.posodobitev
      ? gumb('', 'Nova različica aplikacije je pripravljena. Posodobi.', () => app.posodobi())
      : m.kopija && gumb('', m.kopija, () => app.pokazi('kopija'))));
  }

  return (stanje, zdaj) => {
    narisiSporocilo(stanje, zdaj);
    narisiTekocega(stanje, zdaj);
    narisiPrehod(stanje, zdaj);
    narisiPloscice(stanje);
    narisiObvestila(stanje, zdaj);
  };
}
