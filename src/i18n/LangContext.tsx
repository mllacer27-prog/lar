// Proveedor de idioma: guarda la preferencia ('auto' | 'es' | 'en' | 'fr') en SecureStore (como ThemeContext)
// y, en 'auto', sigue el idioma del móvil (se vuelve a comprobar al volver a primer plano).
import * as SecureStore from '../secureStorage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import {
  detectDeviceLang,
  LANG_PREFS,
  resolveLang,
  setActiveLang,
  translate,
  translatePlural,
  type Lang,
  type LangPref,
  type PlainKey,
  type PluralKey,
  type Vars,
} from './index';

const PREF_KEY = 'lar-lang';

export type I18n = {
  /** Idioma en uso (ya resuelto). */
  lang: Lang;
  /** Preferencia guardada, con 'auto' incluido. */
  pref: LangPref;
  /** Idioma detectado en el móvil (para mostrarlo junto a «Automático»). */
  detected: Lang;
  setPref: (p: LangPref) => void;
  t: (key: PlainKey, vars?: Vars) => string;
  /** Plural: la clave acaba en _n y guarda «singular|plural». La variable {n} se rellena sola. */
  plural: (key: PluralKey, n: number, vars?: Vars) => string;
};

const Ctx = createContext<I18n | null>(null);

async function loadPref(): Promise<LangPref> {
  try {
    const raw = await SecureStore.getItemAsync(PREF_KEY);
    const found = LANG_PREFS.find((p) => p === raw);
    if (found) return found;
  } catch {
    // almacén vacío o no disponible: automático
  }
  return 'auto';
}

async function savePref(p: LangPref): Promise<void> {
  try {
    await SecureStore.setItemAsync(PREF_KEY, p);
  } catch {
    // si no se puede guardar, el idioma sigue aplicado hasta cerrar la app
  }
}

/** No pinta nada hasta haber leído la preferencia (evita un parpadeo de idioma). */
export function LangProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<LangPref>('auto');
  const [detected, setDetected] = useState<Lang>(() => detectDeviceLang());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    loadPref().then((p) => {
      if (!alive) return;
      setPrefState(p);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Si el usuario cambia el idioma del móvil con la app abierta, se nota al volver a ella
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setDetected(detectDeviceLang());
    });
    return () => sub.remove();
  }, []);

  const lang = resolveLang(pref, detected);
  // Antes de pintar a los hijos, para que tr() (api.ts, etc.) ya use el idioma correcto en este mismo render
  setActiveLang(lang);

  const setPref = useCallback((p: LangPref) => {
    setPrefState(p);
    savePref(p);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      pref,
      detected,
      setPref,
      t: (key, vars) => translate(lang, key, vars),
      plural: (key, n, vars) => translatePlural(lang, key, n, vars),
    }),
    [lang, pref, detected, setPref],
  );

  if (!loaded) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const c = useContext(Ctx);
  if (!c) throw new Error('useI18n debe usarse dentro de LangProvider');
  return c;
}
