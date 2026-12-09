// Almacenamiento del PIN y de la espera por fallos (almacén seguro del móvil o localStorage en web). SOLO la huella con sal y el contador de fallos: nunca el PIN
// ni importes. La espera se guarda aquí para que reiniciar la app no la salte.
import * as SecureStore from '../secureStorage';
import { isLockState, isPinRecord, type LockState, type PinRecord } from './pin';

const PIN_KEY = 'lar.money.pin';
const LOCK_KEY = 'lar.money.lock';

// VERSIÓN DE PRUEBA (EXPO_PUBLIC_DEMO=1): el PIN y la espera por fallos viven solo en memoria (nada en localStorage) y el PIN inicial es 1234.
// La condición es estática: en el build normal se elimina este bloque y el módulo del simulador no se incluye.
const demo: { pin: PinRecord | null; lock: LockState } | null =
  process.env.EXPO_PUBLIC_DEMO === '1'
    ? { pin: (require('../demo/mockServer') as typeof import('../demo/mockServer')).DEMO_PIN_RECORD, lock: { fails: 0, until: 0 } }
    : null;

export async function loadPin(): Promise<PinRecord | null> {
  if (demo) return demo.pin;
  try {
    const raw = await SecureStore.getItemAsync(PIN_KEY);
    if (!raw) return null;
    const rec: unknown = JSON.parse(raw);
    return isPinRecord(rec) ? rec : null;
  } catch {
    return null;
  }
}
export async function savePin(rec: PinRecord): Promise<void> {
  if (demo) {
    demo.pin = rec;
    return;
  }
  await SecureStore.setItemAsync(PIN_KEY, JSON.stringify(rec));
}
export async function clearPin(): Promise<void> {
  if (demo) {
    demo.pin = null;
    demo.lock = { fails: 0, until: 0 };
    return;
  }
  await SecureStore.deleteItemAsync(PIN_KEY);
  await SecureStore.deleteItemAsync(LOCK_KEY);
}

export async function loadLock(): Promise<LockState> {
  if (demo) return { ...demo.lock };
  try {
    const raw = await SecureStore.getItemAsync(LOCK_KEY);
    if (!raw) return { fails: 0, until: 0 };
    const s: unknown = JSON.parse(raw);
    return isLockState(s) ? s : { fails: 0, until: 0 };
  } catch {
    return { fails: 0, until: 0 };
  }
}
export async function saveLock(s: LockState): Promise<void> {
  if (demo) {
    demo.lock = { ...s };
    return;
  }
  if (s.fails === 0) await SecureStore.deleteItemAsync(LOCK_KEY);
  else await SecureStore.setItemAsync(LOCK_KEY, JSON.stringify(s));
}
