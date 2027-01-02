// Majhni gradniki vmesnika: elementi, osveževanje brez utripanja, dvojni dotik, okna in polje za uro.

import { izpisUre } from './cas.js';
import { oblikujMedTipkanjem, oblikujUro } from './vnos.js';

/** Razgrne gnezdene sezname in izpusti prazne dele (`pogoj && element`). */
const vsebina = (deli) => deli.flat(Infinity).filter((o) => o !== undefined && o !== null && o !== false && o !== '');

/** h('button', { class: 'tipka', onclick: f }, 'Shrani'). Besedilo je vedno besedilo, nikoli HTML. */
export function h(oznaka, lastnosti = {}, ...otroci) {
  const element = document.createElement(oznaka);
  for (const [ime, vrednost] of Object.entries(lastnosti)) {
    if (vrednost === undefined || vrednost === null || vrednost === false) continue;
    if (ime.startsWith('on')) element.addEventListener(ime.slice(2), vrednost);
    else element.setAttribute(ime, vrednost === true ? '' : vrednost);
  }
  element.append(...vsebina(otroci));
  return element;
}

/** Dokler opravilo (npr. shranjevanje) traja, istega dotika ne sprejme še enkrat. */
export function enkrat(opravilo) {
  let traja = false;
  return async () => {
    if (traja) return;
    traja = true;
    try { await opravilo(); } finally { traja = false; }
  };
}

export const gumb = (razred, besedilo, dejanje, ostalo = {}) => h('button', { type: 'button', class: razred, onclick: enkrat(dejanje), ...ostalo }, besedilo);

/** Gumb s stanjem vklopljeno/izklopljeno. */
export const stikalo = (razred, besedilo, vklopljeno, dejanje) => gumb(`tipka nizka stikalo ${razred}`, besedilo, dejanje, { 'aria-pressed': String(vklopljeno) });

const narisano = new WeakMap();
const ZAUZETO = 'button, input, textarea';

/**
 * Vsebino zgradi znova samo, če se je model spremenil. Dotik med minutno osvežitvijo zato ne zgreši gumba,
 * fokus pa ostane, kadar je na istem mestu spet enak gumb. V modelu mora biti vse, od česar je vsebina odvisna.
 */
