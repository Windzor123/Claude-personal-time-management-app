// Urejevalnik enega zapisa: popravek obstoječega ali dodajanje pozabljenega.

import { danOd, izpisDneva, izpisTrajanja, izpisUre } from './cas.js';
import { casi, imeOdseka, imePredmeta, opisNapake } from './besedila.js';
import { gumb, h, izbiraEne, kljukica, odpriOkno, poljeUre, vprasaj } from './gradniki.js';
import { posledice, razdeliZapis, razlaga } from './okna.js';
import { predlaganiPredmeti, prisotnostiDneva } from './povzetek.js';
import { dodaj, izbrisi, najdi, preklopi, tekoci, uredi } from './prisotnost.js';
import { sPredmetom } from './stanje.js';
import { razresiObdobje } from './vnos.js';

/** Polje za projekt ali stroj s predlogi, ki jih izbereš z dotikom. */
function poljePredmeta(app, ime, onspremembe) {
  const predlogi = h('div', { class: 'moznosti' });
  const vnos = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', maxlength: 80 });
  vnos.value = ime;
  const pokazi = () => {
    onspremembe(vnos.value);
    predlogi.replaceChildren(...predlaganiPredmeti(app.stanje.prisotnosti, app.stanje.predmeti, vnos.value)
      .map((p) => gumb('tipka nizka', p.ime, () => { vnos.value = p.ime; pokazi(); })));
  };
  vnos.addEventListener('input', pokazi);
  vnos.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); vnos.blur(); } });
  pokazi();
  return h('div', { class: 'polje' }, h('label', {}, h('span', { class: 'oznaka' }, 'Projekt ali stroj'), vnos), predlogi);
}

/**
 * Obrazec zapisa. `opis` določa razlike med popravkom in dodajanjem:
 *   naslov, pas, od, do (minuti ali null), tece, zacetek/konec (napisa polj), lastnosti (začetne; predmet kot ime),
 *   razresi({ od, do }) → { od, do } | { izbira, polje } | { napaka, polje }
 *   uveljavi(stanje, { od, do }, lastnosti, zdaj) → { prisotnosti, predmeti }
 *   brezId       zapis, ki ga urejamo; med posledicami ga ne naštevamo
 *   obvestilo    vrstica nad polji
 *   dejanja(oblikuj, zapri) → dodatni gumbi na dnu
 */
