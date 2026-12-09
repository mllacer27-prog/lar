// Fechas, textos y descripciones del tiempo en el idioma activo (es, en, fr). Sin Intl: los nombres salen de src/i18n.
// Las funciones que devuelven texto reciben `lang`; la lógica de fechas (occursOn, nextOccurrence…) no depende del idioma.
import type { CalEvent, Repeat, Task } from './api';
import { calNames, translate, translatePlural, type Key, type Lang } from './i18n';

/** Nombre del día (0 = lunes). */
export function dayName(i: number, lang: Lang): string {
  return calNames(lang).days[i] ?? '';
}
/** Nombre corto del día (0 = lunes). */
export function dayShort(i: number, lang: Lang): string {
  return calNames(lang).daysShort[i] ?? '';
}
/** Nombre del mes (0 = enero). */
export function monthName(i: number, lang: Lang): string {
  return calNames(lang).months[i] ?? '';
}
export function monthShort(i: number, lang: Lang): string {
  return calNames(lang).monthsShort[i] ?? '';
}
/** Los siete nombres cortos en orden, para filas de chips y cabeceras. */
export function daysShortList(lang: Lang): string[] {
  return [...calNames(lang).daysShort];
}

export const pad2 = (n: number): string => String(n).padStart(2, '0');

export function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

/** Lunes = 0 … domingo = 6 (igual que el campo day de las tareas). */
export function monIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** AAAA-MM-DD en hora local. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Interpreta AAAA-MM-DD como día local (a mediodía, para esquivar cambios de hora). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function addDaysISO(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function clockText(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** «martes 27 de octubre» / «Tuesday, October 27» / «mardi 27 octobre» (para insertar en una frase). */
export function dateLongPlain(d: Date, lang: Lang): string {
  return translate(lang, 'date.long', { day: dayName(monIndex(d), lang), d: d.getDate(), month: monthName(d.getMonth(), lang) });
}

/** «Martes 27 de octubre» (con mayúscula inicial, para títulos). */
export function dateLong(d: Date, lang: Lang): string {
  return capitalize(dateLongPlain(d, lang));
}

/** «27 de octubre» / «October 27» / «27 octobre». */
export function dayMonthLong(d: Date, lang: Lang): string {
  return translate(lang, 'date.dayMonth', { d: d.getDate(), month: monthName(d.getMonth(), lang) });
}

export function greeting(d: Date, lang: Lang): string {
  const h = d.getHours();
  if (h >= 6 && h < 13) return translate(lang, 'greeting.morning');
  if (h >= 13 && h < 21) return translate(lang, 'greeting.afternoon');
  return translate(lang, 'greeting.night');
}

/** Número de semana ISO 8601. */
export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - yearStart) / 86400000 + 1) / 7);
}

/** «Hoy», «Mañana» o «mié 28». */
export function relativeDay(iso: string, today: string, lang: Lang): string {
  if (iso === today) return translate(lang, 'common.today');
  if (iso === addDaysISO(today, 1)) return translate(lang, 'common.tomorrow');
  const d = parseISODate(iso);
  return `${dayShort(monIndex(d), lang)} ${d.getDate()}`;
}

/** «27 OCT» */
export function dayMonthShort(d: Date, lang: Lang): string {
  return `${d.getDate()} ${monthShort(d.getMonth(), lang).toUpperCase()}`;
}

export function userLabel(user: string | null): string {
  if (!user) return '';
  return capitalize(user.trim());
}

export function initial(name: string): string {
  const t = name.trim();
  return t.length === 0 ? '?' : t.charAt(0).toUpperCase();
}

/** Número estable a partir de un texto (para repartir colores entre personas). */
export function hashText(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003;
  return h;
}

// ---- Tiempo (códigos WMO de Open-Meteo) ----

export type WeatherKind = 'clear' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';

export function weatherKind(code: number): WeatherKind {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloud';
}

export function weatherText(code: number, lang: Lang): string {
  return translate(lang, weatherKey(code));
}

function weatherKey(code: number): Key & `weather.${string}` {
  if (code === 0) return 'weather.clear';
  if (code === 1) return 'weather.mostlyClear';
  if (code === 2) return 'weather.partly';
  if (code === 3) return 'weather.cloudy';
  if (code === 45 || code === 48) return 'weather.fog';
  if (code >= 51 && code <= 57) return 'weather.drizzle';
  if (code >= 61 && code <= 67) return 'weather.rain';
  if (code >= 71 && code <= 77) return 'weather.snow';
  if (code >= 80 && code <= 82) return 'weather.showers';
  if (code === 85 || code === 86) return 'weather.snowShowers';
  if (code >= 95) return 'weather.storm';
  return 'weather.cloudy';
}

