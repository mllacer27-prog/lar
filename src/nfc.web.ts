// NFC en navegador: no soportado (Safari en iPad no tiene Web NFC; Chrome solo lo tiene en Android). Misma API que nfc.ts.
import { tr } from './i18n';

export async function nfcSupported(): Promise<boolean> {
  return false;
}

export async function writeLinkToTag(_url: string): Promise<void> {
  throw new Error(tr('nfc.webUnsupported'));
}
