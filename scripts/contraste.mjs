#!/usr/bin/env node
// Comprueba el contraste WCAG 2.x de TODOS los pares texto/fondo y componente/fondo de los 4 temas (claro y oscuro).
// Sin dependencias. Necesita Node 22.18 o superior (lee src/tokens.ts directamente).
//
//   node scripts/contraste.mjs            tabla completa + resumen (sale con código 1 si algo no llega)
//   node scripts/contraste.mjs --resumen  solo el resumen por tema
//   node scripts/contraste.mjs --md       resumen en Markdown (para NOTAS-GAUDI.md)
//
// Umbrales (WCAG 1.4.3 y 1.4.11):
//   texto normal   >= 4,5:1 en todos los temas (AA), objetivo 7:1 (AAA). En «Lectura fácil» el mínimo exigible es 7:1.
//   componentes e indicadores de estado >= 3:1 (en «Lectura fácil» se avisa si no llegan a 4,5:1).
// Los colores con transparencia se mezclan con el fondo que tienen detrás antes de medir.
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Node avisa de que tokens.ts no declara "type": se silencia ese aviso (no afecta al resultado)
process.removeAllListeners('warning');
const here = dirname(fileURLToPath(import.meta.url));
let tokens;
try {
  tokens = await import(pathToFileURL(resolve(here, '../src/tokens.ts')).href);
} catch (e) {
  console.error('No se pudo cargar src/tokens.ts. Hace falta Node 22.18 o superior (type stripping).\n', e?.message ?? e);
  process.exit(2);
}
const { buildTokens, FAMILIES } = tokens;

