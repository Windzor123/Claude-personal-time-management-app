// Okna enega zapisa: vprašanje, ali drži, obrazec za popravek in dodajanje pozabljenega.

import { danOd, izpisDneva, izpisTrajanja, izpisUre } from './cas.js';
import { casi, imeOdseka, imePredmeta, opisNapake, kajTece, opisZapisa, posledice, zVeliko, zakajVprasamo } from './besedila.js';
import { gumb, h, izbiraEne, kljukica, narisi, odpriOkno, poljeUre, vprasaj } from './gradniki.js';
import { drzi, izbiraTrenutka, odselSem, razdeliZapis, razlaga, vmesDrugoDelo } from './okna.js';
import { predlaganiPredmeti, prisotnostiDneva } from './povzetek.js';
import { caka, dodaj, izbrisi, izvzemi, potrdi, preklopi, tekoci, uredi, zahtevajOdsek } from './prisotnost.js';
import { sPredmetom } from './stanje.js';
import { razresiObdobje } from './vnos.js';

/**
 * Dotik zapisa: dokler čaka na odgovor, ima vprašanje prednost pred obrazcem.
 * Vrne začetek zapisa, če ga je uporabnik v obrazcu shranil, sicer undefined; enako urediZapis in dodajZapis.
 */
export const odpriZapis = (app, odsekId) => (caka(app.stanje.prisotnosti, odsekId, app.zdaj()) ? vprasajAliDrzi : urediZapis)(app, odsekId);

async function vprasajAliDrzi(app, odsekId) {
  const zdaj = app.zdaj();
  const izbrano = await odpriOkno((odgovori) => [
    h('h1', {}, opisZapisa(app.stanje, odsekId, zdaj)),
    h('p', {}, `${zakajVprasamo(app.stanje.prisotnosti, odsekId, zdaj)} Ali drži?`),
    h('div', { class: 'izbire' },
      gumb('tipka', 'Drži', () => odgovori(drzi)),
      gumb('tipka', 'Odšel sem ob …', () => odgovori(odselSem)),
      gumb('tipka', 'Začel sem drugo delo ob …', () => odgovori(vmesDrugoDelo)),
      gumb('tipka', 'Popravi zapis', () => odgovori(urediZapis)),
      gumb('tipka konec', 'Odgovorim pozneje', () => odgovori())),
  ]);
  if (izbrano === urediZapis) return urediZapis(app, odsekId);
  await izbrano?.(app, odsekId);
}

/** Polje za projekt ali stroj s predlogi, ki jih izbereš z dotikom. */
function poljePredmeta(app, ime, onspremembe) {
  const predlogi = h('div', { class: 'moznosti' });
  const vnos = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', maxlength: 80 });
  vnos.value = ime;
  let iskano = ''; // dokler uporabnik ne tipka, so predlogi nazadnje uporabljeni
  // Dotik predloga polju najprej vzame fokus in sproži »change«; če bi tedaj gumb zamenjali z novim, bi se dotik izgubil.
  const pokazi = () => narisi(predlogi, predlaganiPredmeti(app.stanje.prisotnosti, app.stanje.predmeti, iskano, vnos.value), (predmeti) => predmeti
    .map(({ ime: predlog }) => gumb('tipka nizka', predlog, () => { vnos.value = predlog; iskano = ''; vnos.dispatchEvent(new Event('change', { bubbles: true })); })));
  vnos.addEventListener('focus', () => vnos.select());
  vnos.addEventListener('input', () => { iskano = vnos.value; onspremembe(vnos.value); pokazi(); });
  vnos.addEventListener('change', () => { onspremembe(vnos.value); pokazi(); });
  vnos.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); vnos.blur(); } });
  pokazi();
  return h('div', { class: 'polje' }, h('label', {}, h('span', { class: 'oznaka' }, 'Projekt ali stroj'), vnos), predlogi);
}

