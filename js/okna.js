// Kratka okna: »Začel sem prej«, »Končal sem prej«, odgovori na vprašanje o predolgem zapisu in razdelitev.

import { danOd, izpisDneva, izpisTrajanja, izpisUre, razresiUro } from './cas.js';
import { casi, imeOdseka, opisNapake, opisTekocega, opisZapisa, posledice } from './besedila.js';
import { gumb, h, izbiraEne, odpriOkno, poljeUre } from './gradniki.js';
import { najdi, odselOb, potrdi, premakniOdhod, razdeli, uredi, vmesOb } from './prisotnost.js';
import { razresiObdobje, razresiOdhod } from './vnos.js';

const KORAKI = [5, 15, 30, 60];

export const razlaga = (vrstice) => vrstice.map(({ besedilo, izbris }) => h('p', { class: izbris ? 'napaka' : 'tiho' }, besedilo));

/** Vprašanje v noči premika ure; `doloci(minuta)` sprejme izbrano. */
export const katera = ([prva, druga], doloci) => [h('p', {}, 'To noč je bila ta ura dvakrat. Katera velja?'), h('div', { class: 'vrsta' },
  gumb('tipka nizka', 'Pred premikom ure', () => doloci(prva)), gumb('tipka nizka', 'Po premiku ure', () => doloci(druga)))];

/**
 * Polje za eno uro z razlago pod njim: kateri dan to je in kaj se bo spremenilo.
 * `razresi(besedilo)` vrne { minuta } | { izbira } | { napaka }; `razlozi(minuta)` vrne [{ besedilo, izbris }] ali vrže Napaka.
 * `potrdi` doda ob polje gumb, ki uro sprejme.
 */
function uraZRazlago(oznaka, pas, razresi, razlozi, potrdi) {
  const izid = h('div', { class: 'izid', role: 'status' });
  let minuta = null;
  let odlog;
  const polje = poljeUre(oznaka, null, pas, { onspremembe: () => { clearTimeout(odlog); odlog = setTimeout(preveri, 400); } });

  const napaka = (besedilo) => { polje.napacno(true); izid.replaceChildren(h('p', { class: 'napaka' }, besedilo)); };
  function preveri() {
    clearTimeout(odlog);
    polje.napacno(false);
    minuta = null;
    const vnos = polje.vrednost();
    const r = typeof vnos === 'number' ? { minuta: vnos } : razresi(vnos);
    if (r.izbira) { izid.replaceChildren(...katera(r.izbira, (m) => { polje.doloci(m); preveri(); })); return; }
    if (r.napaka) { napaka(opisNapake({ koda: r.napaka, podatki: r }, pas)); return; }
    try {
      izid.replaceChildren(...razlaga([{ besedilo: izpisDneva(danOd(r.minuta, pas)) }, ...razlozi(r.minuta)]));
      minuta = r.minuta;
    } catch (e) { napaka(opisNapake(e, pas)); }
  }
  return {
    element: h('div', { class: 'ura-z-razlago' }, h('div', { class: 'ob-polju' }, polje.element, potrdi && gumb('tipka nizka glavna', 'Potrdi', potrdi)), izid),
    minuta: () => { preveri(); if (minuta === null) izid.scrollIntoView({ block: 'nearest' }); return minuta; },
  };
}

/** Okno, ki vrne izbrano minuto: z enim dotikom na korak ali z vtipkano uro. */
const izberiUro = ({ naslov, uvod, koraki = [], oznaka = 'Ob točni uri', pas, razresi, razlozi }) => odpriOkno((odgovori) => {
  const ura = uraZRazlago(oznaka, pas, razresi, razlozi, () => { const m = ura.minuta(); if (m !== null) odgovori(m); });
  return [
    h('h1', {}, naslov),
    h('p', { class: 'tiho' }, uvod),
    koraki.length > 0 && h('div', { class: 'izbire' }, koraki.map(({ napis, minuta }) => {
      let vrstice;
      let mogoce = true;
      try { vrstice = razlozi(minuta).filter((v) => v.izbris).map((v) => v.besedilo); } catch (e) { vrstice = [opisNapake(e, pas)]; mogoce = false; }
      return gumb('tipka', [h('span', {}, napis), h('b', {}, `ob ${izpisUre(minuta, pas)}`), vrstice.map((v) => h('small', {}, v))], () => odgovori(minuta), { disabled: !mogoce });
    })),
    ura.element,
    gumb('tipka nizka sredinska polna', 'Prekliči', () => odgovori()),
  ];
});

const koraki = (izhodisce) => KORAKI.map((n) => ({ napis: `${n} min`, minuta: izhodisce - n }));

export async function zacelSemPrej(app, odsekId) {
  const { prisotnost: { pas }, od } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const minuta = await izberiUro({
    naslov: 'Začel sem prej',
    uvod: `Zdaj velja: ${opisTekocega(app.stanje)}.`,
    koraki: koraki(od),
    pas,
    razresi: (besedilo) => { const r = razresiObdobje({ od: besedilo, do: null }, { stari: [od, zdaj], zdaj }, pas); return r.od === undefined ? r : { minuta: r.od }; },
    razlozi: (m) => posledice(app.stanje, uredi(app.stanje.prisotnosti, odsekId, { od: m }, zdaj), zdaj, pas, odsekId),
  });
  if (minuta !== undefined) await app.spremeni((s, ob) => ({ prisotnosti: uredi(s.prisotnosti, odsekId, { od: minuta }, ob) }), opisTekocega);
}

