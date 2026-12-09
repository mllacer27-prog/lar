// Almacén de claves en móvil: envoltorio fino de expo-secure-store (Keychain / Keystore). Mismos nombres de método que ese módulo,
// de modo que el resto de la app no sabe en qué plataforma está. La variante web está en secureStorage.web.ts.
import * as SecureStore from 'expo-secure-store';

/** true si los datos quedan en un almacén cifrado del sistema. En navegador es false (ver secureStorage.web.ts). */
export const IS_SECURE_STORE = true;

export function getItemAsync(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}
export function setItemAsync(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value);
}
export function deleteItemAsync(key: string): Promise<void> {
  return SecureStore.deleteItemAsync(key);
}