// ---- Color ----
function parse(hex) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  if (!m) throw new Error(`Color no válido: ${hex}`);
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}
const toHex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
/** fg (con transparencia) sobre un fondo opaco. */
function over(fg, bg) {
  if (fg === 'transparent') return bg;
  const f = parse(fg);
  const b = parse(bg);
  const mix = (x, y) => x * f.a + y * (1 - f.a);
  return toHex({ r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b) });
}
function lum(hex) {
  const c = parse(hex);
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}
function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// ---- Pares ----
/** Devuelve la lista de comprobaciones de un tema: { group, name, fg, bg, kind: 'text' | 'comp' }. */
function pairs(t) {
  const out = [];
  const page = t.colors.bg;
  const solid = (c, under) => (c === 'transparent' ? under : over(c, under));
  const card = (k) => solid(t.cards[k].bg, page);
  const text = (name, fg, bg) => out.push({ name, fg: over(fg, bg), bg, kind: 'text' });
  const comp = (name, fg, bg) => out.push({ name, fg: over(fg, bg), bg, kind: 'comp' });
  /** Varios indicadores a la vez (relleno + contorno): basta con que el mejor llegue al mínimo. */
  const best = (name, fgs, bg) => {
    const fg = fgs.filter((c) => c !== 'transparent').map((c) => over(c, bg)).sort((a, b) => ratio(b, bg) - ratio(a, bg))[0] ?? bg;
    out.push({ name, fg, bg, kind: 'comp' });
  };

  // Texto de página y de cada tarjeta
  text('Texto sobre fondo de página', t.colors.ink, page);
  text('Texto de apoyo (muted) sobre página', t.colors.muted, page);
  for (const k of Object.keys(t.cards)) {
    const bg = card(k);
    text(`Tarjeta ${k}: texto`, t.cards[k].ink, bg);
    text(`Tarjeta ${k}: texto de apoyo y etiquetas`, t.cards[k].sub, bg);
  }
  // Campos y avisos
  text('Campo: texto escrito', t.colors.ink, t.colors.field);
  text('Campo: marcador (placeholder)', t.colors.muted, t.colors.field);
  text('Aviso superior: texto', t.colors.ink, t.colors.field);
  text('Error (bad) como texto sobre página', t.colors.bad, page);
  text('Error (bad) como texto sobre tarjeta «lights»', t.colors.bad, card('lights'));
  // v2.4 (regla de diseño derivada de este script): campos, botones, chips y avisos en rojo van SOLO en tarjetas «lights» (superficie neutra).
  // Las tarjetas de color («tasks», «shop», «event») llevan texto, casillas y avatares, no controles: en algunos temas el rojo o el borde de control no llega al mínimo sobre ellas.
  // v2.4: aviso destacado (Callout): texto de tinta del tema sobre el fondo de los campos, también dentro de tarjetas de acento
  text('Aviso destacado (Callout): texto', t.colors.ink, t.colors.field);
  text('Aviso destacado (Callout): texto de apoyo', t.colors.muted, t.colors.field);
  // v2.4: estrellas (★ n), cuentas atrás y enlaces en texto sobre las tarjetas que los muestran
  text('Estrellas y saldos: texto de tinta sobre tarjeta «event»', t.cards.event.ink, card('event'));
  text('Estrellas y rutinas: texto de apoyo sobre tarjeta «tasks»', t.cards.tasks.sub, card('tasks'));
  // Botones y chips
  text('Botón principal / chip elegido', t.colors.onAccent, t.colors.accent);
  text('Botón secundario / chip sin elegir', t.colors.ink, t.colors.field);
  text('Botón + / − principal', t.step.primaryInk, t.step.primaryBg);
  text('Botón + / − secundario', t.step.secondaryInk, over(t.step.secondaryBg, card('thermo')));
  text('Chip de usuario (cabecera)', t.chip.ink, solid(t.chip.bg, page));
  text('Pestaña activa', t.tabs.activeInk, t.tabs.activeBg);
  text('Pestaña sin activar', t.tabs.ink, solid(t.tabs.bg, page));
  if (t.family === 'pro' || t.family === 'hogar') {
    text('Casilla de luz encendida (texto)', t.tile.onInk, t.tile.onBg);
    text('Casilla de luz apagada (texto)', t.tile.offInk, t.tile.offBg);
    if (t.family === 'pro') text('Etiqueta de tarjeta Pro (acento) sobre «air»', t.scheme === 'dark' ? t.colors.accent : t.cards.air.ink, card('air'));
    if (t.family === 'pro') text('Usuario (acento) sobre página', t.scheme === 'dark' ? t.colors.accent : t.colors.ink, page);
  }
  if (t.family === 'hogar') {
    // Píldora «Lluvia hoy»: blanco semitransparente sobre la tarjeta del tiempo
    const pill = over(t.pill, card('weather'));
    text('Píldora de lluvia', t.cards.weather.ink, pill);
  }
  if (t.toggle.showText) {
    text('Interruptor apagado: texto', t.toggle.knobOff, t.toggle.offBg);
    text('Interruptor encendido: texto', t.toggle.knobOn, t.toggle.onBg);
  }
  t.avatars.forEach((a, i) => text(`Avatar ${i + 1}: inicial`, a.ink, a.bg));

  // Componentes e indicadores de estado (>= 3:1)
  for (const [label, bg] of [['página', page], ['campo/tarjeta «lights»', card('lights')]]) {
    comp(`Borde de controles sobre ${label}`, t.colors.control, bg);
  }
  // Los interruptores solo están en tarjetas «lights»; las casillas, en «lights» y «tasks» (se dibujan con la tinta de la tarjeta)
  for (const k of ['lights', 'tasks']) {
    const cb = card(k);
    if (k === 'lights') {
    const offTrack = t.toggle.border > 0 ? t.toggle.offBorder : t.toggle.offBg;
    comp(`Interruptor apagado (contorno) sobre «${k}»`, offTrack, cb);
    const onTrack = t.toggle.border > 0 && t.toggle.onBorder !== 'transparent' ? t.toggle.onBorder : t.toggle.onBg;
    comp(`Interruptor encendido (pista) sobre «${k}»`, onTrack, cb);
    }
    comp(`Casilla sin marcar (borde, tinta de la tarjeta) sobre «${k}»`, t.cards[k].ink, cb);
    comp(`Casilla marcada (relleno) sobre «${k}»`, t.cards[k].ink, cb);
  }
  comp('Interruptor: pomo apagado sobre su pista', t.toggle.knobOff, over(t.toggle.offBg, card('lights')));
  comp('Interruptor: pomo encendido sobre su pista', t.toggle.knobOn, t.toggle.onBg);
  comp('Casilla marcada: tilde (fondo de la tarjeta) sobre relleno de tinta', card('tasks'), t.cards.tasks.ink);
  const stepBg = card('thermo');
  comp('Botón + / − principal (relleno o borde) sobre tarjeta termostato', t.step.primaryBorder !== 'transparent' && t.step.border > 0 ? t.step.primaryBorder : t.step.primaryBg, stepBg);
  comp('Botón + / − secundario (borde o relleno) sobre tarjeta termostato', t.step.secondaryBorder !== 'transparent' && t.step.border > 0 ? t.step.secondaryBorder : over(t.step.secondaryBg, stepBg), stepBg);
  // Chip, botón del calendario o casilla elegida: relleno de acento + contorno de tinta (la tinta siempre llega a 3:1)
  best('Elemento elegido (relleno de acento o contorno de tinta) sobre campo', [t.colors.accent, t.colors.ink], t.colors.field);
  best('Pestaña activa (relleno o contorno) sobre barra', [t.tabs.activeBg, t.tabs.activeBorder], solid(t.tabs.bg, page));
  // Con borde (Industrial, Lectura fácil) la barra queda delimitada por un contorno de tinta de la tarjeta
  for (const k of ['air', 'weather']) best(`Barra de aire (relleno o contorno) sobre tarjeta «${k}»`, [t.gauge.fill, t.gauge.border === 'transparent' ? 'transparent' : t.cards[k].ink], card(k));
  if (t.gauge.track !== 'transparent') comp('Barra de aire: relleno sobre su pista', t.gauge.fill, over(t.gauge.track, card('air')));
  // Botones secundarios (p. ej. «Aprobar», «Abrir tareas») dentro de la tarjeta «tasks»
  best('Botón secundario sobre tarjeta «tasks» (borde de controles o relleno de campo)', [t.colors.control, t.colors.field], card('tasks'));
  best('Barra de progreso de la restauración (relleno o contorno de tinta) sobre tarjeta «lights»', [t.colors.accent, t.colors.ink], card('lights'));
  comp('Calendario: días de vacaciones (contorno discontinuo de tinta) sobre tarjeta «lights»', t.colors.ink, card('lights'));
  comp('Filas del menú «Más»: borde de controles sobre la página', t.colors.control, page);
  comp('Piloto de estado «ok» sobre tarjeta «lights»', t.colors.ok, card('lights'));
  comp('Piloto de estado «bad» sobre tarjeta «lights»', t.colors.bad, card('lights'));
  comp('Icono del aviso superior (símbolo de tinta) sobre el aviso', t.colors.ink, t.colors.field);
  best('Calendario: día elegido / hoy (contorno de tinta o relleno) sobre tarjeta «lights»', [t.colors.ink], card('lights'));
  comp('Calendario: punto de «hay citas» (tinta) sobre tarjeta «lights»', t.colors.ink, card('lights'));
  // v2.5: iconos (src/icons.tsx). El icono usa la tinta del sitio donde está: se mide en cada contexto. Mínimo 3:1.
  comp('Icono de pestaña activa (tinta) sobre su relleno', t.tabs.activeInk, over(t.tabs.activeBg, solid(t.tabs.bg, page)));
  comp('Icono de pestaña sin activar sobre la barra', t.tabs.ink, solid(t.tabs.bg, page));
  comp('Icono de botón principal (onAccent) sobre acento', t.colors.onAccent, t.colors.accent);
  comp('Icono de botón secundario / fila de menú (tinta) sobre campo', t.colors.ink, t.colors.field);
  comp('Icono de acceso sobre la página (tinta)', t.colors.ink, page);
  for (const k of Object.keys(t.cards)) comp(`Icono sobre tarjeta «${k}» (tinta de la tarjeta)`, t.cards[k].ink, card(k));
  comp('Hucha rosa (relleno) sobre la página', t.icon.piggy, page);
  comp('Hucha rosa (relleno) sobre campo / tarjeta «lights»', t.icon.piggy, card('lights'));
  comp('Hucha rosa (relleno) sobre botón secundario (campo)', t.icon.piggy, t.colors.field);
  comp('Hucha: ojo y ranura (tinta) sobre el rosa', t.icon.piggyInk, t.icon.piggy);
  // v2.6: gráficos de Economía (se dibujan siempre dentro de tarjetas «lights»; además llevan números, formas y texto)
  t.chart.series.forEach((c, i) => comp(`Gráfico: color de serie ${i + 1} sobre tarjeta «lights»`, c, card('lights')));
  comp('Gráfico: marca de presupuesto (tinta) sobre tarjeta «lights»', t.cards.lights.ink, card('lights'));
  comp('Gráfico: números sobre porciones del anillo (tinta del tema) sobre tarjeta «lights»', t.cards.lights.ink, card('lights'));
  if (t.family === 'pro') {
    comp('Dial: arco relleno sobre tarjeta termostato', t.colors.accent, stepBg);
    comp('Arco del sol: sol sobre tarjeta reloj', t.colors.accent, card('clock'));
    comp('Arco del sol: línea sobre tarjeta reloj', t.colors.ink, card('clock'));
    comp('Casilla de luz encendida (relleno) sobre tarjeta «lights»', t.tile.onBg, card('lights'));
    comp('Casilla de luz apagada (borde) sobre tarjeta «lights»', t.tile.offBorder, card('lights'));
  }
  if (t.family === 'hogar') {
    // v2.5: casillas de luz de «Hogar alegre»: encendida (relleno o borde) y apagada (borde) se distinguen de la tarjeta, y entre sí por el relleno
    best('Casilla de luz encendida (relleno o borde) sobre tarjeta «lights»', [t.tile.onBg, t.tile.onBorder], card('lights'));
    comp('Casilla de luz apagada (borde) sobre tarjeta «lights»', t.tile.offBorder, card('lights'));
    // Encendida y apagada no se distinguen solo por el relleno: la casilla dice «Sí»/«No» con palabras (LightTile)
    text('Tarjeta de sombra dura: línea sobre página', t.cardShadow ? t.cardShadow.color : t.colors.ink, page);
  }
  return out;
}

