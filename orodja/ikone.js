// Iz ikone/ikona.svg naredi vse velikosti PNG. Potrebuje Playwright s Chromiumom; zaženi samo, ko se risba spremeni.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const mapa = path.resolve(import.meta.dirname, '../ikone');
const risba = fs.readFileSync(path.join(mapa, 'ikona.svg'), 'utf8');
const brezVogalov = risba.replace('rx="112" ', ''); // obliko da telefon sam

const brskalnik = await chromium.launch();
for (const [ime, velikost, svg] of [
  ['ikona-192.png', 192, risba], ['ikona-512.png', 512, risba], ['ikona-512-maska.png', 512, brezVogalov], ['ikona-180.png', 180, brezVogalov],
]) {
  const stran = await brskalnik.newPage({ viewport: { width: velikost, height: velikost } });
  await stran.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await stran.screenshot({ path: path.join(mapa, ime), omitBackground: true });
  await stran.close();
}
await brskalnik.close();
