// Núcleo de i18n sin React: diccionarios, traducción, plurales y detección del idioma del móvil.
// El código que no es un componente (api.ts, stickers.ts, nfc.ts, data.tsx) usa tr()/trPlural() con el idioma activo,
// que LangProvider fija con setActiveLang(). Los componentes usan useI18n() (LangContext.tsx) para volver a pintarse al cambiar de idioma.
import { en, enCal } from './en';
import type { Dict, Key, PluralKey } from './es';
import { es, esCal } from './es';
import { fr, frCal } from './fr';
import type { CalNames, Lang, LangPref } from './types';

export type { Dict, Key, PluralKey } from './es';
export { LANGS, LANG_PREFS } from './types';
export type { CalNames, Lang, LangPref } from './types';

export type Vars = Record<string, string | number>;
/** Claves que no son plurales (las de plural se piden con plural()). */
export type PlainKey = Exclude<Key, PluralKey>;

const DICTS: Record<Lang, Dict> = { es, en, fr };
const CALS: Record<Lang, CalNames> = { es: esCal, en: enCal, fr: frCal };

export function calNames(lang: Lang): CalNames {
  return CALS[lang];
}

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

export function translate(lang: Lang, key: PlainKey, vars?: Vars): string {
  return fill(DICTS[lang][key], vars);
}

/** En español e inglés solo n = 1 es singular; en francés, 0 y 1. */
export function isSingular(lang: Lang, n: number): boolean {
  return lang === 'fr' ? n >= 0 && n < 2 : n === 1;
}

/** Elige la forma «singular|plural» de una clave _n. La variable {n} se rellena sola. */
export function translatePlural(lang: Lang, key: PluralKey, n: number, vars?: Vars): string {
  const forms = DICTS[lang][key].split('|');
  const form = isSingular(lang, n) ? forms[0] : forms[forms.length - 1];
  return fill(form, { n, ...vars });
}

/** Un texto de una clave que puede no existir (códigos del servidor). null si no existe. */
export function translateOptional(lang: Lang, key: string, vars?: Vars): string | null {
  const text = (DICTS[lang] as Record<string, string | undefined>)[key];
  return text === undefined ? null : fill(text, vars);
}

// ---- Idioma activo (para código fuera de React) ----

let active: Lang = 'es';

export function setActiveLang(lang: Lang): void {
  active = lang;
}

export function getActiveLang(): Lang {
  return active;
}

export function tr(key: PlainKey, vars?: Vars): string {
  return translate(active, key, vars);
}

export function trPlural(key: PluralKey, n: number, vars?: Vars): string {
  return translatePlural(active, key, n, vars);
}

// ---- Detección ----

/** «fr-FR» -> 'fr'. Cualquier idioma no soportado -> español. */
export function langFromLocale(locale: string | null | undefined): Lang {
  const base = (locale ?? '').toLowerCase().split(/[-_]/)[0];
  return base === 'en' ? 'en' : base === 'fr' ? 'fr' : 'es';
}

/** Idioma del dispositivo con Intl dentro de try/catch; si falla o no hay Intl, español. */
export function detectDeviceLang(): Lang {
  try {
    return langFromLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'es';
  }
}

export function resolveLang(pref: LangPref, detected: Lang): Lang {
  return pref === 'auto' ? detected : pref;
}
