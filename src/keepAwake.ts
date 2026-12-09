// Mantener la pantalla encendida en móvil (expo-keep-awake). La variante web usa la Screen Wake Lock API (keepAwake.web.ts).
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/** En móvil siempre se puede. */
export function keepAwakeSupported(): boolean {
  return true;
}
export async function keepAwakeOn(tag: string): Promise<void> {
  await activateKeepAwakeAsync(tag);
}
export async function keepAwakeOff(tag: string): Promise<void> {
  await deactivateKeepAwake(tag);
}
