// Majhen strežnik za razvoj in preizkuse. Posnema GitHub Pages: aplikacija je v podmapi, predpomnjenje 10 minut.
// Zagon: npm run zazeni  →  http://localhost:8080/delovni-cas/

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = fileURLToPath(new URL('..', import.meta.url));
const VRSTE = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

/** `zamenjave` so vsebine, ki prekrijejo datoteke na disku (preizkusi z njimi naredijo »novo različico«). */
export async function zazeniStreznik({ vrata = 0, koren = KOREN, pot = '/delovni-cas/', zamenjave = new Map() } = {}) {
  const zahteve = [];
  const glava = { 'Cache-Control': 'max-age=600' };
  const streznik = createServer(async (zahteva, odgovor) => {
    const naslov = decodeURIComponent(new URL(zahteva.url, 'http://localhost').pathname);
    zahteve.push(naslov);
    if (!naslov.startsWith(pot)) return odgovor.writeHead(404).end();
    let ime = normalize(naslov.slice(pot.length)) || 'index.html';
    if (ime === '.' || ime === './') ime = 'index.html';
    if (ime === 'prazna') return odgovor.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!doctype html><title>Prazna stran</title>');
    if (ime.startsWith('..')) return odgovor.writeHead(403).end();
    try {
      const vsebina = zamenjave.get(ime) ?? await readFile(join(koren, ime));
      return odgovor.writeHead(200, { ...glava, 'Content-Type': VRSTE[extname(ime)] ?? 'application/octet-stream' }).end(vsebina);
    } catch {
      return odgovor.writeHead(404, glava).end('Ni datoteke');
    }
  });
  await new Promise((pripravljen) => { streznik.listen(vrata, '127.0.0.1', pripravljen); });
  return {
    naslov: `http://localhost:${streznik.address().port}${pot}`,
    zahteve,
    zamenjave,
    glava,
    ustavi: () => new Promise((koncano) => { streznik.closeAllConnections(); streznik.close(koncano); }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { naslov } = await zazeniStreznik({ vrata: Number(process.env.PORT ?? 8080) });
  console.log(`Aplikacija je na ${naslov}`);
}
