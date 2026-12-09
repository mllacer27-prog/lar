// Escáner de secretos y datos personales: recorre el repositorio y falla si encuentra algo sospechoso.
// Uso: node scripts/escanear-secretos.mjs [carpeta]   (por defecto, la carpeta actual)
// Es una red de seguridad, no una garantía: revisa también el historial de git antes de hacer público el repositorio.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const raiz = process.argv[2] ?? '.';
const IGNORAR = new Set(['node_modules', '.git', 'dist', 'dist-demo', '.expo']);
const BINARIAS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.mp4', '.zip', '.apk', '.ttf', '.otf', '.woff', '.woff2']);
const REGLAS = [
  ['clave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token de GitHub', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['token de Expo/Cloudflare/Google', /\b(?:ya29\.[0-9A-Za-z_-]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16})\b/],
  ['clave de API genérica asignada', /\b(?:api[_-]?key|secret|token|password|passwd|clave)\b["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{16,}["']/i],
  ['correo electrónico', /\b[A-Za-z0-9._%+-]+@(?!example\.|tu-|ejemplo\.|users\.noreply\.github\.com)[A-Za-z0-9.-]+\.[a-z]{2,}\b/],
  ['dirección de worker real', /\b[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\b/],
  ['identificador de cuenta o KV (32 hex)', /\b[0-9a-f]{32}\b/],
  ['identificador UUID de proyecto', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/],
  ['IBAN', /\b[A-Z]{2}\d{2}(?:\s?\d{4}){4,}\b/],
];
// Marcadores que se aceptan (ejemplos y textos de documentación)
const PERMITIDOS = [/ES91 2100 0418 4502 0005 1332/, /DEMO_PIN_RECORD/, /TU-[A-Z-]+/, /tu-worker/i, /example/i, /ejemplo/i];
const hallazgos = [];
function recorrer(dir) {
  for (const nombre of readdirSync(dir)) {
    if (IGNORAR.has(nombre)) continue;
    const ruta = join(dir, nombre);
    const st = statSync(ruta);
    if (st.isDirectory()) { recorrer(ruta); continue; }
    if (BINARIAS.has(extname(nombre).toLowerCase()) || st.size > 2_000_000) continue;
    if (/(^|\/)(escanear-secretos\.mjs|package-lock\.json)$/.test(ruta.replaceAll('\\', '/'))) continue;
    const lineas = readFileSync(ruta, 'utf8').split('\n');
    lineas.forEach((l, i) => {
      for (const [nombreRegla, re] of REGLAS) {
        const m = l.match(re);
        if (m && !PERMITIDOS.some((p) => p.test(l))) hallazgos.push(`${relative(raiz, ruta)}:${i + 1}  ${nombreRegla}`);
      }
    });
  }
}
recorrer(raiz);
if (hallazgos.length) {
  console.error('Posibles datos sensibles (no se muestra el contenido):');
  for (const h of hallazgos) console.error('  ' + h);
  process.exit(1);
}
console.log('Sin hallazgos');
