// Delovanje brez interneta: ob namestitvi shrani vse datoteke v telefon in jih odtlej bere samo od tam.
// Spodnja podatka vpiše orodja/pripravi.js. Zapisov v aplikaciji se ta datoteka nikoli ne dotakne.

const RAZLICICA = 'fe2f49e9';
const DATOTEKE = {
  "./": "f1bdb733183942f175cf5680ec1c3c1a799a61a70b970742694f63ca54ebfcbd",
  "slog.css": "dd3fc866afa51425235b853d9977bda9db406294af35bdb81efd10421b148bc9",
  "manifest.webmanifest": "ef6e3784f2c04654e254008098fbeff35ee69d58c448a93ab5bc6391f876bed5",
  "js/aplikacija.js": "2bcf0fd352071ed4f819755b7e205381f1b932655bd3368e0c36c0dc198adb42",
  "js/besedila.js": "e54da00d82ef035da56080a3a75e1cd619b2c280aa3e59ca3c2e310c01069ae9",
  "js/cas.js": "ea0f56aad40986a049a8c39b80bf14b51131c1c5b8b749c25f358d8b2a06e054",
  "js/gradniki.js": "75887497d76893476e3482c7325df7d0109b729048231db0423760c1e8ed7e54",
  "js/kopija.js": "1e91e44dc5ed2647719daeced3d1a1f39f72c6a50b26f680c79919489d00e370",
  "js/okna.js": "e1f57695514dd95a21f41ad81e3f42281e7370e12a1cba5599253f26f0c9bc67",
  "js/okno-zapis.js": "52c1172d9abfb9e54a5a41be86d3439b494722523e3425c02aac1d0d4eaa8027",
  "js/povzetek.js": "7fda4247d0d6b1272d8274510869297ab61f6474c11519b0923333e0b56b170a",
  "js/prisotnost.js": "a304757dad3820339307aed0204e387cb621538046905ce597eca38bb195034c",
  "js/shramba.js": "6192172ec2c25d593daa4431222a530fe06cfd4b13f9b0e013632a682d117c9b",
  "js/stanje.js": "3c22a6170128a6077594452595f4147ac2f44e092d98e5cb301663de4e8e4d73",
  "js/telefon.js": "f6a14d138ac24c71f45bd07a51b8986dc5cd28f67dbd9bb6def6f46e8fd10520",
  "js/vnos.js": "986309e50974dcc87742511a41b630d5e0b79fe52d589fac8e843bce846676f4",
  "js/zaslon-dan.js": "841896639064554364ca9afae14c6295e9232f359d5c5445b1ee244092d099bb",
  "js/zaslon-kopija.js": "4c1367b287ce075d05f9874f711bcc7ff2e4a9afdfcb4f995ed07224d124632a",
  "js/zaslon-zdaj.js": "c4ae1199c2f240bf711d2c7260b25d0619e0db076f81bcfffcb75b9adda1ea49",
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
