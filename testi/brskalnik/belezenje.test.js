// Zaslon »Zdaj«: vsak preizkus se dotika zaslona kot uporabnik in nato prebere bazo.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { doklerNeVelja, odpriAplikacijo, zaPreizkuse } from './okolje.js';

const vpisiStroj = async (a, ime) => { await a.stran.getByLabel('Projekt ali stroj').fill(ime); await a.tapni('Shrani'); await a.zaprtoOkno(); };
const PODROBNOSTI = 'Dodaj projekt, stroj ali opombo';

describe('beleženje', { timeout: 180_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();

  test('preklop je en dotik, oznaka izredno še en', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:55', 'Planiranje'], ['7:10', 'Sestanek'], ['7:12', 'Izredno'], ['7:30']);
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '7:10 Sestanek izredno', '…']);
    assert.equal(await a.naslovZaslona(), 'Sestanek');
    assert.equal(await a.cas(), '20 min, od 7:10');
    assert.equal(await a.gumb('Sestanek').getAttribute('aria-pressed'), 'true');
    assert.equal(await a.gumb('Planiranje').getAttribute('aria-pressed'), 'false');
  });

  test('prvi dotik je prihod, »Konec dela« odhod; brez prihoda Odmor in Konec dela nista mogoča', async (t) => {
    const a = await zacni(t);
    assert.equal(await a.naslovZaslona(), 'Zdaj se nič ne beleži');
    assert.deepEqual([await a.gumb('Odmor').isDisabled(), await a.gumb('Konec dela').isDisabled()], [true, true]);
    await a.dan(['6:55', 'Vzdrževalna dela'], ['9:30', 'Odmor'], ['10:00', 'Vzdrževalna dela'], ['11:00', 'Konec dela']);
    assert.deepEqual(await a.zapisi(), ['6:55 Vzdrževalna dela', '9:30 odmor', '10:00 Vzdrževalna dela', '→ 11:00']);
    assert.deepEqual((await a.vrstice('#tekoci')).slice(0, 2), ['Konec dela ob 11:00', 'Danes 3 h 35 min dela.']);
    assert.deepEqual([await a.gumb('Odmor').isDisabled(), await a.gumb('Konec dela').isDisabled()], [true, true]);
  });

  test('po odhodu še 12 ur ponuja »Končal sem prej«, nato pove datum zadnjega odhoda; po polnoči pove, za kateri dan so ure', async (t) => {
    const a = await zacni(t, '2026-12-30 7:00');
    await a.dan(['7:00', 'Planiranje', 'Izredno'], ['15:05', 'Konec dela'], ['2026-12-31 3:05']);
    assert.deepEqual(await a.vrstice('#tekoci'), ['Konec dela ob 15:05', 'Sreda, 30. 12. 2026: 8 h 5 min dela, od tega izredno 8 h 5 min.', 'Končal sem prej']);
    await a.ob('3:06');
    assert.deepEqual(await a.vrstice('#tekoci'), ['Zdaj se nič ne beleži', 'Zadnji odhod: sreda, 30. 12. 2026, ob 15:05.']);
  });

  test('na iPhonu v Safariju pred prvim zapisom napoti na začetni zaslon, ker ima aplikacija tam svojo shrambo', async (t) => {
    const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
    const vSafariju = await zacni(t, undefined, { userAgent });
    const zIkone = await zacni(t, undefined, { userAgent, priprava: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
    assert.deepEqual([await vSafariju.naslovZaslona(), await zIkone.naslovZaslona()], ['Aplikacijo najprej dodaj na začetni zaslon', 'Zdaj se nič ne beleži']);
  });

  test('ploščice se v nobenem stanju ne premaknejo in vse je na enem zaslonu', async (t) => {
    const a = await zacni(t, '2026-12-20 7:00');
    const lega = () => a.stran.evaluate(() => [...document.querySelectorAll('.ploscice button')].map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(' '); }).join('; '));
    const zacetna = await lega();
    const preveri = async (kdaj) => {
      assert.equal(await lega(), zacetna, kdaj);
      assert.ok(await a.stran.locator('main').evaluate((e) => e.scrollHeight <= e.clientHeight), `${kdaj}: zaslon se ne sme pomikati`);
    };
    let minuta = 0;
    for (const ime of await a.stran.locator('#ploscice button').allInnerTexts()) {
      await a.dan([`7:${String(++minuta).padStart(2, '0')}`, ime.replace('\n', ' ')]);
      await preveri(ime);
    }
    await a.dan(['7:20', 'Izredno']); await preveri('izredno');
    await a.dan(['7:21', 'Lahko predam']); await preveri('lahko predam');
    await a.dan(['7:22', 'Odmor']); await preveri('odmor');
    await a.dan(['7:30', 'Sestanek'], ['11:45']); await preveri('vprašanje po štirih urah');
    await a.dan(['11:46', 'Planiranje']); await preveri('vprašanje za končan zapis');
    await a.dan(['12:00', 'Konec dela']); await preveri('konec dela');
    await a.ob('2026-12-21 0:00'); await preveri('konec dela, po polnoči');
    await a.ob('2026-12-21 7:00'); await preveri('naslednje jutro');
    await a.dan(['2026-12-31 7:00', 'Sestanek'], ['11:00']);
    assert.equal(await a.stran.locator('#obvestila button').count(), 1);
    await preveri('vprašanje in opozorilo za kopijo');
  });

  test('dotik dejavnosti, ki že teče, samo odpre njen zapis', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:55', 'Planiranje'], ['7:30', 'Planiranje']);
    assert.equal(await a.okno().getByRole('heading').textContent(), 'Tekoči zapis');
    await a.tapni('Prekliči');
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '…']);
  });

  test('»Nov zapis od zdaj« je prvi v oknu in začne nov zapis iste dejavnosti', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:55', 'Sestanek'], ['7:30', 'Sestanek']);
    const visina = async (e) => (await e.boundingBox()).y;
    assert.ok(await visina(a.gumb('Nov zapis od zdaj')) < await visina(a.stran.getByLabel('Začetek (prihod)')));
    await a.tapni('Nov zapis od zdaj');
    await a.stran.getByLabel('Opomba').fill('drugi sestanek');
    await a.tapni('Shrani');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['6:55 Sestanek', '7:30 Sestanek drugi sestanek', '…']);
  });

  test('»Nov zapis od zdaj« upošteva popravke, ki so že v obrazcu', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:55', 'Sestanek'], ['7:30', 'Sestanek']);
    await a.izberi('Nadzor izvajalcev');
    await a.stran.getByLabel('Opomba').fill('prvi del');
    await a.tapni('Nov zapis od zdaj', 'Prekliči');
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['6:55 Nadzor izvajalcev prvi del', '7:30 Nadzor izvajalcev', '…']);
    assert.equal(await a.sporocilo(), 'Nadzor izvajalcev od 7:30');
  });

  test('sporočilo pove, kaj se je res zgodilo', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['7:20', 'Sestanek', 'Planiranje']);
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…'], 'vrnitev v isti minuti');
    assert.equal(await a.sporocilo(), 'Planiranje od 7:00');
    await a.tapni('Izredno');
    assert.equal(await a.sporocilo(), 'Izredno od 7:00');
    await a.tapni('Izredno');
    assert.equal(await a.sporocilo(), 'Ni več izredno');
    await a.tapni('Lahko predam');
    assert.equal(await a.sporocilo(), 'Lahko predam od 7:00');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje predam', '…']);
    await a.tapni('Lahko predam');
    assert.equal(await a.sporocilo(), 'Ne predam');
    await a.dan(['7:30', 'Sestanek'], ['7:29', 'Odmor']); // telefon je vmes uro popravil za minuto nazaj
    assert.equal(await a.sporocilo(), 'Odmor od 7:30');
    await a.dan(['7:40', 'Sestanek'], ['7:39', 'Konec dela']);
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '7:30 odmor', '→ 7:40']);
    assert.equal(await a.sporocilo(), 'Konec dela ob 7:40');
    await a.dan(['12:00', 'Sestanek', 'Konec dela']);
    assert.equal(await a.sporocilo(), 'Prihod preklican', 'prihod in odhod v isti minuti');
  });

  test('»Razveljavi« vrne stanje pred dotikom, »Ponovi« ga povrne; po eni uri ni več na voljo', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['7:30', 'Konec dela', 'Razveljavi']);
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
    assert.equal(await a.sporocilo(), 'Razveljavljeno: Konec dela ob 7:30');
    await a.tapni('Ponovi');
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '→ 7:30']);
    await a.ob('8:31');
    assert.equal(await a.gumb('Razveljavi').count(), 0);
    assert.equal(await a.sporocilo(), 'četrtek, 31. 12. 2026');
  });

  test('»Nadaljuj« z enim dotikom vrne prejšnje opravilo z oznako in strojem', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Vzdrževalna dela', 'Izredno', PODROBNOSTI]);
    await vpisiStroj(a, 'Stroj A');
    await a.dan(['8:00', 'Planiranje'], ['8:10', 'Sestanek']);
    assert.deepEqual(await a.vrstice('#prehod'), ['Nadaljuj', 'Planiranje', 'Nadaljuj: Vzdrževalna dela', 'Stroj A']);
    assert.deepEqual(await a.stran.locator('#prehod button').evaluateAll((g) => g.map((b) => b.querySelectorAll('.znak.izredno').length)), [0, 1], 'izredno pove barvni znak');
    await a.dan(['8:30', 'Nadaljuj: Vzdrževalna dela, Stroj A, izredno']);
    assert.deepEqual(await a.zapisi(), ['7:00 Vzdrževalna dela izredno Stroj A', '8:00 Planiranje', '8:10 Sestanek', '8:30 Vzdrževalna dela izredno Stroj A', '…']);
  });

  test('projekt ali stroj vpišeš enkrat, nato ga izbereš z dotikom', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Vzdrževalna dela', PODROBNOSTI]);
    await vpisiStroj(a, 'Linija 1');
    await a.dan(['8:00', 'Nadzor izvajalcev', PODROBNOSTI, 'Linija 1', 'Shrani']);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Vzdrževalna dela Linija 1', '8:00 Nadzor izvajalcev Linija 1', '…']);
    assert.equal((await a.stanje()).predmeti.length, 1);
    assert.equal(await a.stran.locator('.podrobnosti').innerText(), 'Linija 1');
  });

  test('predlogi strojev so vidni tudi, kadar je eden že vpisan; tipkanje jih zoži', async (t) => {
    const a = await zacni(t);
    for (const [ura, stroj] of [['7:00', 'Linija 1'], ['8:00', 'Linija 2'], ['9:00', 'Peč']]) {
      await a.dan([ura, 'Vzdrževalna dela'], [ura.replace(':00', ':01'), stroj === 'Linija 1' ? PODROBNOSTI : 'Nov zapis od zdaj']);
      await vpisiStroj(a, stroj);
    }
    await a.tapni('Peč');
    const polje = a.stran.getByLabel('Projekt ali stroj');
    const predlogi = () => a.okno().locator('.polje .moznosti button').allInnerTexts();
    assert.deepEqual([await polje.inputValue(), await predlogi()], ['Peč', ['Linija 2', 'Linija 1']]);
    await a.dotakni(polje);
    await a.stran.keyboard.type('lin'); // staro ime je ob dotiku izbrano, zato ga tipkanje nadomesti
    assert.deepEqual([await polje.inputValue(), await predlogi()], ['lin', ['Linija 2', 'Linija 1']]);
    await a.stran.keyboard.type('ija 1');
    assert.deepEqual(await predlogi(), [], 'že vpisanega ne ponuja');
  });

  test('»Šele od zdaj« pusti prejšnji del zapisa načrtovan; ponudi se samo takoj po vklopu', async (t) => {
    const a = await zacni(t);
    const ponujen = () => a.gumb('Šele od zdaj').count();
    await a.dan(['7:00', 'Sestanek', 'Izredno']);
    assert.equal(await ponujen(), 0, 'v minuti začetka ni česa razdeliti');
    await a.dan(['7:10', 'Izredno', 'Izredno'], ['7:15']);
    assert.equal(await ponujen(), 1);
    await a.ob('7:16');
    assert.equal(await ponujen(), 0, 'po petih minutah bi »zdaj« pomenil nekaj drugega');
    await a.dan(['7:40', 'Izredno', 'Izredno', 'Šele od zdaj']);
    assert.deepEqual(await a.zapisi(), ['7:00 Sestanek', '7:40 Sestanek izredno', '…']);
    assert.equal(await ponujen(), 0);
    assert.equal(await a.sporocilo(), 'Izredno od 7:40');
  });

  test('»Šele od zdaj« ob izklopu: prejšnji del ostane izreden', async (t) => {
    const a = await zacni(t);
    await a.dan(['8:00', 'Vzdrževalna dela', 'Izredno'], ['10:30', 'Izredno']);
    assert.equal(await a.sporocilo(), 'Ni več izredno');
    await a.tapni('Šele od zdaj');
    assert.deepEqual(await a.zapisi(), ['8:00 Vzdrževalna dela izredno', '10:30 Vzdrževalna dela', '…']);
    assert.equal(await a.sporocilo(), 'Načrtovano od 10:30');
  });

  test('čas teče tudi brez dotika in se po ponovnem zagonu ne spremeni', async (t) => {
    const prva = await zacni(t);
    await prva.dan(['7:00', 'Planiranje'], ['7:59']);
    assert.equal(await prva.cas(), '59 min, od 7:00');
    const [kontekst, naslov] = [prva.stran.context(), prva.stran.url()];
    await prva.stran.close();
    const a = await odpriAplikacijo(kontekst, naslov, '2026-12-31 10:12');
    assert.equal(await a.cas(), '3 h 12 min, od 7:00');
    // Minutna osvežitev: ura v brskalniku teče, uporabnik se telefona ne dotakne.
    await a.stran.clock.setSystemTime(new Date('2026-12-31T10:25:30+01:00'));
    await a.stran.clock.runFor(61_000);
    assert.match(await a.cas(), /^3 h 2[56] min, od 7:00$/);
    // Med dotikom se gumb pod prstom ne sme zamenjati.
    const gumb = await a.gumb('Začel sem prej').elementHandle();
    await gumb.dispatchEvent('pointerdown');
    await a.stran.clock.runFor(121_000);
    assert.ok(await gumb.evaluate((e) => e.isConnected));
    await gumb.dispatchEvent('pointerup');
    await a.stran.clock.runFor(1000);
    assert.match(await a.cas(), /^3 h 2[89] min, od 7:00$/);
    assert.deepEqual(a.napake, []);
  });

  test('osvežitev ohrani fokus in sporočila ne razglasi še enkrat', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje']);
    await a.gumb('Začel sem prej').focus();
    await a.stran.evaluate(() => { window.sprememb = 0; new MutationObserver(() => { window.sprememb += 1; }).observe(document.getElementById('sporocilo'), { childList: true, characterData: true, subtree: true }); });
    await a.ob('7:05');
    assert.equal(await a.cas(), '5 min, od 7:00');
    assert.deepEqual(await a.stran.evaluate(() => [document.activeElement.textContent, window.sprememb]), ['Začel sem prej', 0]);
  });

  test('sprememba v enem oknu se pokaže v drugem', async (t) => {
    const a = await zacni(t);
    const drugo = await odpriAplikacijo(a.stran.context(), a.stran.url(), '2026-12-31 7:00');
    await a.dan(['7:00', 'Planiranje']);
    await drugo.stran.locator('#tekoci h1', { hasText: 'Planiranje' }).waitFor();
    await drugo.tapni('Sestanek');
    assert.deepEqual(await a.zapisi(), ['7:00 Sestanek', '…'], 'dotik v isti minuti nadomesti prejšnjega');
    assert.deepEqual(drugo.napake, []);
  });

  test('okno pove, če je zapis medtem končalo ali izbrisalo drugo okno', async (t) => {
    const a = await zacni(t);
    const drugo = await odpriAplikacijo(a.stran.context(), a.stran.url(), '2026-12-31 7:00');
    await a.dan(['7:00', 'Planiranje'], ['8:00', 'Sestanek', 'Začel sem prej']);
    await drugo.dan(['8:10', 'Konec dela']);
    await a.dan(['8:12', /^5 min/]);
    await a.zaprtoOkno();
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '7:55 Sestanek', '→ 8:10']);
    assert.equal(await a.sporocilo(), 'Sestanek 7:55–8:10');

    await a.dan(['8:20', 'Planiranje'], ['12:30', 'Dan']);
    await a.dotakni(a.stran.locator('.zapis', { hasText: 'od 8:20' }));
    await drugo.dan(['12:31', 'Dan']);
    await drugo.dotakni(drugo.gumb('Izbriši cel prihod–odhod').last());
    await drugo.tapni('Izbriši');
    await a.tapni('Odšel sem ob …');
    await a.okno().getByText('Ta zapis ne obstaja več. Morda je bil spremenjen v drugem oknu.').waitFor();
    assert.deepEqual([a.napake.splice(0), drugo.napake], [['NI_ODSEKA'], []]);
  });

  test('ob vrnitvi v aplikacijo prebere, kar se je medtem spremenilo v bazi', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje']);
    const drugje = await a.stran.context().newPage();
    await drugje.goto(`${a.stran.url()}prazna`);
    await drugje.evaluate(async (zdaj) => {
      delete window.BroadcastChannel; // zamrznjeno okno obvestila ne dobi
      const [{ odpriShrambo }, { uveljavi }, { preklopi }] = await Promise.all([import('./js/shramba.js'), import('./js/stanje.js'), import('./js/prisotnost.js')]);
      const shramba = await odpriShrambo();
      await shramba.izvedi((s) => uveljavi(s, (x) => ({ prisotnosti: preklopi(x.prisotnosti, { vrsta: 'delo', dejavnost: 'sestanek' }, zdaj, 'Europe/Ljubljana') }), { zdaj, opis: '' }));
    }, Date.parse('2026-12-31T07:30:00+01:00') / 60_000);
    await a.ob('7:45');
    await a.stran.locator('#tekoci h1', { hasText: 'Sestanek' }).waitFor();
    assert.equal(await a.cas(), '15 min, od 7:30');
  });

  test('ura telefona, nastavljena nazaj, ne pokvari zapisov', async (t) => {
    const a = await zacni(t);
    await a.dan(['9:00', 'Planiranje'], ['8:00', 'Sestanek']);
    await a.okno().getByText('Ura telefona je pred zadnjim zapisom (31. 12. ob 9:00). Preveri uro telefona ali popravi zadnji zapis.').waitFor();
    await a.tapni('V redu');
    assert.deepEqual(await a.zapisi(), ['9:00 Planiranje', '…']);
  });

  test('v tujini velja ura kraja, kjer je telefon', async (t) => {
    const a = await zacni(t, '2026-12-31 7:00 -05:00', { timezoneId: 'America/New_York' });
    await a.dan(['7:00 -05:00', 'Nadzor izvajalcev'], ['7:30 -05:00']);
    assert.equal(await a.cas(), '30 min, od 7:00');
    assert.equal((await a.stanje()).prisotnosti[0].pas, 'America/New_York');
  });

  test('ob zagonu prosi za trajno shrambo', async (t) => {
    const a = await zacni(t, undefined, { priprava: () => { navigator.storage.persist = async () => { window.prosil = true; return true; }; } });
    assert.equal(await a.stran.evaluate(() => window.prosil), true);
  });

  test('nepričakovana napaka ne ostane skrita', async (t) => {
    const a = await zacni(t);
    await a.stran.evaluate(() => { Promise.reject(new Error('poskus')); });
    await a.okno().getByText('Nepričakovana napaka (poskus). Zapri aplikacijo in jo znova odpri.').waitFor();
    assert.equal(a.napake.splice(0).length, 1);
  });
});

