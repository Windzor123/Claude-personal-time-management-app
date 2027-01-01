// Kratka okna: »Začel sem prej«, »Končal sem prej«, odgovori na vprašanje o predolgem zapisu in razdelitev.

import { danOd, izpisDneva, izpisTrajanja, izpisUre, razresiUro } from './cas.js';
import { casi, imeOdseka, opisNapake } from './besedila.js';
import { gumb, h, izbiraEne, odpriOkno, poljeUre } from './gradniki.js';
import { najdi, odselOb, potrdi, premakniOdhod, primerjaj, razdeli, uredi, vmesOb } from './prisotnost.js';
import { razresiObdobje, razresiOdhod } from './vnos.js';

const KORAKI = [5, 15, 30, 60];

/** Kaj se bo zgodilo z drugimi zapisi: [{ besedilo: 'Izbriše: Planiranje, 9:50–10:00.', izbris: true }, …] */
export function posledice(stanje, potem, zdaj, pas, brezId) {
  const { izbrisani, spremenjeni } = primerjaj(stanje.prisotnosti, potem, zdaj);
  const drugi = (zapisi) => zapisi.filter((z) => z.odsek.id !== brezId);
  return [
    ...drugi(izbrisani).map((z) => ({ izbris: true, besedilo: `Izbriše: ${imeOdseka(stanje, z.odsek)}, ${casi(z.od, z.do, pas)}.` })),
    ...drugi(spremenjeni).map((z) => ({ besedilo: `${imeOdseka(stanje, z.odsek)} bo ${casi(z.od, z.do, pas)}, prej ${casi(z.prejOd, z.prejDo, pas)}.` })),
  ];
}

export const razlaga = (vrstice) => vrstice.map(({ besedilo, izbris }) => h('p', { class: izbris ? 'napaka' : 'tiho' }, besedilo));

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

  const napaka = (besedilo) => { minuta = null; polje.napacno(true); izid.replaceChildren(h('p', { class: 'napaka' }, besedilo)); };
  function preveri() {
    clearTimeout(odlog);
    polje.napacno(false);
    const vnos = polje.vrednost();
    const r = typeof vnos === 'number' ? { minuta: vnos } : razresi(vnos);
    if (r.izbira) {
      minuta = null;
      izid.replaceChildren(h('p', {}, 'To noč je bila ta ura dvakrat. Katera velja?'), h('div', { class: 'vrsta' },
        gumb('tipka nizka', 'Pred premikom ure', () => { polje.doloci(r.izbira[0]); preveri(); }),
        gumb('tipka nizka', 'Po premiku ure', () => { polje.doloci(r.izbira[1]); preveri(); })));
      return;
    }
    if (r.napaka) { napaka(opisNapake({ koda: r.napaka === 'izven' ? 'VRSTNI_RED' : r.napaka }, pas)); return; }
    try {
      const vrstice = razlozi(r.minuta);
      minuta = r.minuta;
      izid.replaceChildren(...razlaga([{ besedilo: izpisDneva(danOd(minuta, pas)) }, ...vrstice]));
    } catch (e) { napaka(opisNapake(e, pas)); }
  }
  return {
    element: h('div', { class: 'ura-z-razlago' }, h('div', { class: 'ob-polju' }, polje.element, potrdi && gumb('tipka nizka glavna', 'Potrdi', potrdi)), izid),
    minuta: () => { preveri(); return minuta; },
  };
}

