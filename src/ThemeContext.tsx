import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import {
  buildTokens,
  DEFAULT_PREFS,
  loadPrefs,
  resolveScheme,
  savePrefs,
  type Theme,
  type ThemeFamily,
  type ThemeMode,
  type ThemePrefs,
} from './themes';

type ThemeCtx = {
  theme: Theme;
  prefs: ThemePrefs;
  setFamily: (f: ThemeFamily) => void;
  setMode: (m: ThemeMode) => void;
};

const Ctx = createContext<ThemeCtx | null>(null);

/** Aplica la familia y el modo guardados. No pinta nada hasta haber leído las preferencias. */
export function ThemeProvider({ fontsOk, children }: { fontsOk: boolean; children: ReactNode }) {
  const system = useColorScheme();
  const [prefs, setPrefs] = useState<ThemePrefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    loadPrefs().then((p) => {
      if (!alive) return;
      setPrefs(p);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback((next: ThemePrefs) => {
    setPrefs(next);
    savePrefs(next);
  }, []);

  const setFamily = useCallback((family: ThemeFamily) => update({ ...prefs, family }), [prefs, update]);
  const setMode = useCallback((mode: ThemeMode) => update({ ...prefs, mode }), [prefs, update]);

  const scheme = resolveScheme(prefs.mode, system);
  const theme = useMemo<Theme>(
    () => ({ ...buildTokens(prefs.family, scheme), fontsOk }),
    [prefs.family, scheme, fontsOk],
  );
  const value = useMemo<ThemeCtx>(() => ({ theme, prefs, setFamily, setMode }), [theme, prefs, setFamily, setMode]);

  if (!loaded) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useCtx(): ThemeCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return c;
}

export function useTheme(): Theme {
  return useCtx().theme;
}

export function useThemePrefs(): Pick<ThemeCtx, 'prefs' | 'setFamily' | 'setMode'> {
  const { prefs, setFamily, setMode } = useCtx();
  return { prefs, setFamily, setMode };
}