/** Nivel de calidad del aire a partir del índice europeo (mismos tramos que el servidor; así se traduce en el móvil). */
export function airLevel(aqi: number, lang: Lang): string {
  const key =
    aqi <= 20
      ? 'air.level.good'
      : aqi <= 40
        ? 'air.level.fair'
        : aqi <= 60
          ? 'air.level.moderate'
          : aqi <= 80
            ? 'air.level.poor'
            : aqi <= 100
              ? 'air.level.veryPoor'
              : 'air.level.extreme';
  return translate(lang, key);
}

/** Cuántas de las 5 barras del indicador de aire se encienden (índice europeo de 0 a 100+). */
export function airBars(aqi: number): number {
  if (aqi <= 20) return 1;
  if (aqi <= 40) return 2;
  if (aqi <= 60) return 3;
  if (aqi <= 80) return 4;
  return 5;
}

export function roundTemp(v: number): number {
  return Math.round(v);
}

// ---- Tareas y citas ----

export function taskSort(a: Task, b: Task): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  // Primero las de un día de la semana, luego las de una fecha concreta (por fecha) y al final las sin día
  const rank = (t: Task): number => (t.date ? 7 : t.day === null ? 9 : t.day);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
  return a.at.localeCompare(b.at);
}

export type PersonTasks = { who: string; tasks: Task[]; pending: number };

export function groupByPerson(tasks: Task[]): PersonTasks[] {
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    const list = map.get(t.who);
    if (list) list.push(t);
    else map.set(t.who, [t]);
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'es'))
    .map(([who, list]) => {
      const sorted = [...list].sort(taskSort);
      return { who, tasks: sorted, pending: sorted.filter((t) => !t.done).length };
    });
}

/** Tareas pendientes ordenadas por persona y día, para la tarjeta del panel. */
export function pendingTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => !t.done)
    .sort((a, b) => a.who.localeCompare(b.who, 'es') || taskSort(a, b));
}

export function dayLabel(day: number | null, lang: Lang): string {
  return day === null ? translate(lang, 'common.noDay') : dayName(day, lang) || translate(lang, 'common.noDay');
}

export const REPEAT_KEY = {
  none: 'chip.repeat.none',
  weekly: 'chip.repeat.weekly',
  monthly: 'chip.repeat.monthly',
  yearly: 'chip.repeat.yearly',
} as const satisfies Record<Repeat, Key>;

export function repeatLabel(r: Repeat, lang: Lang): string {
  return translate(lang, REPEAT_KEY[r]);
}

/** «Cumpleaños: Mauro» para los cumpleaños; el título tal cual para el resto. */
export function eventTitle(e: CalEvent, lang: Lang): string {
  if (e.kind === 'birthday') return translate(lang, 'event.birthday', { title: e.title });
  if (e.kind === 'maintenance') return translate(lang, 'event.maintenance', { title: e.title });
  return e.title;
}

/** Días que tiene un mes (mes de 1 a 12). */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function diffDays(fromIso: string, toIso: string): number {
  const a = parseISODate(fromIso);
  const b = parseISODate(toIso);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

/** ¿La cita (o una de sus repeticiones) cae en ese día? Misma regla que el servidor: el 31 mensual cae el último día de los meses cortos y el 29-feb anual el 28. */
export function occursOn(e: CalEvent, iso: string): boolean {
  if (iso < e.date) return false;
  const rep = e.repeat ?? 'none';
  if (rep === 'none') return iso === e.date;
  if (rep === 'weekly') return diffDays(e.date, iso) % 7 === 0;
  const [y, m, d] = iso.split('-').map(Number);
  const [, m0, d0] = e.date.split('-').map(Number);
  if (rep === 'monthly') return d === Math.min(d0, daysInMonth(y, m));
  return m === m0 && d === Math.min(d0, daysInMonth(y, m));
}

/** Primer día igual o posterior a `fromIso` en el que cae la cita; null si ya no vuelve a caer. */
export function nextOccurrence(e: CalEvent, fromIso: string): string | null {
  const rep = e.repeat ?? 'none';
  const from = fromIso < e.date ? e.date : fromIso;
  if (rep === 'none') return e.date >= fromIso ? e.date : null;
  if (occursOn(e, from)) return from;
  if (rep === 'weekly') return addDaysISO(from, 7 - (diffDays(e.date, from) % 7));
  // mensual y anual: se prueba día a día como mucho un año y medio (con el 29-feb y los meses cortos siempre hay hueco)
  let cur = from;
  for (let i = 0; i < 400; i++) {
    cur = addDaysISO(cur, 1);
    if (occursOn(e, cur)) return cur;
  }
  return null;
}

/** Citas que caen en un día (con sus repeticiones), las de todo el día primero y luego por hora. */
export function eventsOn(events: CalEvent[], iso: string): CalEvent[] {
  return events
    .filter((e) => occursOn(e, iso))
    .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title, 'es'));
}

