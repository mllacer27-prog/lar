// Compartir / exportar en navegador. Los archivos se descargan con un Blob; el texto suelto usa el menú de compartir del navegador
// (navigator.share) o, si no existe, el portapapeles. Misma API que shareText.ts.
import { tr } from './i18n';

type ShareNav = { share?: (d: { text?: string }) => Promise<void> };

export async function shareText(text: string): Promise<void> {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as unknown as ShareNav & { clipboard?: { writeText: (s: string) => Promise<void> } });
  if (nav?.share) {
    try {
      await nav.share({ text });
      return;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return; // la persona cerró el menú
    }
  }
  if (nav?.clipboard) {
    await nav.clipboard.writeText(text);
    return;
  }
  throw new Error(tr('share.webUnsupported'));
}

export async function shareFile(text: string, filename: string, mime: string): Promise<void> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    throw new Error(tr('share.webUnsupported'));
  }
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
