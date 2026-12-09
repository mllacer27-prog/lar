// Crear una pegatina con código opaco: se da de alta en el servidor y en la etiqueta solo se graba lar://s/<código>.
import { createSticker, errorText, revokeSticker, stickerLink, type StickerInput } from './api';
import type { Config } from './config';
import { tr } from './i18n';
import { writeLinkToTag } from './nfc';
import type { Status } from './types';

/** Devuelve true si la pegatina quedó grabada. Si falla la grabación, la orden recién creada se revoca para no dejarla huérfana. */
export async function createAndWriteSticker(cfg: Config, input: StickerInput, onStatus: (s: Status) => void): Promise<boolean> {
  let code: string | null = null;
  try {
    onStatus({ kind: 'busy', text: tr('sticker.creating') });
    code = (await createSticker(cfg, input)).code;
    onStatus({ kind: 'busy', text: tr('sticker.approach') });
    await writeLinkToTag(stickerLink(code));
    onStatus({ kind: 'ok', text: tr('sticker.written', { name: input.name }) });
    return true;
  } catch (e) {
    if (code !== null) await revokeSticker(cfg, code).catch(() => undefined);
    onStatus({ kind: 'error', text: errorText(e) });
    return false;
  }
}
