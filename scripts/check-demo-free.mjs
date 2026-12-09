#!/usr/bin/env node
// Comprueba un build web: el servidor simulado de la versión de prueba NO debe estar en el build normal (dist/) y SÍ en el de prueba (dist-demo/).
//   node scripts/check-demo-free.mjs dist                 falla (código 1) si encuentra el simulador
//   node scripts/check-demo-free.mjs dist-demo --expect   falla si NO lo encuentra (el build de prueba salió sin datos de ejemplo)
// Busca la marca __LAR_DEMO_MOCK_SERVER__ y una frase propia del simulador en los .js, .html y .json de la carpeta.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const expect = args.includes('--expect');
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'dist');
const MARKS = ['__LAR_DEMO_MOCK_SERVER__', 'Error interno de la demo'];

if (!existsSync(dir)) {
  console.error(`No existe la carpeta ${dir}. Compila primero.`);
  process.exit(2);
}
function walk(d, out = []) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|mjs|html|json|map)$/.test(f)) out.push(p);
  }
  return out;
}
const files = walk(dir);
const hits = files.filter((p) => {
  const txt = readFileSync(p, 'utf8');
  return MARKS.some((m) => txt.includes(m));
});
if (!expect && hits.length > 0) {
  console.error(`ERROR: el simulador de la demo está dentro de ${dir} (${hits.length} fichero/s):\n  ${hits.join('\n  ')}\n¿Se compiló con EXPO_PUBLIC_DEMO=1? El build normal debe hacerse sin esa variable.`);
  process.exit(1);
}
if (expect && hits.length === 0) {
  console.error(`ERROR: ${dir} no contiene el simulador. ¿Se perdió la variable EXPO_PUBLIC_DEMO=1 al compilar?`);
  process.exit(1);
}
console.log(expect ? `OK: ${dir} contiene el simulador de la demo.` : `OK: ${dir} no contiene el simulador de la demo (${files.length} ficheros revisados).`);