/** Próximas citas: cada una con la fecha de su siguiente repetición (las de hoy con hora ya pasada se saltan a la siguiente). */
export function upcomingEvents(events: CalEvent[], now: Date): CalEvent[] {
  const today = isoDate(now);
  const hm = clockText(now);
  const out: CalEvent[] = [];
  for (const e of events) {
    let next = nextOccurrence(e, today);
    if (next === today && e.time !== null && e.time < hm) next = nextOccurrence(e, addDaysISO(today, 1));
    if (next !== null) out.push({ ...e, date: next });
  }
  return out.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
}

/** «1730», «17:30», «9.05» -> «HH:MM». null = vacío (cita de todo el día), 'bad' = no válida. */
export function normalizeTime(raw: string): string | null | 'bad' {
  const s = raw.trim();
  if (s === '') return null;
  const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(s);
  if (!m) return 'bad';
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return 'bad';
  return `${pad2(h)}:${pad2(mi)}`;
}

/** Cuándo toca una tarea: «27 oct», «martes» o «sin día». */
export function taskWhen(t: Task, lang: Lang): string {
  if (t.date) {
    const s = shortDate(t.date, lang);
    if (s) return s;
  }
  return dayLabel(t.day, lang);
}

/** Cuadrícula del mes (lunes primero): una fecha ISO por día y null para los huecos; siempre filas completas de 7. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month - 1, 1, 12, 0, 0);
  const cells: (string | null)[] = Array.from({ length: monIndex(first) }, () => null);
  for (let d = 1; d <= daysInMonth(year, month); d++) cells.push(`${year}-${pad2(month)}-${pad2(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** «27 oct» a partir de una fecha ISO (AAAA-MM-DD…); vacío si no se entiende. */
export function shortDate(iso: string, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  return `${Number(m[3])} ${monthShort(Number(m[2]) - 1, lang)}`.trim();
}

// ---- Tiempo relativo, duraciones y búsqueda ----

/** «hace 2 h», «hace 3 días»… a partir de una marca de tiempo ISO. Pasada una semana, la fecha corta. */
export function timeAgo(iso: string, nowMs: number, lang: Lang): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.floor((nowMs - t) / 60000));
  if (min < 1) return translate(lang, 'ago.now');
  if (min < 60) return translate(lang, 'ago.min', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return translate(lang, 'ago.hour', { n: h });
  const d = Math.floor(h / 24);
  if (d < 7) return translatePlural(lang, 'ago.day_n', d);
  return shortDate(isoDate(new Date(t)), lang);
}

/** «35 min», «2 h», «1 h 05 min». */
export function durationText(totalMinutes: number, lang: Lang): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m < 60) return translate(lang, 'time.min', { m });
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? translate(lang, 'time.hour', { h }) : translate(lang, 'time.hourMin', { h, m: pad2(rest) });
}

/** «29 oct, 18:40» a partir de una marca de tiempo ISO (hora local del móvil). */
export function dateTimeShort(iso: string, lang: Lang): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return translate(lang, 'date.shortAt', { date: shortDate(isoDate(d), lang), time: clockText(d) });
}

/** Minutos desde medianoche de «HH:MM»; null si no es una hora. */
export function minutesOfDay(hhmm: string | null): number | null {
  const m = hhmm ? /^(\d{2}):(\d{2})$/.exec(hhmm) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minúsculas y sin tildes, para buscar sin distinguir «Cafe» de «café». */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Días entre dos fechas ISO (inclusive de uno y otro: del 1 al 1 = 1 día). */
export function daysBetweenInclusive(fromIso: string, toIso: string): number {
  return diffDays(fromIso, toIso) + 1;
}

/** Texto de un campo de lista (separada por comas o por saltos de línea) -> elementos limpios y sin repetidos. No recorta: quien lo usa comprueba los límites y avisa. */
export function splitList(raw: string, sep: RegExp = /[,;\n]/): string[] {
  const out: string[] = [];
  for (const part of raw.split(sep)) {
    const v = part.trim().replace(/\s+/g, ' ');
    if (v && !out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

/** ¿Cabe la lista en los límites del servidor (nº de elementos y longitud de cada uno)? */
export function listFits(items: string[], maxItems: number, maxLen: number): boolean {
  return items.length <= maxItems && items.every((x) => [...x].length <= maxLen);
}

/**
 * Primer día con lluvia en la previsión (hoy incluido): código de lluvia o tormenta, o probabilidad >= 50 %.
 * Devuelve su posición en `daily` (0 = hoy) o null si no hay lluvia a la vista.
 */
export function firstRainDay(daily: { code: number; rain: number | null }[], horizon = 5): number | null {
  for (let i = 0; i < Math.min(daily.length, horizon); i++) {
    const d = daily[i];
    const kind = weatherKind(d.code);
    if (kind === 'rain' || kind === 'storm' || (d.rain !== null && d.rain >= 50)) return i;
  }
  return null;
}
