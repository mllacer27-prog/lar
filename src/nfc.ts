import NfcManager, { Ndef, NfcTech } from 'react-native-nfc-manager';
import { tr } from './i18n';

export async function nfcSupported(): Promise<boolean> {
  try {
    return await NfcManager.isSupported();
  } catch {
    return false;
  }
}

/** Graba un enlace en una pegatina NFC. Acerca la pegatina cuando el sistema lo pida. */
export async function writeLinkToTag(url: string): Promise<void> {
  await NfcManager.start();
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, {
      alertMessage: tr('nfc.alert'),
    });
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(url)]);
    if (!bytes) throw new Error(tr('nfc.prepareFail'));
    await NfcManager.ndefHandler.writeNdefMessage(bytes);
  } finally {
    NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}
