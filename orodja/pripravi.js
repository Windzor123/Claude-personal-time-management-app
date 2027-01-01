// V sw.js vpiše seznam objavljenih datotek z njihovimi zgoščenkami. Zaženi po vsaki spremembi: npm run pripravi
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(import.meta.dirname, '..');
const zgoscenka = (vsebina) => createHash('sha256').update(vsebina).digest('hex');
const izMape = (mapa, koncnica) => fs.readdirSync(path.join(KOREN, mapa)).filter((ime) => koncnica.test(ime)).sort().map((ime) => `${mapa}/${ime}`);
const zDiska = (ime) => fs.readFileSync(path.join(KOREN, ime));

/** Vrne vsebino sw.js za trenutne datoteke. `beri` lahko kakšno zamenja, s čimer preizkusi naredijo novo različico. */
export function sestaviSw(beri = zDiska) {
  const imena = ['./', 'slog.css', 'manifest.webmanifest', ...izMape('js', /\.js$/), ...izMape('pisave', /\.woff2$/), ...izMape('ikone', /\.(png|svg)$/)];
  const datoteke = Object.fromEntries(imena.map((ime) => [ime, zgoscenka(beri(ime === './' ? 'index.html' : ime))]));
  return zDiska('sw.js').toString('utf8')
    .replace(/const RAZLICICA = '[^']*';/, `const RAZLICICA = '${zgoscenka(JSON.stringify(datoteke)).slice(0, 8)}';`)
    .replace(/const DATOTEKE = \{[^}]*\};/, `const DATOTEKE = ${JSON.stringify(datoteke, null, 2)};`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sw = sestaviSw();
  if (sw !== zDiska('sw.js').toString('utf8')) fs.writeFileSync(path.join(KOREN, 'sw.js'), sw);
  console.log(`sw.js je pripravljen, različica ${sw.match(/RAZLICICA = '([^']*)'/)[1]}`);
}
