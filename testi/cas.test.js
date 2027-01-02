import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  minutaZdaj, pasNaprave, lokalno, danOd, minuteZaUro, kandidatiZaUro, preberiUro, razresiUro,
  premakniDan, danVTednu, isoTeden, izpisUre, izpisTrajanja, izpisUrMinut, izpisDneva, izpisDatuma,
} from '../js/cas.js';

const LJ = 'Europe/Ljubljana';
const m = (iso) => Math.floor(Date.parse(iso) / 60000);

describe('pretvorba med minuto in krajevno uro', () => {
  test('minutaZdaj odreže sekunde', () => {
    assert.equal(minutaZdaj(Date.parse('2026-12-31T09:05:59.999+01:00')), m('2026-12-31T09:05+01:00'));
  });

  test('pasNaprave vrne ime pasu', () => {
    assert.equal(typeof pasNaprave(), 'string');
    assert.ok(pasNaprave().length > 0);
  });

  test('lokalno upošteva zimski in poletni čas', () => {
    assert.deepEqual(lokalno(m('2026-01-15T23:30+01:00'), LJ), { leto: 2026, mesec: 1, dan: 15, ura: 23, minuta: 30 });
    assert.deepEqual(lokalno(m('2026-07-15T00:00+02:00'), LJ), { leto: 2026, mesec: 7, dan: 15, ura: 0, minuta: 0 });
  });

  test('danOd vrne krajevni datum, ne datuma UTC', () => {
    assert.equal(danOd(m('2027-01-01T00:30+01:00'), LJ), '2027-01-01');
    assert.equal(danOd(m('2027-01-01T00:30+01:00'), 'UTC'), '2026-12-31');
  });

  test('minuteZaUro vrne eno minuto za običajno uro', () => {
    assert.deepEqual(minuteZaUro('2026-12-31', 6, 55, LJ), [m('2026-12-31T06:55+01:00')]);
  });

  test('ura, ki je spomladi ni, nima minute', () => {
    assert.deepEqual(minuteZaUro('2026-03-29', 2, 30, LJ), []);
    assert.deepEqual(minuteZaUro('2026-03-29', 3, 0, LJ), [m('2026-03-29T03:00+02:00')]);
  });

  test('ura, ki je jeseni dvakrat, ima dve minuti v razmiku 60 minut', () => {
    assert.deepEqual(minuteZaUro('2026-10-25', 2, 30, LJ), [m('2026-10-25T02:30+02:00'), m('2026-10-25T02:30+01:00')]);
  });

  test('kandidatiZaUro najde isto uro na več datumih znotraj okna, z mejama vred', () => {
    const od = m('2026-12-30T22:00+01:00');
    const do_ = m('2026-12-31T22:00+01:00');
    assert.deepEqual(kandidatiZaUro(22, 0, od, do_, LJ), [od, do_]);
    assert.deepEqual(kandidatiZaUro(6, 0, od, do_, LJ), [m('2026-12-31T06:00+01:00')]);
    assert.deepEqual(kandidatiZaUro(21, 59, od, od + 10, LJ), []);
  });
});

describe('branje ure, kot jo vtipka uporabnik', () => {
  for (const [vnos, ura, minuta] of [
    ['7', 7, 0], ['07', 7, 0], ['23', 23, 0], ['705', 7, 5], ['0705', 7, 5], ['1505', 15, 5],
    ['7:05', 7, 5], ['15:05', 15, 5], ['15.05', 15, 5], ['15,05', 15, 5], [' 9:33 ', 9, 33], ['0:00', 0, 0],
  ]) test(`»${vnos}« je ${ura}:${String(minuta).padStart(2, '0')}`, () => assert.deepEqual(preberiUro(vnos), { ura, minuta }));

  for (const vnos of ['', '24', '24:00', '12:60', '1260', 'ob treh', '12345', '7:5', '-5', '1:2:3', null, undefined])
    test(`»${vnos}« ni ura`, () => assert.equal(preberiUro(vnos), null));
});

