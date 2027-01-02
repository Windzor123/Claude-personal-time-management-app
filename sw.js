// Delovanje brez interneta: ob namestitvi shrani vse datoteke v telefon in jih odtlej bere samo od tam.
// Spodnja podatka vpiše orodja/pripravi.js. Zapisov v aplikaciji se ta datoteka nikoli ne dotakne.

const RAZLICICA = '0352d480';
const DATOTEKE = {
  "./": "f1bdb733183942f175cf5680ec1c3c1a799a61a70b970742694f63ca54ebfcbd",
  "slog.css": "9427ec1aacadbbb9908fd958c46724ab6b97b62cfad74b5dad5a258667dd91ae",
  "manifest.webmanifest": "ef6e3784f2c04654e254008098fbeff35ee69d58c448a93ab5bc6391f876bed5",
  "js/aplikacija.js": "17d8b47015af60beeab97191963aa64b7ce0f5cca5fb52e42f773570351605cd",
  "js/besedila.js": "6aa78792bfa9ed4ca3f1d91de951eddc44568295850cc4d6ecdd83201adb3c32",
  "js/cas.js": "113c1a656835c741341e8c3eb88f89a9f5eb136ec056c1be88c1da1c34679e36",
  "js/gradniki.js": "e2e045dba86f62bacad91a3bc1e422df1bbe0c55e7174166a2d73d2256ca2723",
  "js/kopija.js": "1e91e44dc5ed2647719daeced3d1a1f39f72c6a50b26f680c79919489d00e370",
  "js/okna.js": "036095323d9ffbbd0fb3d0a864baa0a08ebc0a1a92c60a4d2c79bf5ebb2a1984",
  "js/okno-zapis.js": "434c433cc1af664ec593e277f4ab1e8b803d1037f6b71f95a93618c39262d917",
  "js/povzetek.js": "caef5e9350d26614868f2859809a095e191469cad51daff64b91e732c8f7ae7f",
  "js/prisotnost.js": "9333edc9e885106e78fdb6c17a8e18c6430d166d53046d04c1635da54ae937c4",
  "js/shramba.js": "1bb84e5f53c86b5145719a3a27203c277d23dfc67cba2d6fb9f532e4fd135098",
  "js/stanje.js": "fa21ab888dcca6a2e964da7e0b69622660c1fadc34787da36f0ab90be9387328",
  "js/telefon.js": "f5fcd5f6c4608d65c89d2e5d7f29e129e498c05059fa848d07e480bcebad4de5",
  "js/vnos.js": "6e79b35cbd2a02c41f6d9a4f2d875a8b865a8f26e3007d958689e8ddf0d41902",
  "js/zaslon-dan.js": "b81557c7005546b29b70379d4509922f70df834e7885dfcdf27e9b4fa86a26f6",
  "js/zaslon-kopija.js": "ead7e992457183d10a7525976a415e4e2a4e6fdcd8553c915db6769fa64917f6",
  "js/zaslon-zdaj.js": "9d92259456d01e9a617f35f895cbedf99ec68840917a5ab28da0aec951434c6e",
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
