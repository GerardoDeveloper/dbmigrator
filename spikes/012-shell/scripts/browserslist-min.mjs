// Calcula los navegadores mínimos que soporta Angular según su política (Baseline "widely available").
// Uso: node browserslist-min.mjs <ruta a app/node_modules>
import { createRequire } from 'node:module';
const nm = process.argv[2];
const require = createRequire(nm + '/@angular/build/package.json');
const browserslist = require('browserslist');
const BASELINE_DATE = '2026-05-07'; // valor fijo en @angular/build 22.3.1 (supported-browsers.js)
const list = browserslist(`baseline widely available on ${BASELINE_DATE}`);
const min = {};
for (const entry of list) {
  const [name, ver] = entry.split(' ');
  const v = parseFloat(ver);
  if (!(name in min) || v < min[name]) min[name] = v;
}
console.log(JSON.stringify({ baselineDate: BASELINE_DATE, minimumByBrowser: min }, null, 2));
console.log(list.filter((e) => /^(safari|chrome|edge|ios_saf) /.test(e)).join('\n'));
