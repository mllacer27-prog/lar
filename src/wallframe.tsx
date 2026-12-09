// Modo «marco de pared» (opcional, desactivado por defecto): mantiene la pantalla encendida mientras la app está abierta (expo-keep-awake en móvil, Screen Wake Lock API en navegador).
// La preferencia es un simple sí/no y se guarda en expo-secure-store (no contiene datos personales).
import { keepAwakeOff, keepAwakeOn, keepAwakeSupported } from './keepAwake';
import * as SecureStore from './secureStorage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const KEY = 'lar.wallframe';
const TAG = 'lar-wallframe';

/** supported: false si el navegador no tiene Screen Wake Lock (en móvil siempre true). */
type Wall = { on: boolean; setOn: (v: boolean) => void; supported: boolean };
const WallContext = createContext<Wall>({ on: false, setOn: () => undefined, supported: true });

export function WallFrameProvider({ children }: { children: ReactNode }) {
  const [on, setOnState] = useState(false);

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(KEY)
      .then((v) => {
        if (alive && v === '1') setOnState(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (on) keepAwakeOn(TAG).catch(() => undefined);
    else keepAwakeOff(TAG).catch(() => undefined);
    return () => {
      keepAwakeOff(TAG).catch(() => undefined);
    };
  }, [on]);

  const value = useMemo<Wall>(
    () => ({
      on,
      setOn: (v) => {
        setOnState(v);
        SecureStore.setItemAsync(KEY, v ? '1' : '0').catch(() => undefined);
      },
      supported: keepAwakeSupported(),
    }),
    [on],
  );
  return <WallContext.Provider value={value}>{children}</WallContext.Provider>;
}

export function useWallFrame(): Wall {
  return useContext(WallContext);
}
