// Majhni gradniki vmesnika: elementi, osveževanje brez utripanja, okna in polje za uro.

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

export const gumb = (razred, besedilo, onclick, ostalo = {}) => h('button', { type: 'button', class: razred, onclick, ...ostalo }, besedilo);

/** Gumb s stanjem vklopljeno/izklopljeno. */
export const stikalo = (razred, besedilo, vklopljeno, onclick) => gumb(`tipka nizka stikalo ${razred}`, besedilo, onclick, { 'aria-pressed': String(vklopljeno) });

const narisano = new WeakMap();
const ZAUZETO = 'button, input, textarea';

/**
 * Vsebino zgradi znova samo, če se je model spremenil. Dotik med minutno osvežitvijo zato ne zgreši gumba,
 * fokus pa ostane na istem mestu.
 */
export function narisi(element, model, zgradi) {
  const kljuc = JSON.stringify(model);
  if (narisano.get(element) === kljuc) return;
  narisano.set(element, kljuc);
  const mesto = [...element.querySelectorAll(ZAUZETO)].indexOf(document.activeElement);
  element.replaceChildren(...vsebina([zgradi(model)]));
  if (mesto >= 0) element.querySelectorAll(ZAUZETO)[mesto]?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- okna

/**
 * Odpre okno in vrne obljubo z odgovorom. Če uporabnik okno zapre brez odgovora (tudi z gesto nazaj), je odgovor undefined.
 * `zgradi(odgovori)` vrne vsebino; prvi naslov dobi fokus, da se tipkovnica ne odpre sama.
 */
export function odpriOkno(zgradi, { celo = false } = {}) {
  return new Promise((konec) => {
    let odgovor;
    const okno = h('dialog', { class: celo && 'celo' });
    const zapri = () => { okno.remove(); konec(odgovor); };
    okno.append(...vsebina([zgradi((vrednost) => { odgovor = vrednost; okno.close(); zapri(); })]));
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
  vnos.addEventListener('focus', () => vnos.select());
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