function obrazec(app, opis) {
  return odpriOkno((odgovori) => {
    const lastnosti = { ...opis.lastnosti };
    const izid = h('div', { class: 'izid', role: 'status' });
    let odlog;
    const spremenjeno = () => { clearTimeout(odlog); odlog = setTimeout(osvezi, 400); };
    const od = poljeUre(opis.zacetek, opis.od, opis.pas, { onspremembe: spremenjeno });
    const do_ = poljeUre(opis.konec, opis.do, opis.pas, { onspremembe: spremenjeno, izklopljeno: opis.tece, namestoUre: opis.tece ? 'teče' : '' });
    const polja = { od, do: do_ };

    const sporoci = (besedilo, polje) => {
      polja[polje]?.napacno(true);
      izid.replaceChildren(h('p', { class: 'napaka' }, besedilo));
      return null;
    };

    /** Prebere obrazec, pokaže razlago in posledice; vrne { od, do } ali null, če vnos še ni uporaben. */
    function osvezi({ zahtevaj = false } = {}) {
      clearTimeout(odlog);
      od.napacno(false);
      do_.napacno(false);
      if (!zahtevaj && !(od.jeVnesena() && (opis.tece || do_.jeVnesena()))) { izid.replaceChildren(); return null; }
      const zdaj = app.zdaj();
      const r = opis.razresi({ od: od.vrednost(), do: opis.tece ? null : do_.vrednost() }, zdaj);
      if (r.izbira) {
        izid.replaceChildren(h('p', {}, 'To noč je bila ta ura dvakrat. Katera velja?'), h('div', { class: 'vrsta' },
          gumb('tipka nizka', 'Pred premikom ure', () => { polja[r.polje].doloci(r.izbira[0]); osvezi(); }),
          gumb('tipka nizka', 'Po premiku ure', () => { polja[r.polje].doloci(r.izbira[1]); osvezi(); })));
        return null;
      }
      if (r.napaka) return sporoci(opisNapake({ koda: r.napaka }, opis.pas), r.polje);
      if (zahtevaj && !lastnosti.vrsta) return sporoci('Izberi dejavnost.');
      try {
        const poskus = opis.uveljavi(app.stanje, r, lastnosti.vrsta ? lastnosti : { ...lastnosti, vrsta: 'odmor' }, zdaj);
        return pokazi(r, posledice(app.stanje, poskus.prisotnosti, zdaj, opis.pas, opis.brezId));
      } catch (e) { return sporoci(opisNapake(e, opis.pas)); }
    }
    function pokazi(r, vrstice) {
      const konec = r.do ?? app.zdaj();
      izid.replaceChildren(...razlaga([{ besedilo: `${izpisDneva(danOd(r.od, opis.pas))}, ${izpisTrajanja(Math.max(0, konec - r.od))}` }, ...vrstice]));
      return r;
    }

    async function shrani() {
      const r = osvezi({ zahtevaj: true });
      if (!r) return;
      const zdaj = app.zdaj();
      const ime = imeOdseka(app.stanje, lastnosti);
      if (await app.spremeni((s) => opis.uveljavi(s, r, lastnosti, zdaj), { zdaj, opis: `${opis.glagol}: ${ime}, ${r.do === null ? `od ${izpisUre(r.od, opis.pas)}` : casi(r.od, r.do, opis.pas)}` })) odgovori(true);
    }

    /** Dejanja na dnu okna upoštevajo tudi še neshranjene popravke v obrazcu. */
    const sPopravki = () => {
      const r = osvezi({ zahtevaj: true });
      return r && ((s) => opis.uveljavi(s, r, lastnosti, app.zdaj()));
    };

    const samoDelo = h('div', {},
      kljukica('Izredno', 'Ni bilo v načrtu dneva in ni moglo počakati do naslednjega delovnega dne.', lastnosti.izredno, (v) => { lastnosti.izredno = v; }),
      kljukica('Lahko predam', 'To bi lahko naredil kdo drug.', lastnosti.predam, (v) => { lastnosti.predam = v; }),
      poljePredmeta(app, lastnosti.imePredmeta, (v) => { lastnosti.imePredmeta = v; }));
    samoDelo.hidden = lastnosti.vrsta === 'odmor';

    const dejavnosti = app.stanje.dejavnosti.filter((d) => !d.skrita || d.id === lastnosti.dejavnost).map((d) => [d.id, d.ime]);
    const opomba = h('textarea', { rows: 2, maxlength: 500, oninput: (e) => { lastnosti.opomba = e.target.value.trim(); } });
    opomba.value = lastnosti.opomba;
    if (opis.od !== null) osvezi();

    return [
      h('div', { class: 'glava-okna' }, gumb('besedni', 'Prekliči', () => odgovori(false)), h('h1', {}, opis.naslov), gumb('besedni', 'Shrani', shrani)),
      opis.obvestilo && h('p', { class: 'poudarek' }, opis.obvestilo),
      h('div', { class: 'polja' }, od.element, do_.element),
      izid,
      izbiraEne('Dejavnost', [...dejavnosti, ['odmor', 'Odmor']], lastnosti.vrsta === 'odmor' ? 'odmor' : lastnosti.dejavnost, (v) => {
        Object.assign(lastnosti, v === 'odmor' ? { vrsta: 'odmor', dejavnost: null } : { vrsta: 'delo', dejavnost: v });
        samoDelo.hidden = v === 'odmor';
        osvezi();
      }),
      samoDelo,
      h('label', { class: 'polje' }, h('span', { class: 'oznaka' }, 'Opomba'), opomba),
      opis.dejanja && h('div', { class: 'vrsta' }, opis.dejanja(sPopravki, () => odgovori(false))),
    ];
  }, { celo: true });
}

/** Lastnosti iz obrazca v obliko zapisa; nov projekt ali stroj doda na seznam. */
function zLastnostmi(stanje, { vrsta, dejavnost, izredno, predam, imePredmeta: ime, opomba }, naredi) {
  const { predmeti, id } = vrsta === 'delo' ? sPredmetom(stanje.predmeti, ime) : { predmeti: stanje.predmeti, id: null };
  return { predmeti, prisotnosti: naredi({ vrsta, dejavnost, izredno, predam, predmet: id, opomba }) };
}