/**
 * Obrazec zapisa. `opis` določa razlike med popravkom in dodajanjem:
 *   naslov, pas, od, do (minuti ali null), tece, zacetek/konec (napisa polj), lastnosti (začetne; predmet kot ime),
 *   razresi({ od, do }) → { od, do } | { izbira, polje } | { napaka, polje }
 *   uveljavi(stanje, { od, do }, lastnosti, zdaj) → { prisotnosti, predmeti }
 *   dejanje      začetek sporočila po shranitvi, npr. 'Popravljen zapis'
 *   brezId       zapis, ki ga urejamo; med posledicami ga ne naštevamo
 *   obvestilo    vprašanje, ali zapis drži; če ga obrazec pokaže, je »Shrani« odgovor nanj
 *   zgoraj, spodaj (sPopravki, zapri) → dodatni gumbi; sPopravki() vrne funkcijo, ki uveljavi neshranjene popravke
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

    /** Prebere obrazec, pokaže razlago in posledice; vrne { od, do } ali null, če vnos še ni uporaben. */
    function osvezi({ zahtevaj = false } = {}) {
      clearTimeout(odlog);
      od.napacno(false);
      do_.napacno(false);
      const sporoci = (besedilo, polje) => {
        polja[polje]?.napacno(true);
        izid.replaceChildren(h('p', { class: 'napaka' }, besedilo));
        if (zahtevaj) izid.scrollIntoView({ block: 'nearest' });
        return null;
      };
      if (!zahtevaj && !(od.jeVnesena() && (opis.tece || do_.jeVnesena()))) { izid.replaceChildren(); return null; }
      const zdaj = app.zdaj();
      const r = opis.razresi({ od: od.vrednost(), do: opis.tece ? null : do_.vrednost() }, zdaj);
      if (r.izbira) {
        izid.replaceChildren(...izbiraTrenutka(r.izbira, opis.pas, (m) => { polja[r.polje].doloci(m); osvezi(); }));
        if (zahtevaj) izid.scrollIntoView({ block: 'nearest' });
        return null;
      }
      if (r.napaka) return sporoci(opisNapake({ koda: r.napaka }, opis.pas), r.polje);
      if (zahtevaj && !lastnosti.vrsta) return sporoci('Izberi dejavnost.');
      try {
        const poskus = opis.uveljavi(app.stanje, r, lastnosti.vrsta ? lastnosti : { ...lastnosti, vrsta: 'odmor' }, zdaj);
        izid.replaceChildren(...razlaga([
          { besedilo: `${izpisDneva(danOd(r.od, opis.pas))}, ${izpisTrajanja(Math.max(0, (r.do ?? zdaj) - r.od))}` },
          ...posledice(app.stanje, poskus.prisotnosti, zdaj, opis.pas, opis.brezId),
        ]));
        return r;
      } catch (e) { return sporoci(opisNapake(e, opis.pas)); }
    }

    async function shrani() {
      const r = osvezi({ zahtevaj: true });
      const uveljavi = (s, zdaj) => {
        const novo = opis.uveljavi(s, r, lastnosti, zdaj);
        return opis.obvestilo ? { ...novo, prisotnosti: potrdi(novo.prisotnosti, opis.brezId, zdaj) } : novo;
      };
      if (r && await app.spremeni(uveljavi, `${opis.dejanje} ${imeOdseka(app.stanje, lastnosti)}, ${casi(r.od, r.do, opis.pas)}`)) odgovori(r.od);
    }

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
      h('div', { class: 'glava-okna' }, gumb('besedni', 'Prekliči', () => odgovori()), h('h1', {}, opis.naslov), gumb('besedni', 'Shrani', shrani)),
      opis.obvestilo && h('p', { class: 'poudarek' }, opis.obvestilo),
      opis.zgoraj?.(sPopravki, odgovori),
      h('div', { class: 'polja' }, od.element, do_.element),
      izid,
      izbiraEne('Dejavnost', [...dejavnosti, ['odmor', 'Odmor']], lastnosti.vrsta === 'odmor' ? 'odmor' : lastnosti.dejavnost, (v) => {
        Object.assign(lastnosti, v === 'odmor' ? { vrsta: 'odmor', dejavnost: null } : { vrsta: 'delo', dejavnost: v });
        samoDelo.hidden = v === 'odmor';
        osvezi();
      }),
      samoDelo,
      h('label', { class: 'polje' }, h('span', { class: 'oznaka' }, 'Opomba'), opomba),
      opis.spodaj && h('div', { class: 'vrsta' }, opis.spodaj(sPopravki, odgovori)),
    ];
  }, { celo: true });
}

/** Lastnosti iz obrazca v obliko zapisa; nov projekt ali stroj doda na seznam. */
function zLastnostmi(stanje, { vrsta, dejavnost, izredno, predam, imePredmeta: ime, opomba }, naredi) {
  const { predmeti, id } = vrsta === 'delo' ? sPredmetom(stanje.predmeti, ime) : { predmeti: stanje.predmeti, id: null };
  return { predmeti, prisotnosti: naredi({ vrsta, dejavnost, izredno, predam, predmet: id, opomba }) };
}