describe('dvojni dotik', { timeout: 120_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();

  test('iste ploščice ne odpre urejevalnika', async (t) => {
    const a = await zacni(t);
    await a.dvakratTapni(a.gumb('Sestanek'));
    assert.deepEqual(await a.zapisi(), ['6:55 Sestanek', '…']);
    assert.equal(await a.okno().count(), 0);
  });

  test('v oknu ne zadene ploščice, ki je bila pod njim', async (t) => {
    const a = await zacni(t);
    await a.dan(['6:55', 'Planiranje'], ['9:00', 'Sestanek', 'Začel sem prej']);
    const { x, y } = await a.dvakratTapni(a.gumb(/^15 min/), 0.75);
    await a.zaprtoOkno();
    const spodaj = await a.stran.evaluate((mesto) => document.elementFromPoint(...mesto).closest('.ploscice button')?.textContent, [x, y]);
    assert.ok(spodaj && spodaj !== 'Sestanek', `pod oknom mora biti druga ploščica, je pa ${spodaj}`);
    assert.deepEqual(await a.zapisi(), ['6:55 Planiranje', '8:45 Sestanek', '…']);
  });

  test('»Razveljavi« razveljavi samo enkrat', async (t) => {
    const a = await zacni(t);
    await a.dan(['7:00', 'Planiranje'], ['7:30', 'Konec dela']);
    await a.dvakratTapni(a.gumb('Razveljavi'));
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
    assert.equal(await a.gumb('Ponovi').count(), 1);
  });

  test('»Shrani« ne zamenja dneva s puščico, ki je bila pod oknom', async (t) => {
    const a = await zacni(t);
    await a.tapni('Dan', 'Prejšnji dan', 'Prejšnji dan', 'Dodaj zapis');
    await a.vpisi('Začetek', '700');
    await a.vpisi('Konec', '900');
    await a.izberi('Sestanek');
    const zadet = await a.stran.evaluate(async () => { // drugi dotik takoj, ko se okno zapre
      const r = [...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Shrani').getBoundingClientRect();
      const mesto = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
      const dotik = () => {
        const gumb = document.elementFromPoint(mesto.clientX, mesto.clientY).closest('button');
        gumb.dispatchEvent(new PointerEvent('pointerdown', mesto));
        gumb.dispatchEvent(new MouseEvent('click', mesto));
        return gumb.getAttribute('aria-label');
      };
      dotik();
      while (document.querySelector('dialog')) await new Promise(requestAnimationFrame);
      return dotik();
    });
    assert.equal(zadet, 'Naslednji dan');
    await a.stanje();
    assert.match(await a.stran.locator('.datum').textContent(), /^torek, 29\.\s12\./);
  });

  test('puščici za dan pa se odzoveta na vsak dotik', async (t) => {
    const a = await zacni(t);
    await a.tapni('Dan');
    await a.dvakratTapni(a.gumb('Prejšnji dan'));
    assert.match(await a.stran.locator('.datum').textContent(), /^torek, 29\.\s12\./);
  });

  test('hitra dotika na različnih mestih veljata oba', async (t) => {
    const a = await zacni(t);
    await a.gumb('Sestanek').tap();
    await a.gumb('Izredno').tap();
    assert.deepEqual(await a.zapisi(), ['6:55 Sestanek izredno', '…']);
  });
});

describe('dotiki, hitrejši od shranjevanja', { timeout: 120_000, concurrency: 2 }, () => {
  const zacni = zaPreizkuse();
  const PODROBNOSTI = 'Dodaj projekt, stroj ali opombo';
  const dopoldne = async (t) => { const a = await zacni(t); await a.dan(['7:00', 'Planiranje']); await a.ob('9:00'); return a; };
  const velja = (a, zapisi) => doklerNeVelja(async () => assert.deepEqual(await a.zapisi(), zapisi));

  test('»Izredno« takoj po ploščici velja za novi zapis', async (t) => {
    const a = await dopoldne(t);
    await a.takoj('Sestanek', 'Izredno');
    await velja(a, ['7:00 Planiranje', '9:00 Sestanek izredno', '…']);
    assert.equal(await a.sporocilo(), 'Izredno od 9:00');
  });

  test('»Začel sem prej« in podrobnosti takoj po ploščici veljajo za novi zapis', async (t) => {
    const a = await dopoldne(t);
    await a.takoj('Sestanek', 'Začel sem prej');
    await a.okno().getByText('Zdaj velja: Sestanek od 9:00.').waitFor();
    await a.tapni('Prekliči');
    await a.ob('9:10');
    await a.takoj('Nadzor izvajalcev', PODROBNOSTI);
    await a.okno().getByRole('radio', { name: 'Nadzor izvajalcev', checked: true }).waitFor();
  });

  test('druga ploščica in takoj nazaj: teče prejšnje delo, okno se ne odpre', async (t) => {
    const a = await dopoldne(t);
    await a.takoj('Sestanek', 'Planiranje');
    await doklerNeVelja(async () => assert.equal((await a.stanje()).sprememb, 3));
    assert.deepEqual(await a.zapisi(), ['7:00 Planiranje', '…']);
    assert.equal(await a.okno().count(), 0);
  });

  test('»Konec dela« takoj po ploščici', async (t) => {
    const a = await dopoldne(t);
    await a.takoj('Sestanek', 'Konec dela');
    await velja(a, ['7:00 Planiranje', '→ 9:00']);
    assert.equal(await a.sporocilo(), 'Konec dela ob 9:00');
  });

  test('ponovljen dotik istega gumba med shranjevanjem ne šteje', async (t) => {
    const a = await dopoldne(t);
    await a.tapni(PODROBNOSTI);
    await a.takoj('Nov zapis od zdaj', 'Nov zapis od zdaj');
    await velja(a, ['7:00 Planiranje', '9:00 Planiranje', '…']);
    await a.tapni('Prekliči');
    await a.takoj('Razveljavi', 'Razveljavi');
    await velja(a, ['7:00 Planiranje', '…']);
    await a.tapni('Dan', 'Dodaj zapis');
    await a.vpisi('Začetek', '500');
    await a.vpisi('Konec', '530');
    await a.izberi('Sestanek');
    await a.takoj('Shrani', 'Shrani');
    await velja(a, ['5:00 Sestanek', '→ 5:30', '7:00 Planiranje', '…']);
    await a.zaprtoOkno();
  });
});

describe('zagon z okvarjenimi podatki', { timeout: 60_000 }, () => {
  const zacni = zaPreizkuse();

  test('pove, kaj je narobe, in podatke ponudi kot datoteko', async (t) => {
    const a = await zacni(t, undefined, { acceptDownloads: true });
    await a.dan(['7:00', 'Planiranje'], ['8:00', 'Konec dela'], ['9:00', 'Sestanek']);
    await a.stran.evaluate(() => new Promise((ok) => {
      indexedDB.open('delovni-cas').onsuccess = ({ target: { result: baza } }) => {
        const tx = baza.transaction('prisotnosti', 'readwrite');
        tx.objectStore('prisotnosti').put({ id: 999 }); // vrstica brez zapisov
        tx.oncomplete = () => { baza.close(); ok(); };
      };
    }));
    await a.stran.reload();
    await a.stran.getByRole('heading', { name: 'Aplikacije ni mogoče zagnati' }).waitFor();
    assert.match(await a.stran.locator('main').innerText(), /Shranjenih podatkov ni mogoče prebrati \(TypeError\)\./);
    const [prenos] = await Promise.all([a.stran.waitForEvent('download'), a.gumb('Shrani podatke v datoteko').tap()]);
    assert.equal(prenos.suggestedFilename(), 'delovni-cas-reseni-podatki.txt');
    const reseno = JSON.parse(await (await import('node:fs/promises')).readFile(await prenos.path(), 'utf8'));
    assert.deepEqual(reseno.prisotnosti.map((p) => p.odseki?.map((o) => o.dejavnost)), [['planiranje'], ['sestanek'], undefined]);
    assert.equal(reseno.aplikacija, 'delovni-cas', 'po ročnem popravku jo sprejme »Obnovi iz kopije«');
    assert.equal(reseno.dejavnosti.length, 8);
  });

  test('če se shramba telefona ne odziva, to pove tudi ob reševanju podatkov', async (t) => {
    const a = await zacni(t, undefined, { priprava: () => { if (sessionStorage.okvara) IDBFactory.prototype.open = () => ({}); } });
    await a.stran.evaluate(() => { sessionStorage.okvara = 'da'; });
    await a.stran.reload();
    await a.stran.clock.runFor(17_000); // dva poskusa po 8 sekund
    await a.stran.getByRole('heading', { name: 'Aplikacije ni mogoče zagnati' }).waitFor();
    await a.gumb('Shrani podatke v datoteko').tap();
    await a.stran.clock.runFor(9000);
    await a.okno().getByText('Znova zaženi telefon in poskusi še enkrat.').waitFor();
  });
});
