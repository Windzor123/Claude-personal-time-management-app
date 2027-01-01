// Delovanje brez interneta: ob namestitvi shrani vse datoteke v telefon in jih odtlej bere samo od tam.
// Spodnja podatka vpiše orodja/pripravi.js. Zapisov v aplikaciji se ta datoteka nikoli ne dotakne.

const RAZLICICA = '4f382c50';
const DATOTEKE = {
  "./": "f1bdb733183942f175cf5680ec1c3c1a799a61a70b970742694f63ca54ebfcbd",
  "slog.css": "c78ed93d4de45cbc8f2b3aaaab68a30aa6debd939216b0b2a77574791ee9d5a3",
  "manifest.webmanifest": "ef6e3784f2c04654e254008098fbeff35ee69d58c448a93ab5bc6391f876bed5",
  "js/aplikacija.js": "15523c3e302d84153396ca23098b295f40e0dde401042826e6f6bb10f1d08f6d",
  "js/besedila.js": "e54da00d82ef035da56080a3a75e1cd619b2c280aa3e59ca3c2e310c01069ae9",
  "js/cas.js": "ea0f56aad40986a049a8c39b80bf14b51131c1c5b8b749c25f358d8b2a06e054",
  "js/gradniki.js": "1c52463a09fa52cfff7edf11efa9d70af026abee477aaa8f86965e345d98c92c",
  "js/kopija.js": "1e91e44dc5ed2647719daeced3d1a1f39f72c6a50b26f680c79919489d00e370",
  "js/okna.js": "8c98f0f4106dd36a64fb102f3a3ca23810eaa7ab8c113680d7965d01e85f0d13",
  "js/okno-zapis.js": "7d596c8d3a70096bde8f151171b1c8275d2f3d7005103338e51156d5dfe2c0ce",
  "js/povzetek.js": "7fda4247d0d6b1272d8274510869297ab61f6474c11519b0923333e0b56b170a",
  "js/prisotnost.js": "14ed224c6d576d315243dcc351911a833d6503570f9797278919caa43f575cc9",
  "js/shramba.js": "6192172ec2c25d593daa4431222a530fe06cfd4b13f9b0e013632a682d117c9b",
  "js/stanje.js": "3c22a6170128a6077594452595f4147ac2f44e092d98e5cb301663de4e8e4d73",
  "js/vnos.js": "986309e50974dcc87742511a41b630d5e0b79fe52d589fac8e843bce846676f4",
  "js/zaslon-dan.js": "841896639064554364ca9afae14c6295e9232f359d5c5445b1ee244092d099bb",
  "js/zaslon-kopija.js": "faff59c917a9322dcc5071378f7a217519eaac4715bc65e446d00e37952819de",
  "js/zaslon-zdaj.js": "ec8e491843f32280e38ada1aa30b8ceae6f0c9bc4a32add40b61206d869eb119",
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
