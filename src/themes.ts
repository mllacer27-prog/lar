// Temas de Lar: los tokens viven en tokens.ts (sin dependencias, para poder validar el contraste con Node);
// aquí están las etiquetas traducibles y la persistencia de la preferencia en expo-secure-store.
import * as SecureStore from './secureStorage';
import type { Key } from './i18n';
import { DEFAULT_PREFS, FAMILIES, MODES, type ThemePrefs } from './tokens';

export * from './tokens';

/** Claves de i18n (src/i18n) con el nombre, la descripción y el modo de cada tema. Se traducen con t(). */
export const FAMILY_LABEL = {
  industrial: 'theme.industrial',
  hogar: 'theme.hogar',
  pro: 'theme.pro',
  lectura: 'theme.lectura',
} as const satisfies Record<(typeof FAMILIES)[number], Key>;

export const FAMILY_HINT = {
  industrial: 'theme.industrial.hint',
  hogar: 'theme.hogar.hint',
  pro: 'theme.pro.hint',
  lectura: 'theme.lectura.hint',
} as const satisfies Record<(typeof FAMILIES)[number], Key>;

export const MODE_LABEL = {
  auto: 'seg.mode.auto',
  light: 'seg.mode.light',
  dark: 'seg.mode.dark',
} as const satisfies Record<(typeof MODES)[number], Key>;

// ---- Persistencia (expo-secure-store) ----

const PREFS_KEY = 'lar-theme';

export async function loadPrefs(): Promise<ThemePrefs> {
  try {
    const raw = await SecureStore.getItemAsync(PREFS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<ThemePrefs>;
      const family = FAMILIES.find((f) => f === v.family);
      const mode = MODES.find((m) => m === v.mode);
      return { family: family ?? DEFAULT_PREFS.family, mode: mode ?? DEFAULT_PREFS.mode };
    }
  } catch {
    // almacén vacío o corrupto: se usan los valores por defecto
  }
  return DEFAULT_PREFS;
}

export async function savePrefs(prefs: ThemePrefs): Promise<void> {
  try {
    await SecureStore.setItemAsync(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // si no se puede guardar, el tema sigue aplicado hasta cerrar la app
  }
}