export async function urediZapis(app, odsekId) {
  const najden = najdi(app.stanje.prisotnosti, odsekId);
  if (!najden) return;
  const { prisotnost, odsek, mesto, od, do: do_ } = najden;
  const { pas } = prisotnost;
  const tece = do_ === null;
  const ime = imeOdseka(app.stanje, odsek);
  const staroTrajanje = (do_ ?? app.zdaj()) - od;

  await obrazec(app, {
    naslov: tece ? 'Tekoči zapis' : 'Zapis',
    glagol: 'Popravljeno',
    pas, od, do: do_, tece, brezId: odsekId,
    obvestilo: odsek.nepotrjeno && `Zapis traja ${izpisTrajanja(staroTrajanje)} brez vmesnega dotika. Popravi ga ali ga shrani, če drži.`,
    zacetek: mesto === 0 ? 'Začetek (prihod)' : 'Začetek',
    konec: !tece && mesto === prisotnost.odseki.length - 1 ? 'Konec (odhod)' : 'Konec',
    lastnosti: { ...odsek, imePredmeta: imePredmeta(app.stanje, odsek.predmet) },
    razresi: (vnos, zdaj) => razresiObdobje(vnos, { blizu: od, staroTrajanje, zdaj }, pas),
    uveljavi: (s, r, lastnosti, zdaj) => zLastnostmi(s, lastnosti, (nove) => uredi(s.prisotnosti, odsekId, {
      od: r.od === od ? undefined : r.od, do: r.do === do_ ? undefined : r.do, lastnosti: nove,
    }, zdaj)),
    dejanja: (sPopravki, zapri) => [
      tece && odsek.vrsta === 'delo' && gumb('tipka nizka sredinska', 'Nov zapis od zdaj', async () => {
        const popravi = sPopravki();
        if (!popravi) return;
        const zdaj = app.zdaj();
        const shranjeno = await app.spremeni((s) => {
          const p = popravi(s);
          return { ...p, prisotnosti: preklopi(p.prisotnosti, { vrsta: 'delo', dejavnost: odsek.dejavnost }, zdaj, app.pas()) };
        }, { zdaj, opis: `${ime} od ${izpisUre(zdaj, pas)}` });
        if (!shranjeno) return;
        zapri();
        urediZapis(app, tekoci(app.stanje.prisotnosti).id);
      }),
      gumb('tipka nizka sredinska', 'Razdeli ob …', async () => {
        const popravi = sPopravki();
        if (popravi && await razdeliZapis(app, odsekId, popravi)) zapri();
      }),
      !tece && gumb('tipka nizka sredinska', 'Izbriši zapis', async () => {
        if (!await vprasaj({ naslov: 'Izbrišem zapis?', besedilo: [`${ime}, ${casi(od, do_, pas)}.`, 'Čas bo ostal viden kot nezabeleženo.'], da: 'Izbriši' })) return;
        const zdaj = app.zdaj();
        if (await app.spremeni((s) => ({ prisotnosti: izbrisi(s.prisotnosti, odsekId) }), { zdaj, opis: `Izbrisano: ${ime}, ${casi(od, do_, pas)}`, dovoljeniIzbrisi: [odsekId] })) zapri();
      }),
    ],
  });
}

/** Dodajanje na izbrani dan; `od` in `do` sta znana, kadar zapolnjujemo nezabeležen čas. */
export async function dodajZapis(app, dan, { od = null, do: do_ = null } = {}) {
  const dneva = prisotnostiDneva(app.stanje.prisotnosti, dan);
  const pas = dneva[0]?.pas ?? app.pas();
  await obrazec(app, {
    naslov: 'Nov zapis',
    glagol: 'Dodano',
    pas, od, do: do_, tece: false, zacetek: 'Začetek', konec: 'Konec',
    lastnosti: { vrsta: null, dejavnost: null, izredno: false, predam: false, imePredmeta: '', opomba: '' },
    razresi: (vnos, zdaj) => razresiObdobje(vnos, { dan, znotraj: dneva.map((p) => [p.odseki[0].zacetek, p.konec ?? zdaj]), zdaj }, pas),
    uveljavi: (s, r, lastnosti, zdaj) => zLastnostmi(s, lastnosti, (novo) => dodaj(s.prisotnosti, novo, r.od, r.do, zdaj, pas)),
  });
}
