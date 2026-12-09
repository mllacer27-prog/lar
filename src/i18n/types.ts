// Tipos comunes de i18n. Sin imports de ejecución: los scripts de Node (scripts/i18n-check.mjs) cargan es/en/fr tal cual.
export type Lang = 'es' | 'en' | 'fr';
export type LangPref = 'auto' | Lang;

export const LANGS: Lang[] = ['es', 'en', 'fr'];
export const LANG_PREFS: LangPref[] = ['auto', 'es', 'en', 'fr'];

type Tuple<T, N extends number, R extends T[] = []> = R['length'] extends N ? R : Tuple<T, N, [...R, T]>;

/** Nombres de días y meses de cada idioma (sin Intl). Lunes = 0, igual que el resto de la app. */
export type CalNames = {
  days: Tuple<string, 7>;
  daysShort: Tuple<string, 7>;
  months: Tuple<string, 12>;
  monthsShort: Tuple<string, 12>;
};