export function narisi(element, model, zgradi) {
  const kljuc = JSON.stringify(model);
  if (narisano.get(element) === kljuc) return;
  narisano.set(element, kljuc);
  const izbran = document.activeElement;
  const mesto = [...element.querySelectorAll(ZAUZETO)].indexOf(izbran);
  element.replaceChildren(...vsebina([zgradi(model)]));
  const naMestu = mesto >= 0 && element.querySelectorAll(ZAUZETO)[mesto];
  if (naMestu?.className === izbran.className) naMestu.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- dvojni dotik

const DVOJNI_DOTIK_MS = 400;
const DVOJNI_DOTIK_PX = 40;

/**
 * Drugi dotik na istem mestu prezre. Sicer bi zadel gumb, ki se je pod prstom pojavil šele po prvem: ploščico pod
 * pravkar zaprtim oknom ali »Izbriši« v pravkar odprtem. Izjema je ponovljen dotik gumba z data-ponavljaj, npr.
 * puščice za dan.
 */
export function prezriDvojneDotike() {
  let prejsnji = null; // { x, y, ponavljaj: gumb, ki sprejme tudi naslednji dotik }
  let dotik = false;
  let ura;
  addEventListener('pointerdown', () => { dotik = true; }, true);
  addEventListener('click', (e) => {
    if (!dotik) return; // tipkovnica ali klik, ki ga je oznaka posredovala svojemu polju
    dotik = false;
    const ponavljaj = e.target.closest('[data-ponavljaj]');
    const dvojni = prejsnji && Math.hypot(e.clientX - prejsnji.x, e.clientY - prejsnji.y) < DVOJNI_DOTIK_PX;
    const prezri = dvojni && !(ponavljaj && ponavljaj === prejsnji.ponavljaj);
    prejsnji = { x: e.clientX, y: e.clientY, ponavljaj: prezri ? null : ponavljaj };
    clearTimeout(ura);
    ura = setTimeout(() => { prejsnji = null; }, DVOJNI_DOTIK_MS);
    if (prezri) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}

// ---------------------------------------------------------------- okna

/**
 * Odpre okno in vrne obljubo z odgovorom. Če uporabnik okno zapre brez odgovora (tudi z gesto nazaj), je odgovor undefined.
 * `zgradi(odgovori)` vrne vsebino; prvi naslov dobi fokus, da se tipkovnica ne odpre sama.
 * Gesta nazaj v obrazcu čez cel zaslon najprej vpraša, če je v njem že kaj vnesenega.
 */
export function odpriOkno(zgradi, { celo = false } = {}) {
  return new Promise((konec) => {
    let odgovor;
    let vneseno = false;
    const okno = h('dialog', { class: celo && 'celo' });
    const zapri = () => { okno.remove(); konec(odgovor); };
    const odgovori = (vrednost) => { odgovor = vrednost; okno.close(); zapri(); };
    okno.append(...vsebina([zgradi(odgovori)]));
    for (const dogodek of ['input', 'change']) okno.addEventListener(dogodek, () => { vneseno = true; });
    okno.addEventListener('cancel', async (e) => {
      if (!celo || !vneseno) return;
      e.preventDefault();
      if (await vprasaj({ naslov: 'Zavržem popravke?', da: 'Zavrzi', ne: 'Nadaljuj urejanje' })) odgovori();
    });
    const naslov = okno.querySelector('h1');
    naslov.id = 'naslov-okna';
    naslov.tabIndex = -1;
    naslov.setAttribute('autofocus', '');
    okno.setAttribute('aria-labelledby', naslov.id);
    okno.addEventListener('close', zapri); // gesta nazaj
    document.body.append(okno);
    okno.showModal();
  });
}

/** Vprašanje z dvema možnostma; vrne true samo ob izrecni potrditvi. */
export const vprasaj = ({ naslov, besedilo = [], da, ne = 'Prekliči' }) => odpriOkno((odgovori) => [
  h('h1', {}, naslov),
  [besedilo].flat().map((vrstica) => h('p', {}, vrstica)),
  h('div', { class: 'vrsta' }, gumb('tipka sredinska', ne, () => odgovori(false)), gumb('tipka glavna', da, () => odgovori(true))),
]).then(Boolean);

export const sporoci = (naslov, besedilo) => odpriOkno((odgovori) => [
  h('h1', {}, naslov),
  h('p', {}, besedilo),
  h('div', { class: 'vrsta' }, gumb('tipka glavna', 'V redu', () => odgovori())),
]);

// ---------------------------------------------------------------- vnos

/**
 * Polje za uro. Dokler uporabnik ne tipka, velja natančna minuta, s katero se je polje odprlo; `vrednost()` vrne
 * njo ali vtipkano besedilo. Številska tipkovnica nima dvopičja, zato ga polje vstavi samo.
 */
export function poljeUre(oznaka, minuta, pas, { onspremembe = () => {}, izklopljeno = false, namestoUre = '' } = {}) {
  let natancna = minuta;
  const vnos = h('input', {
    class: 'ura', type: 'text', inputmode: 'numeric', enterkeyhint: 'done', autocomplete: 'off', maxlength: 5, disabled: izklopljeno,
  });
  const pokazi = () => { vnos.value = natancna === null ? namestoUre : izpisUre(natancna, pas); };
  pokazi();
  for (const dogodek of ['focus', 'click']) vnos.addEventListener(dogodek, () => vnos.select()); // nova ura nadomesti staro
  vnos.addEventListener('input', () => {
    natancna = null;
    if (vnos.selectionStart === vnos.value.length) vnos.value = oblikujMedTipkanjem(vnos.value);
    onspremembe();
  });
  vnos.addEventListener('change', () => { if (natancna === null) vnos.value = oblikujUro(vnos.value); });
  vnos.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); vnos.blur(); } });
  return {
    element: h('label', { class: 'polje' }, h('span', { class: 'oznaka' }, oznaka), vnos),
    vrednost: () => natancna ?? vnos.value,
    jeVnesena: () => natancna !== null || vnos.value !== '',
    doloci: (nova) => { natancna = nova; pokazi(); onspremembe(); },
    napacno: (je) => { if (je) vnos.setAttribute('aria-invalid', 'true'); else vnos.removeAttribute('aria-invalid'); },
  };
}

/** Skupina izbir, od katerih velja ena (npr. dejavnost). `moznosti` so [vrednost, napis]. */
export function izbiraEne(naslov, moznosti, izbrana, onspremembe) {
  const ime = `izbira-${Math.random().toString(36).slice(2)}`;
  return h('fieldset', {}, h('legend', {}, naslov), h('div', { class: 'moznosti' }, moznosti.map(([vrednost, napis]) => h('label', { class: 'moznost' },
    h('input', { type: 'radio', name: ime, checked: vrednost === izbrana, onchange: () => onspremembe(vrednost) }), h('span', {}, napis)))));
}

export const kljukica = (napis, razlaga, vklopljeno, onspremembe) => h('label', { class: 'kljukica-vrsta' },
  h('input', { type: 'checkbox', class: 'kljukica', checked: vklopljeno, onchange: (e) => onspremembe(e.target.checked) }),
  h('span', {}, napis), h('small', {}, razlaga));
