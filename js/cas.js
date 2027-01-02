// Časovni pasovi, pretvorbe in izpis časa.
// Povsod v aplikaciji je čas celo število minut od 1. 1. 1970 UTC (»minuta«), zato premik ure
// ne more pokvariti trajanja: trajanje je vedno razlika dveh minut.
// Funkcije ne berejo ure same; trenutni čas dobijo kot argument.

const MINUT_V_DNEVU = 1440;
const DNEVI = ['ponedeljek', 'torek', 'sreda', 'četrtek', 'petek', 'sobota', 'nedelja'];
const NEDELJIVI = '\u00A0';

const dvomestno = (n) => String(n).padStart(2, '0');

export const minutaZdaj = (ms = Date.now()) => Math.floor(ms / 60000);

export const pasNaprave = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Ljubljana';

const oblikovalniki = new Map();
function oblikovalnik(pas) {
  if (!oblikovalniki.has(pas)) {
    oblikovalniki.set(pas, new Intl.DateTimeFormat('en-US', {
      timeZone: pas, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    }));
  }
  return oblikovalniki.get(pas);
}

export function lokalno(minuta, pas) {
  const deli = {};
  for (const { type, value } of oblikovalnik(pas).formatToParts(minuta * 60000)) deli[type] = Number(value);
  return { leto: deli.year, mesec: deli.month, dan: deli.day, ura: deli.hour, minuta: deli.minute };
}

export function danOd(minuta, pas) {
  const { leto, mesec, dan } = lokalno(minuta, pas);
  return `${leto}-${dvomestno(mesec)}-${dvomestno(dan)}`;
}

/** Datum 'YYYY-MM-DD' kot minuta polnoči, kot da bi bil v UTC. Samo za računanje z datumi. */
function datumKotUtc(dan) {
  const [leto, mesec, d] = dan.split('-').map(Number);
  return Date.UTC(leto, mesec - 1, d) / 60000;
}

/**
 * Vsi trenutki, ko je na ta dan na uri `ura:minuta`. Običajno eden; ob pomladnem premiku ure nobeden,
 * ob jesenskem dva. Preizkusimo odmik od UTC pred dnevom in po njem in obdržimo, kar se res ujema.
 */
export function minuteZaUro(dan, ura, minuta, pas) {
  const iskano = datumKotUtc(dan) + ura * 60 + minuta;
  const kotUtc = (m) => {
    const k = lokalno(m, pas);
    return Date.UTC(k.leto, k.mesec - 1, k.dan, k.ura, k.minuta) / 60000;
  };
  const najdene = new Set();
  for (const blizu of [iskano - MINUT_V_DNEVU, iskano + MINUT_V_DNEVU]) {
    const kandidat = iskano - (kotUtc(blizu) - blizu);
    if (kotUtc(kandidat) === iskano) najdene.add(kandidat);
  }
  return [...najdene].sort((a, b) => a - b);
}

function dneviVOknu(od, do_, pas) {
  const dnevi = [];
  for (let dan = danOd(od, pas), zadnji = danOd(do_, pas); dan <= zadnji; dan = premakniDan(dan, 1)) dnevi.push(dan);
  return dnevi;
}

export function kandidatiZaUro(ura, minuta, od, do_, pas) {
  return dneviVOknu(od, do_, pas)
    .flatMap((dan) => minuteZaUro(dan, ura, minuta, pas))
    .filter((m) => m >= od && m <= do_);
}

/** '7', '705', '1505', '15:05', '15.05' → { ura, minuta }; česar ni mogoče prebrati, je null. */
export function preberiUro(besedilo) {
  const deli = /^(\d{1,2})(?:[:.,]?(\d{2}))?$/.exec(String(besedilo ?? '').trim());
  if (!deli) return null;
  const ura = Number(deli[1]);
  const minuta = Number(deli[2] ?? 0);
  return ura <= 23 && minuta <= 59 ? { ura, minuta } : null;
}

/**
 * Iz vtipkane ure naredi natančen trenutek znotraj okna [od, do]. Datum izbere sam: najbližjega `blizu`,
 * če je podan, sicer prvega. Kadar ura ni enolična (jesenski premik), vrne obe možnosti in ne ugiba.
 */
export function razresiUro(besedilo, { od, do: do_, blizu }, pas) {
  const prebrano = preberiUro(besedilo);
  if (!prebrano) return { napaka: 'oblika' };
  const { ura, minuta } = prebrano;
  const kandidati = kandidatiZaUro(ura, minuta, od, do_, pas);
  if (kandidati.length === 0) {
    const ureNi = dneviVOknu(od, do_, pas).some((dan) => minuteZaUro(dan, ura, minuta, pas).length === 0);
    return { napaka: ureNi ? 'ni-ure' : 'izven' };
  }
  const izbrani = blizu === undefined
    ? kandidati[0]
    : kandidati.reduce((a, b) => (Math.abs(b - blizu) < Math.abs(a - blizu) ? b : a));
  const isti = kandidati.filter((k) => danOd(k, pas) === danOd(izbrani, pas));
  return isti.length === 2 ? { izbira: isti } : { minuta: izbrani };
}

export function premakniDan(dan, n) {
  return new Date((datumKotUtc(dan) + n * MINUT_V_DNEVU) * 60000).toISOString().slice(0, 10);
}

/** 1 = ponedeljek … 7 = nedelja */
export const danVTednu = (dan) => new Date(datumKotUtc(dan) * 60000).getUTCDay() || 7;

/** Teden po ISO 8601: pripada letu, v katerem je njegov četrtek. */
export function isoTeden(dan) {
  const cetrtek = premakniDan(dan, 4 - danVTednu(dan));
  const leto = Number(cetrtek.slice(0, 4));
  const dniOdNovegaLeta = (datumKotUtc(cetrtek) - datumKotUtc(`${leto}-01-01`)) / MINUT_V_DNEVU;
  return { leto, teden: Math.floor(dniOdNovegaLeta / 7) + 1 };
}

export function izpisUre(minuta, pas) {
  const k = lokalno(minuta, pas);
  return `${k.ura}:${dvomestno(k.minuta)}`;
}

export function izpisTrajanja(minut) {
  const ur = Math.floor(minut / 60);
  const ostanek = minut % 60;
  if (ur === 0) return `${ostanek}${NEDELJIVI}min`;
  return ostanek === 0 ? `${ur}${NEDELJIVI}h` : `${ur}${NEDELJIVI}h ${ostanek}${NEDELJIVI}min`;
}

export const izpisUrMinut = (minut) => `${Math.floor(minut / 60)}:${dvomestno(minut % 60)}`;

export function izpisDatuma(dan) {
  const [leto, mesec, d] = dan.split('-').map(Number);
  return `${d}.${NEDELJIVI}${mesec}.${NEDELJIVI}${leto}`;
}
export const izpisDneva = (dan) => `${DNEVI[danVTednu(dan) - 1]}, ${izpisDatuma(dan)}`;
