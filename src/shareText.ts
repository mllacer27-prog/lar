// Compartir / exportar texto. En móvil, el menú de compartir del sistema. La variante web descarga un archivo o usa navigator.share.
import { Share } from 'react-native';

/** Texto suelto (enlaces, JSON). */
export async function shareText(text: string): Promise<void> {
  await Share.share({ message: text });
}

/** Archivo de texto (CSV). En móvil se comparte el texto tal cual; el nombre solo lo usa la variante web. */
export async function shareFile(text: string, _filename: string, _mime: string): Promise<void> {
  await Share.share({ message: text });
}
