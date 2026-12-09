// Mantener la pantalla encendida en navegador con la Screen Wake Lock API (Safari 16.4+, Chrome, Edge). Si el navegador no la tiene,
// keepAwakeSupported() es false y Ajustes lo explica. El sistema suelta el bloqueo al ocultar la pestaña: se vuelve a pedir al volver.

type Sentinel = { release: () => Promise<void> };
type WakeNav = { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };

const wanted = new Set<string>();
let sentinel: Sentinel | null = null;
let listening = false;

function api(): WakeNav['wakeLock'] | undefined {
  return typeof navigator === 'undefined' ? undefined : (navigator as unknown as WakeNav).wakeLock;
}

export function keepAwakeSupported(): boolean {
  return api() !== undefined;
}

async function acquire(): Promise<void> {
  const wl = api();
  if (!wl || sentinel || wanted.size === 0) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  try {
    sentinel = await wl.request('screen');
  } catch {
    sentinel = null; // denegado (batería baja, política del navegador): no es un error de la app
  }
}

async function release(): Promise<void> {
  const s = sentinel;
  sentinel = null;
  try {
    await s?.release();
  } catch {
    // ya estaba suelto
  }
}

function listen(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void acquire();
    else sentinel = null; // el sistema ya lo soltó al ocultarse
  });
}

export async function keepAwakeOn(tag: string): Promise<void> {
  if (!keepAwakeSupported()) return;
  wanted.add(tag);
  listen();
  await acquire();
}
export async function keepAwakeOff(tag: string): Promise<void> {
  wanted.delete(tag);
  if (wanted.size === 0) await release();
}