export async function urediZapis(app, odsekId) {
  const { stanje } = app;
  const zdaj = app.zdaj();
  const { prisotnost, odsek, mesto, od, do: do_ } = zahtevajOdsek(stanje.prisotnosti, odsekId);
  const { pas } = prisotnost;
  const tece = do_ === null;

  const novOdZdaj = (sPopravki, zapri) => tece && odsek.vrsta === 'delo' && od < zdaj && gumb('tipka nizka sredinska polna', 'Nov zapis od zdaj', async () => {
    const popravi = sPopravki();
    if (!popravi) return;
    const shranjeno = await app.spremeni((s, ob) => {
      const p = popravi(s);
      const { vrsta, dejavnost } = zahtevajOdsek(p.prisotnosti, odsekId).odsek;
      return { ...p, prisotnosti: preklopi(p.prisotnosti, { vrsta, dejavnost }, ob, app.pas()) };
    }, kajTece);
    if (!shranjeno) return;
    zapri();
    urediZapis(app, tekoci(app.stanje.prisotnosti).id);
  });
  const razdeliObUri = (sPopravki, zapri) => gumb('tipka nizka sredinska', 'Razdeli ob …', async () => {
    const popravi = sPopravki();
    if (popravi && await razdeliZapis(app, odsekId, popravi)) zapri();
  });
  const izbrisiZapis = (zapri) => !tece && gumb('tipka nizka sredinska', 'Izbriši zapis', async () => {
    if (!await vprasaj({ naslov: 'Izbrišem zapis?', besedilo: [`${opisZapisa(stanje, odsekId, zdaj)}.`, 'Ta čas bo ostal nezabeležen.'], da: 'Izbriši' })) return;
    if (await app.spremeni((s) => ({ prisotnosti: izbrisi(s.prisotnosti, odsekId) }), `Izbrisan zapis ${imeOdseka(stanje, odsek)}, ${casi(od, do_, pas)}`, [odsekId])) zapri();
  });

  return obrazec(app, {
    naslov: tece ? 'Tekoči zapis' : 'Zapis',
    dejanje: 'Popravljen zapis',
    pas, od, do: do_, tece, brezId: odsekId,
    obvestilo: caka(stanje.prisotnosti, odsekId, zdaj) && `${zakajVprasamo(stanje.prisotnosti, odsekId, zdaj)} Popravi zapis ali ga shrani, če drži.`,
    zacetek: mesto === 0 ? 'Začetek (prihod)' : 'Začetek',
    konec: !tece && mesto === prisotnost.odseki.length - 1 ? 'Konec (odhod)' : 'Konec',
    lastnosti: { ...odsek, imePredmeta: imePredmeta(stanje, odsek.predmet) },
    razresi: (vnos, ob) => razresiObdobje(vnos, { stari: [od, do_ ?? ob], zdaj: ob }, pas),
    uveljavi: (s, r, lastnosti, ob) => zLastnostmi(s, lastnosti, (nove) => uredi(s.prisotnosti, odsekId, { od: r.od, do: r.do ?? undefined, lastnosti: nove }, ob)),
    zgoraj: novOdZdaj,
    spodaj: (sPopravki, zapri) => [razdeliObUri(sPopravki, zapri), izbrisiZapis(zapri)],
  });
}

/** Iz nezabeleženega časa naredi odhod in nov prihod; na robu prisotnosti premakne prihod ali odhod. */
function gumbOdsotnosti(app, odsekId, zapri) {
  const { prisotnost: { pas, odseki }, mesto, od, do: do_ } = zahtevajOdsek(app.stanje.prisotnosti, odsekId);
  const opis = [mesto > 0 && `odhod ob ${izpisUre(od, pas)}`, mesto < odseki.length - 1 && `prihod ob ${izpisUre(do_, pas)}`].filter(Boolean).join(', ')
    || `izbrisan prihod–odhod ${casi(od, do_, pas)}`;
  return gumb('tipka nizka sredinska polna', `Od ${izpisUre(od, pas)} do ${izpisUre(do_, pas)} nisem bil v službi`, async () => {
    if (await app.spremeni((s) => ({ prisotnosti: izvzemi(s.prisotnosti, odsekId) }), zVeliko(opis))) zapri();
  });
}

/** Dodajanje na izbrani dan; `prazen` je nezabeležen odsek { id, od, do }, ki ga zapolnjujemo. */
export async function dodajZapis(app, dan, prazen = null) {
  const dneva = prisotnostiDneva(app.stanje.prisotnosti, dan);
  const pas = dneva[0]?.pas ?? app.pas();
  return obrazec(app, {
    naslov: 'Nov zapis',
    dejanje: 'Dodan zapis',
    pas, od: prazen?.od ?? null, do: prazen?.do ?? null, tece: false, zacetek: 'Začetek', konec: 'Konec',
    lastnosti: { vrsta: null, dejavnost: null, izredno: false, predam: false, imePredmeta: '', opomba: '' },
    razresi: (vnos, zdaj) => razresiObdobje(vnos, { dan, znotraj: dneva.map((p) => [p.odseki[0].zacetek, p.konec ?? zdaj]), zdaj }, pas),
    uveljavi: (s, r, lastnosti, zdaj) => zLastnostmi(s, lastnosti, (novo) => dodaj(s.prisotnosti, novo, r.od, r.do, zdaj, pas)),
    zgoraj: (_, zapri) => prazen && gumbOdsotnosti(app, prazen.id, zapri),
  });
}
