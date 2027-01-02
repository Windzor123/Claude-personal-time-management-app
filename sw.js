// Delovanje brez interneta: ob namestitvi shrani vse datoteke v telefon in jih odtlej bere samo od tam.
// Spodnja podatka vpiše orodja/pripravi.js. Zapisov v aplikaciji se ta datoteka nikoli ne dotakne.

const RAZLICICA = '1a8206a4';
const DATOTEKE = {
  "./": "f1bdb733183942f175cf5680ec1c3c1a799a61a70b970742694f63ca54ebfcbd",
  "slog.css": "dfb7b708660e47e3a967bc9d9b991967172a1cd9e587be163167fcb72d55cfd8",
  "manifest.webmanifest": "ef6e3784f2c04654e254008098fbeff35ee69d58c448a93ab5bc6391f876bed5",
  "js/aplikacija.js": "6883f0d54f1d30340e71b7db0dedac53fa4d3f54a481cfdb9d4c5ccb64c58e09",
  "js/besedila.js": "c76b94e818edc05b7d6e78cb9e90e8744b2634e22e41cc5febc83ec7ff62fab6",
  "js/cas.js": "113c1a656835c741341e8c3eb88f89a9f5eb136ec056c1be88c1da1c34679e36",
  "js/gradniki.js": "118976e70bb571cebd18e27277962f07e1ec28fbf1dcee0480fb3749e5a8164a",
  "js/kopija.js": "1e91e44dc5ed2647719daeced3d1a1f39f72c6a50b26f680c79919489d00e370",
  "js/okna.js": "cd58068cb399682b47f5e283762b56c495fca4dfbb5b974b7b1ea20e33206956",
  "js/okno-zapis.js": "01eba726ca25918ca52d1b6c50ad471768fbc85b1a9a4bbb3780089fe513f537",
  "js/povzetek.js": "caef5e9350d26614868f2859809a095e191469cad51daff64b91e732c8f7ae7f",
  "js/prisotnost.js": "aaaed1cde0b8de4e129085cebfe933e103396895eddd140d6203e5b6b36b3f74",
  "js/shramba.js": "8aa4694687e2de25278b961636b9ab879b2061290055a77364785d0ebcb3aeaf",
  "js/stanje.js": "fa21ab888dcca6a2e964da7e0b69622660c1fadc34787da36f0ab90be9387328",
  "js/telefon.js": "f5fcd5f6c4608d65c89d2e5d7f29e129e498c05059fa848d07e480bcebad4de5",
  "js/vnos.js": "1fe83e17db069e350af1e43a2575b1587da76224df306ac11147f11c88ae224e",
  "js/zaslon-dan.js": "c003a1fdaac2fde5779e034f7cbc8d92f2cdb64b4fd54863f8df2ad9aad73303",
  "js/zaslon-kopija.js": "7c6467da8a84d09c0bd1bf9066982771889c4b49e9bfec99b5c2eda75b8c6b99",
  "js/zaslon-zdaj.js": "9950877eb03fe8efa0e418a67383a34d7f9573206f0f9849cb73bbbb6c1df7e1",
  "pisave/Tinos-Bold.woff2": "436cb3adff4267de77ee26aafae3ee9337907786fbe28abce1430309acc1712b",
  "pisave/Tinos-Regular.woff2": "b316f946e05761b04f2d6b5910fc8581839fd87c9d92900b5db8824333ca752f",
  "ikone/ikona-180.png": "c5ba9e14d31a5f930c997d9779b12c470d7ed0a214a35e24f4c3e453f2bc73ea",
  "ikone/ikona-192.png": "09e518212b76752d2fbabff0f0032e1f508a56256abfdf54883b52c17122c1d4",
  "ikone/ikona-512-maska.png": "ff1d1dd01bbdb97f1d42ba1acab58e5c255467173dabd7edcebbf90aca515d34",
  "ikone/ikona-512.png": "a3f85b29da403f2ff86ad7679398fab60050fc3a860f8fbcfd10e8baa51c3753",
  "ikone/ikona.svg": "440596b85b7c50c602ac3b61f2e26c0b42f872eede6af54426e9ccc7aed1e638"
};

const PREDPONA = 'delovni-cas-'; // na istem naslovu so lahko tudi druge strani; brišemo samo svoje
const PREDPOMNILNIK = PREDPONA + RAZLICICA;

async function prenesi(ime) {
  const odgovor = await fetch(ime, { cache: 'reload' });
  if (!odgovor.ok) throw new Error(`${ime}: ${odgovor.status}`);
  const zgoscenka = new Uint8Array(await crypto.subtle.digest('SHA-256', await odgovor.clone().arrayBuffer()));
  const zapis = Array.from(zgoscenka, (bajt) => bajt.toString(16).padStart(2, '0')).join('');
  // Gostovanje po objavi še nekaj minut vrača stare datoteke. Mešanice različic ne sprejmemo; poskusimo pozneje.
  if (zapis !== DATOTEKE[ime]) throw new Error(`${ime}: druga različica`);
  return [ime, odgovor];
}

addEventListener('install', (e) => e.waitUntil((async () => {
  const datoteke = await Promise.all(Object.keys(DATOTEKE).map(prenesi));
  const predpomnilnik = await caches.open(PREDPOMNILNIK);
  await Promise.all(datoteke.map(([ime, odgovor]) => predpomnilnik.put(ime, odgovor)));
})()));

addEventListener('activate', (e) => e.waitUntil((async () => {
  const imena = await caches.keys();
  await Promise.all(imena.filter((ime) => ime.startsWith(PREDPONA) && ime !== PREDPOMNILNIK).map((ime) => caches.delete(ime)));
  await clients.claim();
})()));

addEventListener('message', (e) => { if (e.data === 'prevzemi') skipWaiting(); });

addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(registration.scope)) return;
  e.respondWith((async () => {
    const predpomnilnik = await caches.open(PREDPOMNILNIK);
    const shranjen = await predpomnilnik.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return shranjen ?? fetch(request);
  })());
});
