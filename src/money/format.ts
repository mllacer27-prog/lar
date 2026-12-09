// Formato y lectura de importes (céntimos) y meses para Economía. Sin Intl: así sale igual en todos los móviles.
import { monthName } from '../format';
import type { Lang } from '../i18n';

export const MAX_CENTS = 100000000;

function group(n: string, sep: string): string {
  return n.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** 123456 -> «1.234,56 €» (es), «€1,234.56» (en), «1 234,56 €» (fr, espacios duros). */
export function formatMoney(cents: number, lang: Lang, opts: { sign?: boolean; noCents?: boolean } = {}): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const showFrac = !(opts.noCents && abs % 100 === 0);
  const sign = neg ? '−' : opts.sign && cents > 0 ? '+' : '';
  if (lang === 'en') return `${sign}€${group(String(whole), ',')}${showFrac ? `.${frac}` : ''}`;
  const sep = lang === 'fr' ? ' ' : '.';
  return `${sign}${group(String(whole), sep)}${showFrac ? `,${frac}` : ''} €`;
}

/** Importe sin símbolo para rellenar un campo de edición: «12,50» (es/fr) o «12.50» (en). */
export function editAmount(cents: number | null, lang: Lang): string {
  if (cents === null) return '';
  const w = Math.floor(cents / 100);
  const f = String(cents % 100).padStart(2, '0');
  return cents % 100 === 0 ? String(w) : `${w}${lang === 'en' ? '.' : ','}${f}`;
}

/**
 * Lee un importe escrito a mano en céntimos. Acepta «12», «12,5», «12,50», «12.5». Un solo separador con tres cifras detrás
 * («1.500») es ambiguo y se rechaza (null) para no equivocarse en mil veces. Devuelve null si no es válido o no está entre 0,01 y 1.000.000.
 */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[\s €]/g, '');
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split(/[.,]/);
  const cents = parseInt(w, 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
  return cents >= 1 && cents <= MAX_CENTS ? cents : null;
}

// ---- Meses «AAAA-MM» ----

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}
export function shiftMonth(month: string, delta: number): string {
  const y = parseInt(month.slice(0, 4), 10);
  const m = parseInt(month.slice(5, 7), 10) - 1 + delta;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}
export function monthLabel(month: string, lang: Lang, short = false): string {
  const m = parseInt(month.slice(5, 7), 10) - 1;
  const name = monthName(m, lang);
  const cap = name.charAt(0).toUpperCase() + name.slice(1);
  return short ? `${cap.slice(0, 3)} ${month.slice(2, 4)}` : `${cap} ${month.slice(0, 4)}`;
}
export function lastMonths(current: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => shiftMonth(current, i - (n - 1)));
}
