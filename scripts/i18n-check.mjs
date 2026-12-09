#!/usr/bin/env node
// Revisa los diccionarios de idioma (src/i18n/es.ts, en.ts, fr.ts). Sin dependencias; necesita Node 22.18 o superior.
//   node scripts/i18n-check.mjs
//
// Errores (código de salida 1):
//   - claves distintas entre idiomas (el compilador también lo exige) o marcadores {x} distintos
//   - claves de plural (_n) sin dos formas «singular|plural», o «|» en una clave normal
//   - espacio fijo (claves tab., btn., chip., seg., toggle.): en/fr superan el 140 % de la longitud en español
//   - tipografía: ¿ ¡ sin pareja (es), falta de espacio antes de : ; ? ! » % (fr), espacio de más (es/en),
//     comillas rectas, tres puntos en vez de …, espacios dobles o en los bordes, apóstrofo recto en en/fr
//   - frases de varias oraciones sin punto final
// Avisos (no fallan): claves sin usar en el código y palabras españolas sin tilde conocidas.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.removeAllListeners('warning');
const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');
const load = (f) => import(pathToFileURL(join(src, 'i18n', f)).href);
let es, en, fr;
try {
  [{ es }, { en }, { fr }] = await Promise.all([load('es.ts'), load('en.ts'), load('fr.ts')]);
} catch (e) {
  console.error('No se pudieron cargar los diccionarios. Hace falta Node 22.18 o superior.\n', e?.message ?? e);
  process.exit(2);
}
const dicts = { es, en, fr };
const errors = [];
const warns = [];
const err = (lang, key, msg) => errors.push(`${lang}  ${key}: ${msg}`);
const warn = (lang, key, msg) => warns.push(`${lang}  ${key}: ${msg}`);

const keys = Object.keys(es);
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const FIXED = /^(tab|btn|chip|seg|toggle)\./;
const isPlural = (k) => k.endsWith('_n');

// ---- Claves y marcadores ----
for (const lang of ['en', 'fr']) {
  for (const k of keys) if (!(k in dicts[lang])) err(lang, k, 'falta la clave');
  for (const k of Object.keys(dicts[lang])) if (!(k in es)) err(lang, k, 'sobra: no existe en es.ts');
}
for (const lang of ['es', 'en', 'fr']) {
  for (const k of keys) {
    const v = dicts[lang][k];
    if (typeof v !== 'string') continue;
    if (lang !== 'es' && placeholders(v) !== placeholders(es[k]) && !isPlural(k)) err(lang, k, `marcadores distintos: {${placeholders(v)}} frente a {${placeholders(es[k])}}`);
    if (isPlural(k)) {
      const forms = v.split('|');
      if (forms.length !== 2) err(lang, k, 'un plural debe tener dos formas «singular|plural»');
      // En cada forma pueden faltar marcadores, pero no puede haber marcadores que no existan en la forma de es
      for (const f of forms) for (const p of placeholders(f).split(',').filter(Boolean)) if (!placeholders(es[k].replace('|', ' ')).split(',').includes(p)) err(lang, k, `marcador {${p}} desconocido`);
    } else if (v.includes('|')) err(lang, k, 'solo las claves _n pueden llevar «|»');
  }
}

// ---- Longitud en espacio fijo ----
const sample = (s) => s.replace(/\{\w+\}/g, '00');
const len = (k, lang) => Math.max(...dicts[lang][k].split('|').map((f) => [...sample(f)].length));
const lengthRows = [];
for (const k of keys) {
  if (!FIXED.test(k)) continue;
  for (const lang of ['en', 'fr']) {
    const r = len(k, lang) / len(k, 'es');
    lengthRows.push({ k, lang, r, es: len(k, 'es'), n: len(k, lang) });
    if (r > 1.4) err(lang, k, `${Math.round(r * 100)} % de la longitud española (${len(k, lang)} frente a ${len(k, 'es')}); acórtala (máx. 140 %)`);
  }
}