/** Okno, ki vrne izbrano minuto: z enim dotikom na korak ali z vtipkano uro. */
const izberiUro = ({ naslov, uvod, koraki = [], oznaka = 'Ob točni uri', pas, razresi, razlozi }) => odpriOkno((odgovori) => {
  const ura = uraZRazlago(oznaka, pas, razresi, razlozi, () => { const m = ura.minuta(); if (m !== null) odgovori(m); });
  return [
    h('h1', {}, naslov),
    uvod && h('p', { class: 'tiho' }, uvod),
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
  const { prisotnost: { pas }, odsek, od } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const ime = imeOdseka(app.stanje, odsek);
  const minuta = await izberiUro({
    naslov: 'Začel sem prej',
    uvod: `${ime} zdaj teče od ${izpisUre(od, pas)}.`,
    koraki: koraki(od),
    pas,
    razresi: (besedilo) => { const r = razresiObdobje({ od: besedilo, do: null }, { blizu: od, staroTrajanje: zdaj - od, zdaj }, pas); return r.od === undefined ? r : { minuta: r.od }; },
    razlozi: (m) => posledice(app.stanje, uredi(app.stanje.prisotnosti, odsekId, { od: m }, zdaj), zdaj, pas, odsekId),
  });
  if (minuta === undefined) return;
  const ob = app.zdaj();
  await app.spremeni((s) => ({ prisotnosti: uredi(s.prisotnosti, odsekId, { od: minuta }, ob) }), { zdaj: ob, opis: `${ime} od ${izpisUre(minuta, pas)}` });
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
  if (minuta === undefined) return;
  const ob = app.zdaj();
  await app.spremeni((s) => ({ prisotnosti: premakniOdhod(s.prisotnosti, id, minuta, ob) }), { zdaj: ob, opis: `Konec dela ob ${izpisUre(minuta, pas)}` });
}

// ---------------------------------------------------------------- odgovori na vprašanje o predolgem zapisu

export function drzi(app, odsekId) {
  const zdaj = app.zdaj();
  return app.spremeni((s) => ({ prisotnosti: potrdi(s.prisotnosti, odsekId, zdaj) }), { zdaj, opis: 'Zapis potrjen' });
}

/** Ura znotraj zapisa; pri tekočem do zdaj. Datum je prvi mogoč po začetku, zato velja tudi za zapis, pozabljen čez vikend. */
const znotraj = (od, do_, pas) => (besedilo) => razresiUro(besedilo, { od: od + 1, do: do_ }, pas);

export async function odselSem(app, odsekId) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const minuta = await izberiUro({
    naslov: 'Odšel sem ob …',
    uvod: `${imeOdseka(app.stanje, odsek)} od ${izpisUre(od, pas)}, ${izpisDneva(danOd(od, pas))}.`,
    oznaka: 'Ura odhoda',
    pas,
    razresi: znotraj(od, do_ ?? zdaj, pas),
    razlozi: (m) => [{ besedilo: `Zapis bo dolg ${izpisTrajanja(m - od)}.` }],
  });
  if (minuta === undefined) return;
  const ob = app.zdaj();
  await app.spremeni((s) => ({ prisotnosti: odselOb(s.prisotnosti, odsekId, minuta, ob) }), { zdaj: ob, opis: `Odhod ob ${izpisUre(minuta, pas)}` });
}

export async function vmesDrugoDelo(app, odsekId) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const NE_VEM = 'ne-vem';
  const odgovor = await odpriOkno((odgovori) => {
    let novo;
    const napaka = h('p', { class: 'izid napaka', role: 'alert' });
    const ura = uraZRazlago('Od ure', pas, znotraj(od, do_ ?? zdaj, pas), (m) => [{ besedilo: `${imeOdseka(app.stanje, odsek)} bo ${casi(od, m, pas)}.` }]);
    const dejavnosti = app.stanje.dejavnosti.filter((d) => !d.skrita).map((d) => [{ vrsta: 'delo', dejavnost: d.id }, d.ime]);
    const moznosti = [...dejavnosti, [{ vrsta: 'odmor' }, 'Odmor'], ...(do_ === null ? [] : [[NE_VEM, 'Ne vem, pusti nezabeleženo']])];
    return [
      h('h1', {}, 'Vmes sem delal kaj drugega'),
      h('p', { class: 'tiho' }, `${imeOdseka(app.stanje, odsek)} od ${izpisUre(od, pas)}.`),
      ura.element,
      izbiraEne('Kaj sem delal potem', moznosti, undefined, (v) => { novo = v; napaka.textContent = ''; }),
      napaka,
      h('div', { class: 'vrsta' }, gumb('tipka sredinska', 'Prekliči', () => odgovori()), gumb('tipka glavna', 'Shrani', () => {
        const minuta = ura.minuta();
        if (minuta === null) return;
        if (!novo) { napaka.textContent = 'Izberi, kaj si delal potem.'; return; }
        odgovori({ minuta, novo: novo === NE_VEM ? null : novo });
      })),
    ];
  });
  if (!odgovor) return;
  const ob = app.zdaj();
  await app.spremeni((s) => ({ prisotnosti: vmesOb(s.prisotnosti, odsekId, odgovor.minuta, odgovor.novo, ob) }), {
    zdaj: ob, opis: `${imeOdseka(app.stanje, odgovor.novo ?? { vrsta: 'prazno' })} od ${izpisUre(odgovor.minuta, pas)}`,
  });
}

/** Vprašanje za zapis, ki se je medtem že končal: nov zapis teče, odgovor lahko počaka. */
export async function vprasajOKoncanem(app, { odsekId, od, do: do_ }) {
  const { prisotnost: { pas }, odsek } = najdi(app.stanje.prisotnosti, odsekId);
  const izbrano = await odpriOkno((odgovori) => [
    h('h1', {}, `${imeOdseka(app.stanje, odsek)}, ${casi(od, do_, pas)}`),
    h('p', {}, `Zapis traja ${izpisTrajanja(do_ - od)} brez vmesnega dotika. Ali drži?`),
    h('div', { class: 'izbire' },
      gumb('tipka', 'Drži', () => odgovori(drzi)),
      gumb('tipka', 'Odšel sem ob …', () => odgovori(odselSem)),
      gumb('tipka', 'Vmes sem delal kaj drugega', () => odgovori(vmesDrugoDelo)),
      gumb('tipka konec', 'Odgovorim pozneje', () => odgovori())),
  ]);
  await izbrano?.(app, odsekId);
}

export async function razdeliZapis(app, odsekId, pripravi = (s) => ({ prisotnosti: s.prisotnosti })) {
  const { prisotnost: { pas }, odsek, od, do: do_ } = najdi(app.stanje.prisotnosti, odsekId);
  const zdaj = app.zdaj();
  const ime = imeOdseka(app.stanje, odsek);
  const minuta = await izberiUro({
    naslov: 'Razdeli zapis',
    uvod: `${ime}, ${do_ === null ? `teče od ${izpisUre(od, pas)}` : casi(od, do_, pas)}. Oba dela obdržita vse podatke; vsakega lahko nato popraviš.`,
    oznaka: 'Ura delitve',
    pas,
    razresi: znotraj(od, do_ === null ? zdaj : do_ - 1, pas),
    razlozi: (m) => [{ besedilo: `${casi(od, m, pas)} in ${do_ === null ? `od ${izpisUre(m, pas)} naprej` : casi(m, do_, pas)}.` }],
  });
  if (minuta === undefined) return false;
  const ob = app.zdaj();
  return app.spremeni((s) => { const p = pripravi(s); return { ...p, prisotnosti: razdeli(p.prisotnosti, odsekId, minuta, ob) }; }, { zdaj: ob, opis: `${ime} razdeljeno ob ${izpisUre(minuta, pas)}` });
}
