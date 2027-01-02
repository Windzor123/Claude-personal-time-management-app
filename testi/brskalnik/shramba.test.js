import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { pripraviOkolje } from './okolje.js';

let okolje;
let stran;
const novaStran = async () => {
  const s = await okolje.kontekst.newPage();
  await s.goto(`${okolje.naslov}prazna`);
  await s.evaluate(async () => {
    Object.assign(window, await import('./js/shramba.js'), await import('./js/stanje.js'), await import('./js/prisotnost.js'));
    window.T0 = Math.floor(Date.parse('2026-12-31T07:00:00+01:00') / 60000);
    /** dotik dejavnosti `d` minut po 7. uri; d = null je konec dela */
    window.dotik = (d, kaj) => (s) => uveljavi(s, (x) => ({
      prisotnosti: kaj === null ? konecDela(x.prisotnosti, T0 + d) : preklopi(x.prisotnosti, { vrsta: 'delo', dejavnost: kaj }, T0 + d, 'Europe/Ljubljana'),
    }), { zdaj: T0 + d, opis: `${kaj}` });
    window.opis = (s) => s.prisotnosti.map((p) => `${p.odseki.map((o) => `${o.zacetek - T0} ${o.dejavnost ?? o.vrsta}`).join(' · ')} → ${p.konec === null ? '…' : p.konec - T0}`);
    window.koda = (obljuba) => obljuba.then(() => 'brez napake', (e) => e.koda ?? e.name);
  });
  return s;
};