// ---- Tipografía y ortografía mecánica ----
const NBSP = /[  ]/;
const LOWER_OK = /Lower$|^thermoMode\.|^common\.(noDay|todayLower)$|_n$|^weather\.(minMaxLower|rainLower)$|^lights\.summary|^shop\.productWord|^run\.sceneDefault$|Placeholder$|^(ago|time)\.|^cal\.range|^stars\.approvedWord$|^money\.(orphan|of|unnamed)$/;
// Textos que se leen en voz alta como frases cortas separadas por puntos o que acaban en una variable: no exigen punto final
const NO_FINAL_DOT = /A11y$|^cmd\.|^theme\.a11y$|^weather\.minMaxLower$/;
const NO_ACCENT_ES = /\b(tambien|ademas|aqui|asi|despues|ultimo|numero|codigo|configuracion|conexion|direccion|informacion|accion|sesion|telefono|movil|facil|rapido|dia|dias|pagina|aun no)\b/i;
for (const lang of ['es', 'en', 'fr']) {
  for (const k of keys) {
    const raw = dicts[lang][k];
    if (typeof raw !== 'string') continue;
    for (const v of raw.split('|')) {
      const flat = v.replace(/\{\w+\}/g, 'X');
      if (/^\s|\s$/.test(v)) err(lang, k, 'espacio al principio o al final');
      if (/ {2}/.test(v)) err(lang, k, 'espacio doble');
      if (/\.\.\./.test(v)) err(lang, k, 'usa «…» y no tres puntos');
      if (/"/.test(v)) err(lang, k, 'comillas rectas: usa «», “” o ‘’ según el idioma');
      if (lang !== 'es' && /'/.test(v) && !v.includes('://')) err(lang, k, "apóstrofo recto: usa ’");
      if (!LOWER_OK.test(k) && /^[a-zà-ÿ]/.test(flat)) warn(lang, k, 'empieza en minúscula');
      if (lang === 'es') {
        const q = (flat.match(/\?/g) ?? []).length;
        const iq = (flat.match(/¿/g) ?? []).length;
        const ex = (flat.match(/!/g) ?? []).length;
        const iex = (flat.match(/¡/g) ?? []).length;
        if (q !== iq) err(lang, k, '¿ y ? no coinciden');
        if (ex !== iex) err(lang, k, '¡ y ! no coinciden');
        if (/ [:;?!]/.test(flat)) err(lang, k, 'espacio antes de signo de puntuación');
        if (NO_ACCENT_ES.test(flat)) warn(lang, k, 'posible palabra sin tilde');
      }
      if (lang === 'en') {
        if (/ [:;?!%]/.test(flat)) err(lang, k, 'en inglés no se deja espacio antes de : ; ? ! %');
        if (/[¿¡]/.test(flat)) err(lang, k, 'signos de apertura españoles');
      }
      if (lang === 'fr') {
        if (/[¿¡]/.test(flat)) err(lang, k, 'signos de apertura españoles');
        // Espacio insécable antes de : ; ? ! % » y después de «  (los dos puntos de una hora como 17:30 no cuentan)
        if (/[^\s  \d][:;?!%»]/.test(flat.replace(/https?:\/\//g, ''))) err(lang, k, 'falta el espacio insécable antes de : ; ? ! % »');
        if (/ [:;?!%»]/.test(flat)) err(lang, k, 'usa espacio insécable (\\u00A0), no uno normal, antes de : ; ? ! % »');
        if (/«(?![  ])/.test(flat) || / »/.test(flat)) err(lang, k, 'después de « va un espacio insécable');
        if (/\d%/.test(flat)) err(lang, k, 'falta espacio insécable antes de %');
      }
      // Varias oraciones: deben acabar en punto (o similar)
      if (!NO_FINAL_DOT.test(k) && /[.!?] [A-ZÁÉÍÓÚÀ-Ý¿¡]/.test(flat.replace(/\b(mín|máx|min|max)\./gi, '$1')) && !/[.!?…)»”]$/.test(flat)) err(lang, k, 'texto de varias oraciones sin punto final');
    }
  }
}

// ---- Claves sin usar ----
const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) {
      if (!p.endsWith(join('src', 'i18n'))) walk(p);
    } else if (/\.(ts|tsx)$/.test(f)) files.push(p);
  }
};
walk(src);
files.push(resolve(here, '../App.tsx'));
const code = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const prefixes = [...code.matchAll(/[`'"]([a-zA-Z][\w.]*\.)\$\{/g)].map((m) => m[1]);
for (const k of keys) {
  const used = code.includes(`'${k}'`) || code.includes(`"${k}"`) || code.includes(`\`${k}\``) || prefixes.some((p) => k.startsWith(p));
  if (!used) warn('--', k, 'clave sin usar en el código');
}

// ---- Informe ----
const pct = (r) => `${Math.round(r * 100)} %`;
console.log('Longitud en espacio fijo (en/fr frente a es; máx. 140 %):');
for (const row of lengthRows.filter((r) => r.r > 1.2).sort((a, b) => b.r - a.r))
  console.log(`  ${pct(row.r).padStart(6)}  ${row.lang}  ${row.k}  (${row.n} frente a ${row.es})`);
const worst = Math.max(...lengthRows.map((r) => r.r));
console.log(`  ${lengthRows.length} comprobaciones; la peor es ${pct(worst)}.`);
console.log(`Claves: ${keys.length} en es, ${Object.keys(en).length} en en, ${Object.keys(fr).length} en fr.`);
if (warns.length) console.log(`\nAvisos (${warns.length}):\n  ${warns.join('\n  ')}`);
if (errors.length) {
  console.error(`\nERRORES (${errors.length}):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log('\nSin errores.');
