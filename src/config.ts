import * as SecureStore from './secureStorage';

export type Config = { backendUrl: string; apiKey: string };

const KEY = 'lar-config';
// Clave de cuando la app se llamaba Luces NFC: se lee una vez y se pasa a la nueva.
const LEGACY_KEY = 'luces-nfc-config';

/** Configuración de la versión de prueba: valores ficticios; no se lee ni se guarda nada (no hay servidor). */
const DEMO_CONFIG: Config = { backendUrl: 'demo', apiKey: 'demo' };

export async function loadConfig(): Promise<Config> {
  if (process.env.EXPO_PUBLIC_DEMO === '1') return { ...DEMO_CONFIG };
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (raw) return JSON.parse(raw) as Config;
    const old = await SecureStore.getItemAsync(LEGACY_KEY);
    if (old) {
      const cfg = JSON.parse(old) as Config;
      await SecureStore.setItemAsync(KEY, JSON.stringify(cfg));
      return cfg;
    }
  } catch {
    // almacén vacío o corrupto: se devuelve la config por defecto
  }
  return { backendUrl: '', apiKey: '' };
}

export async function saveConfig(cfg: Config): Promise<void> {
  if (process.env.EXPO_PUBLIC_DEMO === '1') return; // versión de prueba: no se guarda nada
  const clean: Config = {
    backendUrl: cfg.backendUrl.trim().replace(/\/+$/, ''),
    apiKey: cfg.apiKey.trim(),
  };
  await SecureStore.setItemAsync(KEY, JSON.stringify(clean));
}

export function isConfigured(cfg: Config): boolean {
  if (process.env.EXPO_PUBLIC_DEMO === '1') return true; // versión de prueba: siempre «conectada» al servidor simulado
  return cfg.backendUrl.length > 0 && cfg.apiKey.length > 0;
}
