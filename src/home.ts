// Lógica de los dispositivos de la casa: qué es una luz, qué es el termostato y cómo se escala su temperatura.
import { fetchDevices, fetchDeviceState, type Control, type Device, type DeviceState } from './api';
import type { Config } from './config';
import { translate, type Key, type Lang } from './i18n';

export type DeviceKind = 'light' | 'thermostat' | 'other';

export type HomeDevice = {
  id: string;
  name: string;
  online: boolean;
  kind: DeviceKind;
  /** Encendido/apagado; null si no se pudo leer el estado. */
  on: boolean | null;
  state: DeviceState | null;
};

const SWITCH_CODES = ['switch_led', 'switch_1', 'switch'];

export function switchValue(status: Record<string, unknown>): boolean | null {
  for (const code of SWITCH_CODES) {
    const v = status[code];
    if (typeof v === 'boolean') return v;
  }
  return null;
}

function kindOf(state: DeviceState): DeviceKind {
  const hasTempSet = state.controls.some((c) => c.code === 'temp_set') || typeof state.status['temp_set'] === 'number';
  if (hasTempSet) return 'thermostat';
  return switchValue(state.status) === null ? 'other' : 'light';
}

function fromState(d: Device, state: DeviceState): HomeDevice {
  const kind = kindOf(state);
  return {
    id: d.id,
    name: d.name,
    online: d.online,
    kind,
    on: kind === 'light' ? switchValue(state.status) : null,
    state,
  };
}

/** Si el estado de un dispositivo no se pudo leer, se muestra como luz de estado desconocido (se acciona con «alternar»). */
function unknown(d: Device): HomeDevice {
  return { id: d.id, name: d.name, online: d.online, kind: 'light', on: null, state: null };
}

/** Lista los dispositivos y lee el estado de cada uno (5 a la vez para no saturar al servidor). */
export async function fetchHome(cfg: Config): Promise<HomeDevice[]> {
  const devices = await fetchDevices(cfg);
  const out: HomeDevice[] = new Array<HomeDevice>(devices.length);
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < devices.length) {
      const i = next;
      next += 1;
      const d = devices[i];
      try {
        out[i] = fromState(d, await fetchDeviceState(cfg, d.id));
      } catch {
        out[i] = unknown(d);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, devices.length) }, run));
  return out;
}

// ---- Termostato ----

export type Thermo = {
  id: string;
  name: string;
  online: boolean;
  /** false si el ajuste temp_set no está entre los controlables. */
  canSet: boolean;
  scale: number;
  /** Límites y paso en unidades crudas del dispositivo. */
  minRaw: number;
  maxRaw: number;
  stepRaw: number;
  /** Consigna y temperatura actual en grados reales. */
  target: number;
  current: number | null;
  min: number;
  max: number;
  power: boolean | null;
  mode: string | null;
};

const round1 = (v: number): number => Math.round(v * 10) / 10;

export function rawToReal(raw: number, scale: number): number {
  return round1(raw / Math.pow(10, scale));
}

export function realToRaw(real: number, scale: number): number {
  return Math.round(real * Math.pow(10, scale));
}

function numberOf(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function currentTemp(status: Record<string, unknown>, scale: number): number | null {
  for (const code of ['temp_current', 'va_temperature', 'current_temp']) {
    const raw = numberOf(status[code]);
    if (raw === null) continue;
    let real = raw / Math.pow(10, scale);
    // Algunos termostatos escalan la temperatura actual distinto de la consigna: si sale una temperatura imposible, se prueba /10.
    if (real > 50 && raw / 10 <= 50) real = raw / 10;
    return round1(real);
  }
  return null;
}

export function thermoOf(devices: HomeDevice[]): Thermo | null {
  const d = devices.find((x) => x.kind === 'thermostat');
  if (!d || !d.state) return null;
  const control: Control | undefined = d.state.controls.find((c) => c.code === 'temp_set');
  const rawTarget = numberOf(d.state.status['temp_set']);
  if (rawTarget === null) return null;
  const scale = control?.scale ?? 0;
  const minRaw = control?.min ?? rawTarget;
  const maxRaw = control?.max ?? rawTarget;
  const unit = control?.step && control.step > 0 ? control.step : 1;
  const wanted = Math.pow(10, scale) * 0.5; // medio grado por pulsación
  const stepRaw = Math.max(unit, Math.round(wanted / unit) * unit);
  const sw = d.state.status['switch'];
  const mode = d.state.status['mode'];
  return {
    id: d.id,
    name: d.name,
    online: d.online,
    canSet: control !== undefined,
    scale,
    minRaw,
    maxRaw,
    stepRaw,
    target: rawToReal(rawTarget, scale),
    current: currentTemp(d.state.status, scale),
    min: rawToReal(minRaw, scale),
    max: rawToReal(maxRaw, scale),
    power: typeof sw === 'boolean' ? sw : null,
    mode: typeof mode === 'string' ? mode : null,
  };
}

/** Consigna siguiente (+1) o anterior (-1) respetando el paso y los límites del aparato. */
export function stepTarget(t: Thermo, dir: 1 | -1): number {
  const raw = realToRaw(t.target, t.scale) + dir * t.stepRaw;
  return rawToReal(Math.min(t.maxRaw, Math.max(t.minRaw, raw)), t.scale);
}

const MODE_KEY: Record<string, Key & `thermoMode.${string}`> = {
  auto: 'thermoMode.auto',
  manual: 'thermoMode.manual',
  program: 'thermoMode.program',
  holiday: 'thermoMode.holiday',
  eco: 'thermoMode.eco',
  comfort: 'thermoMode.comfort',
  off: 'thermoMode.off',
};

/** Nombre del modo del termostato en el idioma activo; un modo desconocido se muestra tal cual. */
export function modeText(mode: string | null, lang: Lang): string {
  if (!mode) return '';
  const key = MODE_KEY[mode];
  return key ? translate(lang, key) : mode;
}

export function tempText(v: number): string {
  return v.toFixed(1);
}