describe('shramba v telefonu', { timeout: 120_000 }, () => {
  before(async () => { okolje = await pripraviOkolje(); });
  after(async () => { await okolje.pospravi(); });
  beforeEach(async () => {
    for (const s of okolje.kontekst.pages().slice(1)) await s.close();
    stran = await novaStran();
    await stran.evaluate(() => new Promise((ok, ne) => { const r = indexedDB.deleteDatabase('delovni-cas'); r.onsuccess = ok; r.onerror = ne; r.onblocked = () => ne(new Error('baza je še odprta')); }));
  });

  test('prvi zagon da prazno stanje z začetnimi dejavnostmi', async () => {
    const r = await stran.evaluate(async () => { const b = await odpriShrambo(); return [b.stanje.prisotnosti, b.stanje.dejavnosti.length]; });
    assert.deepEqual(r, [[], 8]);
  });

  test('sprememba je zapisana in jo prebere nova povezava', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(0, 'planiranje'));
      await a.izvedi(dotik(60, 'sestanek'));
      await a.izvedi(dotik(90, null));
      const b = await odpriShrambo();
      return { opis: opis(b.stanje), enako: JSON.stringify(a.stanje) === JSON.stringify(b.stanje), razveljavi: b.stanje.razveljavi.opis };
    });
    assert.deepEqual(r, { opis: ['0 planiranje · 60 sestanek → 90'], enako: true, razveljavi: 'null' });
  });

  test('zavrnjena sprememba ne pusti sledi ne v pomnilniku ne v bazi', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(0, 'planiranje'));
      await a.izvedi(dotik(60, 'sestanek'));
      const id = a.stanje.prisotnosti[0].odseki[1].id;
      const prej = JSON.stringify(a.stanje);
      const izbrise = (s) => uveljavi(s, (x) => ({ prisotnosti: uredi(x.prisotnosti, id, { od: T0 - 5 }, T0 + 70) }), { zdaj: T0 + 70, opis: '' });
      const napaka = await koda(a.izvedi(izbrise));
      const b = await odpriShrambo();
      return [napaka, JSON.stringify(a.stanje) === prej, JSON.stringify(b.stanje) === prej, await koda(a.izvedi(dotik(80, 'nabava')))];
    });
    assert.deepEqual(r, ['POTRDI_IZBRIS', true, true, 'brez napake']);
  });

  test('zapis, dodan za nazaj, je tudi po ponovnem branju pred kasnejšimi', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(600, 'planiranje'));
      await a.izvedi((s) => uveljavi(s, (x) => ({
        prisotnosti: dodaj(x.prisotnosti, { vrsta: 'delo', dejavnost: 'sestanek' }, T0, T0 + 60, T0 + 610, 'Europe/Ljubljana'),
      }), { zdaj: T0 + 610, opis: '' }));
      return [opis(a.stanje), opis((await odpriShrambo()).stanje)];
    });
    const poVrsti = ['0 sestanek → 60', '600 planiranje → …'];
    assert.deepEqual(r, [poVrsti, poVrsti]);
  });

  test('rešeni podatki so po vrsti, tudi če je katera vrstica okvarjena', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(600, 'planiranje'));
      await a.izvedi((s) => uveljavi(s, (x) => ({
        prisotnosti: dodaj(x.prisotnosti, { vrsta: 'delo', dejavnost: 'sestanek' }, T0, T0 + 60, T0 + 610, 'Europe/Ljubljana'),
      }), { zdaj: T0 + 610, opis: '' }));
      await new Promise((ok) => {
        indexedDB.open('delovni-cas').onsuccess = ({ target: { result: baza } }) => {
          const tx = baza.transaction('prisotnosti', 'readwrite');
          tx.objectStore('prisotnosti').put({ id: 2 }); // vrstica brez zapisov, po id-ju med njima
          tx.oncomplete = () => { baza.close(); ok(); };
        };
      });
      return (await resiPodatke()).prisotnosti.map((p) => p.odseki?.[0].dejavnost ?? 'okvara');
    });
    assert.deepEqual(r, ['sestanek', 'planiranje', 'okvara']);
  });

  test('hitri zaporedni dotiki se izvedejo vsi in po vrsti', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await Promise.all(['planiranje', 'sestanek', 'nabava', 'nadzor'].map((d, i) => a.izvedi(dotik(i, d))));
      return opis((await odpriShrambo()).stanje);
    });
    assert.deepEqual(r, ['0 planiranje · 1 sestanek · 2 nabava · 3 nadzor → …']);
  });

  test('drugo okno sproti dobi spremembo', async () => {
    const druga = await novaStran();
    await stran.evaluate(async () => { window.a = await odpriShrambo(); });
    await druga.evaluate(async () => {
      window.b = await odpriShrambo();
      window.obvestilo = new Promise((ok) => { b.naSpremembo(ok); });
    });
    await stran.evaluate(() => a.izvedi(dotik(0, 'planiranje')));
    assert.deepEqual(await druga.evaluate(async () => { await obvestilo; return opis(b.stanje); }), ['0 planiranje → …']);
  });

  test('sprememba v zastarelem oknu se izračuna iz svežih podatkov', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      const b = await odpriShrambo();
      const prvi = a.izvedi(dotik(0, 'planiranje')); // b o tem še ne ve
      const drugi = b.izvedi(dotik(30, 'sestanek'));
      await Promise.all([prvi, drugi]);
      return opis((await odpriShrambo()).stanje);
    });
    assert.deepEqual(r, ['0 planiranje · 30 sestanek → …']);
  });

  test('osvezi prebere spremembo, za katero okno ni dobilo obvestila', async () => {
    const r = await stran.evaluate(async () => {
      const Kanal = window.BroadcastChannel;
      delete window.BroadcastChannel;
      const a = await odpriShrambo();
      const b = await odpriShrambo();
      window.BroadcastChannel = Kanal;
      await a.izvedi(dotik(0, 'planiranje'));
      const prej = opis(b.stanje);
      await b.osvezi();
      return [prej, opis(b.stanje)];
    });
    assert.deepEqual(r, [[], ['0 planiranje → …']]);
  });

  test('izgubljeno povezavo odpre znova', async () => {
    const r = await stran.evaluate(async () => {
      const odpri = indexedDB.open.bind(indexedDB);
      const povezave = [];
      indexedDB.open = (...x) => { const z = odpri(...x); z.addEventListener('success', () => povezave.push(z.result)); return z; };
      const a = await odpriShrambo();
      await a.izvedi(dotik(0, 'planiranje'));
      povezave.at(-1).close();
      await a.izvedi(dotik(10, 'sestanek'));
      return [opis(a.stanje), povezave.length];
    });
    assert.deepEqual(r, [['0 planiranje · 10 sestanek → …'], 2]);
  });

  test('ukaza, ki se je ob napaki vendarle shranil, ne izvede dvakrat', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(0, 'planiranje'));
      await a.izvedi(dotik(10, 'sestanek'));
      // prva transakcija se zapiše, okno pa za to ne izve
      const izvirna = IDBDatabase.prototype.transaction;
      let prvic = true;
      IDBDatabase.prototype.transaction = function (...x) {
        const tx = izvirna.apply(this, x);
        if (prvic && x[1] === 'readwrite') {
          prvic = false;
          Object.defineProperty(tx, 'oncomplete', { set() { tx.addEventListener('complete', () => tx.onabort()); } });
        }
        return tx;
      };
      await a.izvedi((s) => razveljavi(s, T0 + 11)); // dvakratna razveljavitev bi spremembo ponovila
      return opis((await odpriShrambo()).stanje);
    });
    assert.deepEqual(r, ['0 planiranje → …']);
  });

  test('trajna napaka je prijavljena, stanje pa ostane', async () => {
    const r = await stran.evaluate(async () => {
      const a = await odpriShrambo();
      await a.izvedi(dotik(0, 'planiranje'));
      const izvirni = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = () => { throw new DOMException('Ni prostora', 'QuotaExceededError'); };
      const napaka = await a.izvedi(dotik(10, 'sestanek')).then(() => null, (e) => [e.koda, e.podatki.vzrok]);
      IDBObjectStore.prototype.put = izvirni;
      return [napaka, opis(a.stanje), opis((await odpriShrambo()).stanje)];
    });
    assert.deepEqual(r, [['SHRAMBA', 'QuotaExceededError'], ['0 planiranje → …'], ['0 planiranje → …']]);
  });

  test('shramba, ki se ne odzove, javi napako, namesto da bi aplikacija obvisela', async () => {
    const r = await stran.evaluate(async () => {
      const pocasna = window.setTimeout;
      window.setTimeout = (f, ms) => pocasna(f, ms / 100);
      indexedDB.open = () => ({});
      return odpriShrambo().then(() => null, (e) => [e.koda, e.podatki.vzrok]);
    });
    assert.deepEqual(r, ['SHRAMBA', 'TimeoutError']);
  });

  test('odprto okno ne zadrži nadgradnje baze v drugem oknu', async () => {
    const r = await stran.evaluate(async () => {
      await odpriShrambo();
      return new Promise((ok) => {
        const zahteva = indexedDB.open('delovni-cas', 2);
        zahteva.onsuccess = () => { zahteva.result.close(); ok('odprta'); };
        zahteva.onblocked = () => ok('zadržana');
      });
    });
    assert.equal(r, 'odprta');
  });

  test('podatki preživijo zaprt brskalnik', async () => {
    await stran.evaluate(async () => { await (await odpriShrambo()).izvedi(dotik(0, 'planiranje')); });
    await okolje.zapriBrskalnik();
    await okolje.odpriBrskalnik();
    stran = await novaStran();
    assert.deepEqual(await stran.evaluate(async () => opis((await odpriShrambo()).stanje)), ['0 planiranje → …']);
  });
});