const textMin = (t) => (t.family === 'lectura' ? 7 : 4.5);
const compMin = 3;

const args = new Set(process.argv.slice(2));
const rows = [];
let failures = 0;
const summary = [];
for (const family of FAMILIES) {
  for (const scheme of ['light', 'dark']) {
    const t = buildTokens(family, scheme);
    let nText = 0, nComp = 0, bad = 0, minText = Infinity, minComp = Infinity, aaa = 0, warn = 0;
    for (const p of pairs(t)) {
      const r = ratio(p.fg, p.bg);
      const min = p.kind === 'text' ? textMin(t) : compMin;
      const ok = r + 1e-9 >= min;
      const soft = p.kind === 'comp' && family === 'lectura' && r < 4.5; // aviso: objetivo 4,5:1 en Lectura fácil
      if (p.kind === 'text') { nText++; minText = Math.min(minText, r); if (r >= 7) aaa++; }
      else { nComp++; minComp = Math.min(minComp, r); }
      if (!ok) { bad++; failures++; }
      if (soft && ok) warn++;
      rows.push({ family, scheme, ...p, r, min, ok, soft });
    }
    summary.push({ family, scheme, nText, nComp, bad, minText, minComp, aaa, warn });
  }
}

const f2 = (n) => n.toFixed(2).padStart(5);
if (!args.has('--resumen') && !args.has('--md')) {
  let last = '';
  for (const r of rows) {
    const head = `${r.family}/${r.scheme}`;
    if (head !== last) { console.log(`\n== ${head} ==`); last = head; }
    const mark = !r.ok ? 'FALLA' : r.soft ? 'aviso' : 'ok   ';
    console.log(`${mark} ${f2(r.r)}:1 (mín ${r.min})  ${r.kind === 'text' ? 'T' : 'C'}  ${r.fg} sobre ${r.bg}  ${r.name}`);
  }
  console.log('');
}
if (args.has('--md')) {
  console.log('| Tema | Modo | Pares de texto | Texto mín. | Texto ≥ 7:1 | Pares de componente | Componente mín. | Fallos |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const s of summary)
    console.log(`| ${s.family} | ${s.scheme === 'light' ? 'claro' : 'oscuro'} | ${s.nText} | ${s.minText.toFixed(2)}:1 | ${s.aaa}/${s.nText} | ${s.nComp} | ${s.minComp.toFixed(2)}:1 | ${s.bad} |`);
} else {
  console.log('RESUMEN (texto: mín. 4,5:1 — Lectura fácil 7:1; componentes: mín. 3:1)');
  for (const s of summary)
    console.log(
      `${(s.family + '/' + s.scheme).padEnd(18)} texto ${String(s.nText).padStart(2)} pares (mín ${s.minText.toFixed(2)}:1, ${s.aaa} con ≥7:1) · componentes ${String(s.nComp).padStart(2)} pares (mín ${s.minComp.toFixed(2)}:1${s.warn ? `, ${s.warn} bajo 4,5:1` : ''}) · fallos ${s.bad}`,
    );
}
if (failures > 0) {
  console.error(`\n${failures} par(es) no llegan al mínimo.`);
  process.exit(1);
}
console.log('\nTodos los pares cumplen.');
