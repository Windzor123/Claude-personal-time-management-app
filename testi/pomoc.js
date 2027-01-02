// Pomožne funkcije za teste. Čas pišemo kot '9:05' na osnovni dan, '+1 0:30' na naslednji in '-1 22:00' na prejšnji dan.
import assert from 'node:assert/strict';

export const LJ = 'Europe/Ljubljana';
export const DAN = '2026-12-31'; // četrtek, zimski čas (UTC+1)

export const m = (iso) => Math.floor(Date.parse(iso) / 60000);

export function u(zapis) {
  const [, premik = '0', ura, minuta] = /^(?:([+-]\d) )?(\d{1,2}):(\d{2})$/.exec(zapis);
  return m(`${DAN}T00:00+01:00`) + Number(premik) * 1440 + Number(ura) * 60 + Number(minuta);
}

export const delo = (dejavnost, ostalo = {}) => ({ vrsta: 'delo', dejavnost, ...ostalo });
export const ODMOR = { vrsta: 'odmor' };

/** Berljiv povzetek stanja: '6:55 admin · 7:10 plan! · 9:00 (odmor) · 9:15 (prazno) → 15:05' */
export function opis(prisotnosti) {
  const izhodisce = u('0:00');
  const ura = (minuta) => {
    const od = minuta - izhodisce;
    const dni = Math.floor(od / 1440);
    const t = od - dni * 1440;
    return `${dni ? `${dni > 0 ? '+' : ''}${dni} ` : ''}${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  const ime = (o) => (o.vrsta !== 'delo'
    ? `(${o.vrsta})`
    : o.dejavnost + (o.izredno ? '!' : '') + (o.predam ? '^' : '') + (o.predmet ? `#${o.predmet}` : '') + (o.opomba ? `"${o.opomba}"` : ''))
    + (o.nepotrjeno ? '?' : '');
  return prisotnosti.map((p) => `${p.odseki.map((o) => `${ura(o.zacetek)} ${ime(o)}`).join(' · ')} → ${p.konec === null ? '…' : ura(p.konec)}`);
}

export function zamrzni(vrednost) {
  if (vrednost && typeof vrednost === 'object' && !Object.isFrozen(vrednost)) {
    Object.freeze(vrednost);
    Object.values(vrednost).forEach(zamrzni);
  }
  return vrednost;
}

export function napaka(koda, podatki) {
  return (e) => {
    assert.equal(e.koda, koda, `pričakovana napaka ${koda}, dobljena ${e.koda ?? e.stack}`);
    if (podatki) assert.deepEqual(e.podatki, podatki);
    return true;
  };
}