export async function koncalSemPrej(app, prisotnost) {
  const { id, pas, konec } = prisotnost;
  const zdaj = app.zdaj();
  const minuta = await izberiUro({
    naslov: 'Končal sem prej',
    uvod: `Odhod je zdaj ob ${izpisUre(konec, pas)}.`,
    koraki: koraki(konec),
    pas,
    razresi: (besedilo) => razresiOdhod(besedilo, prisotnost, zdaj),
    razlozi: (m) => posledice(app.stanje, premakniOdhod(app.stanje.prisotnosti, id, m, zdaj), zdaj, pas),
  });
  if (minuta !== undefined) await app.spremeni((s, ob) => ({ prisotnosti: premakniOdhod(s.prisotnosti, id, minuta, ob) }), `Konec dela ob ${izpisUre(minuta, pas)}`);
}

// ---------------------------------------------------------------- odgovori na vprašanje o predolgem zapisu

export const drzi = (app, odsekId) => app.spremeni((s, zdaj) => ({ prisotnosti: potrdi(s.prisotnosti, odsekId, zdaj) }), 'Zapis potrjen');

/**
 * Ura po začetku zapisa in najpozneje ob njegovem koncu (ali ob `zadnja`). Datum je prvi mogoč po začetku, zato velja
 * tudi za zapis, pozabljen čez vikend.
 */
const znotraj = (od, do_, pas, zadnja = do_) => (besedilo) => ({ ...razresiUro(besedilo, { od: od + 1, do: zadnja }, pas), od, do: do_ });

export async function odselSem(app, odsekId) {
  const { prisotnost: { pas }, od, do: do_ } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const minuta = await izberiUro({
    naslov: 'Odšel sem ob …',
    uvod: `${opisZapisa(app.stanje, odsekId, zdaj)}.`,
    oznaka: 'Ura odhoda',
    pas,
    razresi: znotraj(od, do_ ?? zdaj, pas),
    razlozi: (m) => [{ besedilo: `Zapis bo dolg ${izpisTrajanja(m - od)}.` }],
  });
  if (minuta !== undefined) await app.spremeni((s, ob) => ({ prisotnosti: odselOb(s.prisotnosti, odsekId, minuta, ob) }), `Odhod ob ${izpisUre(minuta, pas)}`);
}

export async function vmesDrugoDelo(app, odsekId) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const NE_VEM = 'ne-vem';
  const odgovor = await odpriOkno((odgovori) => {
    let novo;
    const napaka = h('p', { class: 'izid napaka', role: 'alert' });
    const ura = uraZRazlago('Od ure', pas, znotraj(od, do_ ?? zdaj, pas), (m) => [{ besedilo: `${imeOdseka(app.stanje, odsek)}: ${casi(od, m, pas)}.` }]);
    const dejavnosti = app.stanje.dejavnosti.filter((d) => !d.skrita).map((d) => [{ vrsta: 'delo', dejavnost: d.id }, d.ime]);
    const moznosti = [...dejavnosti, [{ vrsta: 'odmor' }, 'Odmor'], ...(do_ === null ? [] : [[NE_VEM, 'Ne vem, pusti nezabeleženo']])];
    return [
      h('h1', {}, 'Začel sem drugo delo ob …'),
      h('p', { class: 'tiho' }, `${opisZapisa(app.stanje, odsekId, zdaj)}.`),
      ura.element,
      izbiraEne(`Kaj sem delal od takrat do ${do_ === null ? 'zdaj' : izpisUre(do_, pas)}`, moznosti, undefined, (v) => { novo = v; napaka.textContent = ''; }),
      napaka,
      h('div', { class: 'vrsta' }, gumb('tipka sredinska', 'Prekliči', () => odgovori()), gumb('tipka glavna', 'Shrani', () => {
        const minuta = ura.minuta();
        if (minuta === null) return;
        if (!novo) { napaka.textContent = 'Izberi, kaj si delal od takrat.'; return; }
        odgovori({ minuta, novo: novo === NE_VEM ? null : novo });
      })),
    ];
  });
  if (!odgovor) return;
  const { minuta, novo } = odgovor;
  await app.spremeni((s, ob) => ({ prisotnosti: vmesOb(s.prisotnosti, odsekId, minuta, novo, ob) }), `${imeOdseka(app.stanje, novo ?? { vrsta: 'prazno' })} od ${izpisUre(minuta, pas)}`);
}

/** Razdeli zapis; `pripravi(stanje)` prej uveljavi še neshranjene popravke iz obrazca. Vrne true, če je razdeljen. */
export async function razdeliZapis(app, odsekId, pripravi) {
  const zdaj = app.zdaj();
  const stanje = { ...app.stanje, ...pripravi(app.stanje) };
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(stanje.prisotnosti, odsekId);
  const minuta = await izberiUro({
    naslov: 'Razdeli zapis',
    uvod: `${opisZapisa(stanje, odsekId, zdaj)}. Oba dela obdržita vse podatke; vsakega lahko nato popraviš.`,
    oznaka: 'Ura delitve',
    pas,
    razresi: znotraj(od, do_ ?? zdaj, pas, do_ === null ? zdaj : do_ - 1),
    razlozi: (m) => [{ besedilo: `${casi(od, m, pas)} in ${casi(m, do_, pas)}.` }],
  });
  if (minuta === undefined) return false;
  return app.spremeni((s, ob) => { const p = pripravi(s); return { ...p, prisotnosti: razdeli(p.prisotnosti, odsekId, minuta, ob) }; }, `Razdeljen zapis ${imeOdseka(stanje, odsek)} ob ${izpisUre(minuta, pas)}`);
}
