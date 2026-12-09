#!/usr/bin/env node
// Dibuja la hoja de iconos (todos los iconos en los 4 temas, claro y oscuro) en un HTML para revisarla a ojo.
//   node scripts/iconos.mjs salida.html
// Sin dependencias: lee el bloque de datos de src/icons.tsx y los tokens de src/tokens.ts (Node 22.18+).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
process.removeAllListeners('warning');
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(resolve(here, '../src/icons.tsx'), 'utf8');
const data = src.slice(src.indexOf('const SHAPES = ') + 'const SHAPES = '.length, src.indexOf('} as const;') + 1);
const SHAPES = new TextDecoder && Function(`return (${data})`)();
const { buildTokens, FAMILIES } = await import(pathToFileURL(resolve(here, '../src/tokens.ts')).href);
function svg(name, t, size) {
  const st = t.icon, piggy = name === 'piggy', ink = t.colors.ink;
  const stroke = piggy ? st.piggy : ink;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24">` + SHAPES[name].map((raw) => {
    const bar = raw.indexOf('|'), marks = raw.slice(0, bar), d = raw.slice(bar + 1);
    if (marks.includes('~') && st.simple) return '';
    const solid = marks.includes('S'), soft = marks.includes('F');
    const fill = piggy && soft ? st.piggy : solid ? (piggy ? st.piggyInk : stroke) : soft && st.fill > 0 ? stroke : 'none';
    const fo = piggy && soft ? 1 : solid ? 1 : soft ? st.fill : 0;
    const line = piggy ? (soft ? st.piggy : st.piggyInk) : stroke;
    const a = `stroke="${solid ? 'none' : line}" stroke-width="${st.stroke}" stroke-linejoin="${st.join}" stroke-linecap="${st.cap}" fill="${fill}" fill-opacity="${fo}"`;
    if (d.startsWith('o')) { const [cx, cy, r] = d.slice(1).split(',').map(Number); return `<circle cx="${cx}" cy="${cy}" r="${r}" ${a}/>`; }
    return `<path d="${d}" ${a}/>`;
  }).join('') + '</svg>';
}
let html = '<meta charset=utf-8><body style="margin:0;font:11px sans-serif">';
for (const f of FAMILIES) for (const sc of ['light', 'dark']) {
  const t = buildTokens(f, sc);
  html += `<div style="background:${t.colors.bg};color:${t.colors.ink};padding:8px"><b>${f}/${sc}</b><div style="display:flex;flex-wrap:wrap;gap:6px">`;
  for (const n of Object.keys(SHAPES)) html += `<div style="width:56px;text-align:center">${svg(n, t, 40)}<br>${n}</div>`;
  html += '</div></div>';
}
writeFileSync(process.argv[2] ?? 'iconos.html', html);
