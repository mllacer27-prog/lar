// Almacén de claves en NAVEGADOR. NO es seguro: usa localStorage (sin cifrar, legible por cualquiera que use ese navegador y por
// cualquier script del mismo origen). Aquí acaban la clave del servidor, la huella del PIN y las preferencias.
// Si localStorage no está disponible (modo privado antiguo, bloqueado) se cae a un mapa en memoria: dura hasta cerrar la pestaña.
// Mismos nombres de método que secureStorage.ts.

/** false: en navegador no hay almacén seguro. La pantalla de Ajustes lo avisa. */
export const IS_SECURE_STORE = false;

const PREFIX = 'lar:';
const memory = new Map<string, string>();

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export async function getItemAsync(key: string): Promise<string | null> {
  try {
    const s = ls();
    if (s) return s.getItem(PREFIX + key);
  } catch {
    // acceso denegado: se usa la memoria
  }
  return memory.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  try {
    const s = ls();
    if (s) {
      s.setItem(PREFIX + key, value);
      memory.delete(key);
      return;
    }
  } catch {
    // cuota llena o bloqueado: se usa la memoria
  }
  memory.set(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  memory.delete(key);
  try {
    ls()?.removeItem(PREFIX + key);
  } catch {
    // nada que borrar
  }
}
