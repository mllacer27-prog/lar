#!/usr/bin/env node
// Compila la VERSIÓN DE PRUEBA de la web (servidor simulado en memoria, datos de ejemplo) en dist-demo/.
// Funciona igual en Windows, macOS y Linux: pone la variable con Node (sin cross-env) y lanza expo export.
//   node scripts/build-demo.mjs
//   node scripts/build-demo.mjs --feedback https://enlace-de-tu-formulario      (muestra el botón «Dar mi opinión»)
// También sirve EXPO_PUBLIC_FEEDBACK_URL puesta en el entorno. Sin enlace, el botón no se muestra.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'dist-demo';
const out = join(root, OUT);

const args = process.argv.slice(2);
const fi = args.indexOf('--feedback');
const env = { ...process.env, EXPO_PUBLIC_DEMO: '1' };
if (fi !== -1) {
  const url = (args[fi + 1] ?? '').trim();
  if (!/^https?:\/\/\S+$/i.test(url)) {
    console.error('--feedback necesita un enlace http(s) válido.');
    process.exit(2);
  }
  env.EXPO_PUBLIC_FEEDBACK_URL = url;
}
if (env.EXPO_PUBLIC_FEEDBACK_URL && !/^https?:\/\/\S+$/i.test(env.EXPO_PUBLIC_FEEDBACK_URL.trim())) {
  console.warn('Aviso: EXPO_PUBLIC_FEEDBACK_URL no es un enlace http(s); el botón «Dar mi opinión» no se mostrará.');
}

// Carpeta de salida limpia (solo dist-demo, dentro del proyecto)
rmSync(out, { recursive: true, force: true });

console.log('Compilando la versión de prueba (EXPO_PUBLIC_DEMO=1) en dist-demo/ ...');
const run = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', OUT, '--clear'], {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32', // npx es npx.cmd en Windows
});
if (run.status !== 0) {
  console.error(`expo export terminó con error (${run.status ?? run.error?.message}).`);
  process.exit(run.status ?? 1);
}

// ---- Que los buscadores no indexen la demo ----
const indexPath = join(out, 'index.html');
if (!existsSync(indexPath)) {
  console.error('No se encontró dist-demo/index.html.');
  process.exit(1);
}
let html = readFileSync(indexPath, 'utf8');
if (!/name=["']robots["']/i.test(html)) {
  const meta = '<meta name="robots" content="noindex, nofollow" />';
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${meta}`) : `${meta}\n${html}`;
}
html = html.replace(/<title>Lar<\/title>/, '<title>Lar · Versión de prueba</title>');
writeFileSync(indexPath, html);
// Cloudflare Pages lee _headers; robots.txt por si acaso
writeFileSync(join(out, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n');
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

// ---- El build de prueba debe llevar el simulador ----
const chk = spawnSync(process.execPath, [join(root, 'scripts', 'check-demo-free.mjs'), OUT, '--expect'], { cwd: root, stdio: 'inherit' });
if (chk.status !== 0) process.exit(chk.status ?? 1);

console.log(`\nListo: ${OUT}/ (noindex añadido en index.html, _headers y robots.txt).`);
console.log('Despliegue: proyecto de Cloudflare Pages aparte (lar-demo) con la carpeta dist-demo. Ver NOTAS-GAUDI.md > «Modo demo».');