describe('razresiUro: iz vtipkane ure v natančen trenutek', () => {
  const okno = { od: m('2026-12-31T14:20+01:00'), do: m('2027-01-01T06:50+01:00') };

  test('brez bližine izbere prvo tako uro v oknu', () => {
    assert.deepEqual(razresiUro('1505', okno, LJ), { minuta: m('2026-12-31T15:05+01:00') });
    assert.deepEqual(razresiUro('0:30', okno, LJ), { minuta: m('2027-01-01T00:30+01:00') });
  });

  test('z bližino izbere najbližji datum', () => {
    const siroko = { od: m('2026-12-30T00:00+01:00'), do: m('2027-01-02T00:00+01:00'), blizu: m('2026-12-31T22:00+01:00') };
    assert.deepEqual(razresiUro('21:30', siroko, LJ), { minuta: m('2026-12-31T21:30+01:00') });
  });

  test('ura zunaj okna in neberljiv vnos sta napaki', () => {
    assert.deepEqual(razresiUro('14:00', okno, LJ), { napaka: 'izven' });
    assert.deepEqual(razresiUro('abc', okno, LJ), { napaka: 'oblika' });
  });

  test('ura, ki je spomladi ni, dobi svojo napako', () => {
    const noc = { od: m('2026-03-28T22:00+01:00'), do: m('2026-03-29T06:00+02:00') };
    assert.deepEqual(razresiUro('2:30', noc, LJ), { napaka: 'ni-ure' });
  });

  test('ura, ki je jeseni dvakrat, ponudi izbiro', () => {
    const noc = { od: m('2026-10-24T22:00+02:00'), do: m('2026-10-25T06:00+01:00') };
    assert.deepEqual(razresiUro('2:30', noc, LJ), { izbira: [m('2026-10-25T02:30+02:00'), m('2026-10-25T02:30+01:00')] });
  });

  test('če je v oknu samo ena od dveh enakih ur, izbire ni', () => {
    const noc = { od: m('2026-10-25T02:10+01:00'), do: m('2026-10-25T06:00+01:00') };
    assert.deepEqual(razresiUro('2:30', noc, LJ), { minuta: m('2026-10-25T02:30+01:00') });
  });
});

describe('datumi in tedni', () => {
  test('premakniDan gre čez mesec, leto in prestopni dan', () => {
    assert.equal(premakniDan('2026-12-31', 1), '2027-01-01');
    assert.equal(premakniDan('2028-02-28', 1), '2028-02-29');
    assert.equal(premakniDan('2026-03-29', -1), '2026-03-28');
  });

  test('danVTednu šteje od ponedeljka', () => {
    assert.equal(danVTednu('2026-12-28'), 1);
    assert.equal(danVTednu('2027-01-03'), 7);
  });

  test('isoTeden: prvi januar 2027 je še teden 53 leta 2026', () => {
    assert.deepEqual(isoTeden('2027-01-01'), { leto: 2026, teden: 53 });
    assert.deepEqual(isoTeden('2027-01-04'), { leto: 2027, teden: 1 });
    assert.deepEqual(isoTeden('2024-12-30'), { leto: 2025, teden: 1 });
  });
});

describe('izpis', () => {
  const N = '\u00A0';
  test('ura brez vodilne ničle, minute z njo', () => {
    assert.equal(izpisUre(m('2026-12-31T06:05+01:00'), LJ), '6:05');
    assert.equal(izpisUre(m('2026-12-31T00:00+01:00'), LJ), '0:00');
  });
  test('trajanje z besedo', () => {
    assert.equal(izpisTrajanja(0), `0${N}min`);
    assert.equal(izpisTrajanja(45), `45${N}min`);
    assert.equal(izpisTrajanja(480), `8${N}h`);
    assert.equal(izpisTrajanja(72), `1${N}h 12${N}min`);
  });
  test('trajanje za tabelo', () => {
    assert.equal(izpisUrMinut(45), '0:45');
    assert.equal(izpisUrMinut(1625), '27:05');
  });
  test('dan po slovensko', () => assert.equal(izpisDneva('2026-12-31'), 'četrtek, 31.\u00A012.\u00A02026'));
  test('datum brez dneva v tednu se ne prelomi', () => assert.equal(izpisDatuma('2026-03-09'), '9.\u00A03.\u00A02026'));
});
