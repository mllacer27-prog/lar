import type { Config } from './config';
import { getActiveLang, tr, translateOptional, type Key } from './i18n';
import type { Status } from './types';

export type Scene = { id: string; name: string };
export type Device = { id: string; name: string; online: boolean };
export type Action = 'on' | 'off' | 'toggle';
export type CommandResult = { ok: number; failed: { id: string; error: string }[] };

export const ACTION_KEY = {
  on: 'action.on',
  off: 'action.off',
  toggle: 'action.toggle',
} as const satisfies Record<Action, Key>;

/** «Encender», «Apagar» o «Alternar» en el idioma activo. */
export function actionLabel(a: Action): string {
  return tr(ACTION_KEY[a]);
}

/** Error del servidor con su código HTTP (404 = no existe, 503 = servidor sin configurar, etc.). */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Mensaje para un código HTTP, en el idioma activo.
 * Los textos que manda el servidor (`error`) vienen en español y se muestran tal cual.
 * TODO(servidor): que el Worker envíe también un `code` estable (por ejemplo {"error":"…","code":"rate_limited"}).
 * Para cada código se añade la clave `srv.<code>` en src/i18n/es.ts, en.ts y fr.ts y esta función la usa en lugar del
 * texto del servidor (ya está cableado: translateOptional). Mientras el servidor no envíe `code`, sale su texto en español.
 */
export function statusMessage(status: number, serverMsg?: string, retryAfter?: string | null, serverCode?: string): string {
  const coded = serverCode && /^[a-z0-9_]{1,40}$/.test(serverCode) ? translateOptional(getActiveLang(), `srv.${serverCode}`) : null;
  const msg = coded ?? serverMsg;
  const wait = retryAfter && /^\d{1,4}$/.test(retryAfter) ? ` ${tr('err.retryAfter', { s: retryAfter })}` : '';
  switch (status) {
    case 400:
      return msg ?? tr('err.http400');
    case 401:
      return msg ?? tr('err.http401');
    case 403:
      return msg ?? tr('err.http403');
    case 404:
      return msg ?? tr('err.http404');
    case 405:
      return tr('err.http405');
    case 409:
      return msg ?? tr('err.http409');
    case 413:
      return msg ?? tr('err.http413');
    case 429:
      return `${msg ?? tr('err.http429')}${wait}`;
    case 503:
      return `${msg ?? tr('err.http503')}${wait}`;
    default:
      return msg ?? (status >= 500 ? tr('err.http5xx') : tr('err.httpOther', { status }));
  }
}

export async function call<T>(cfg: Config, path: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  // VERSIÓN DE PRUEBA (build con EXPO_PUBLIC_DEMO=1): responde el servidor simulado en memoria, ANTES de cualquier fetch.
  // La condición es estática: sin la variable, el empaquetador elimina este bloque y el simulador no entra en el build normal.
  if (process.env.EXPO_PUBLIC_DEMO === '1') {
    const { demoRequest } = require('./demo/mockServer') as typeof import('./demo/mockServer');
    await new Promise<void>((r) => setTimeout(r, 120)); // un poco de latencia para que se note el trabajo
    const res = demoRequest(method, path, body);
    if (res.status >= 400) {
      const data = res.body as { error?: unknown; code?: unknown };
      const msg = typeof data.error === 'string' && data.error.length > 0 ? data.error : undefined;
      throw new ApiError(res.status, statusMessage(res.status, msg, res.retryAfter ?? null, typeof data.code === 'string' ? data.code : undefined));
    }
    return res.body as T;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(`${cfg.backendUrl}${path}`, {
      method,
      headers: {
        'x-api-key': cfg.apiKey,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: unknown; code?: unknown };
    if (!res.ok) {
      const msg = typeof data.error === 'string' && data.error.length > 0 ? data.error : undefined;
      const code = typeof data.code === 'string' ? data.code : undefined;
      throw new ApiError(res.status, statusMessage(res.status, msg, res.headers.get('retry-after'), code));
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error(tr('err.timeout'));
    }
    throw new Error(tr('err.network'));
  } finally {
    clearTimeout(timer);
  }
}

/** Como `call`, pero devuelve el cuerpo como texto (CSV). Los errores del servidor llegan igual que en `call`. */
export async function callText(cfg: Config, path: string): Promise<string> {
  if (process.env.EXPO_PUBLIC_DEMO === '1') {
    const { demoRequest } = require('./demo/mockServer') as typeof import('./demo/mockServer');
    await new Promise<void>((r) => setTimeout(r, 120));
    const res = demoRequest('GET', path);
    if (res.status >= 400) {
      const data = res.body as { error?: unknown };
      throw new ApiError(res.status, statusMessage(res.status, typeof data.error === 'string' ? data.error : undefined, res.retryAfter ?? null));
    }
    return res.text ?? '';
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${cfg.backendUrl}${path}`, { method: 'GET', headers: { 'x-api-key': cfg.apiKey }, signal: controller.signal });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: unknown };
      const msg = typeof data.error === 'string' && data.error.length > 0 ? data.error : undefined;
      throw new ApiError(res.status, statusMessage(res.status, msg, res.headers.get('retry-after')));
    }
    return await res.text();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new Error(tr('err.timeout'));
    throw new Error(tr('err.network'));
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchScenes(cfg: Config): Promise<Scene[]> {
  return (await call<{ scenes: Scene[] }>(cfg, '/scenes', 'GET')).scenes;
}

export async function runScene(cfg: Config, sceneId: string): Promise<void> {
  await call(cfg, `/scenes/${encodeURIComponent(sceneId)}/run`, 'POST');
}

export async function fetchDevices(cfg: Config): Promise<Device[]> {
  return (await call<{ devices: Device[] }>(cfg, '/devices', 'GET')).devices;
}

export async function runCommand(cfg: Config, action: Action, deviceIds: string[]): Promise<CommandResult> {
  return call<CommandResult>(cfg, '/commands', 'POST', { provider: 'tuya', action, deviceIds });
}

// ---- Panel de casa: usuario, tiempo, dispositivos, tareas, compra y citas ----

export type Me = { user: string };

export type WeatherCurrent = {
  temp: number;
  feels: number;
  humidity: number;
  wind: number;
  code: number;
  isDay: boolean;
};
/** sunrise y sunset en «HH:MM» (hora local del servidor); null si no hay dato. */
export type WeatherDay = { date: string; min: number; max: number; rain: number | null; code: number; sunrise: string | null; sunset: string | null };
export type Air = { aqi: number; level: string; pm25: number | null; pm10: number | null; o3: number | null; no2: number | null };
export type Weather = {
  place: string;
  current: WeatherCurrent;
  daily: WeatherDay[];
  air: Air | null;
  /** Amanecer y atardecer de hoy en «HH:MM». */
  sunrise: string | null;
  sunset: string | null;
};

/** Ajuste controlable de un dispositivo. En enteros, min/max/step están en unidades crudas (ver scale). */
export type Control = {
  code: string;
  type: string;
  min?: number;
  max?: number;
  step?: number;
  scale?: number;
  unit?: string;
  range?: string[];
};
export type DeviceState = { id: string; status: Record<string, unknown>; controls: Control[] };

export type Task = {
  id: string;
  who: string;
  text: string;
  day: number | null;
  date?: string | null;
  done: boolean;
  by: string;
  at: string;
  /** Estrellas que da (0-5). Las tareas antiguas no traen el campo: se leen como 0 (starsOf). */
  stars?: number;
  /** Quién y cuándo la aprobó. Una tarea aprobada ya no admite cambios de estrellas, persona ni estado. */
  approvedBy?: string;
  approvedAt?: string;
};
export type TaskInput = { who: string; text: string; day: number | null; date?: string | null; stars?: number };

export function starsOf(t: Task): number {
  return typeof t.stars === 'number' && t.stars > 0 ? Math.min(5, Math.floor(t.stars)) : 0;
}
export type ShopItem = { id: string; name: string; low: boolean; once: boolean; at?: string; by?: string };
export type Repeat = 'none' | 'weekly' | 'monthly' | 'yearly';
export type EventKind = 'event' | 'birthday' | 'maintenance';
export type CalEvent = { id: string; title: string; date: string; time: string | null; repeat?: Repeat; kind?: EventKind; by: string; at?: string };
export type EventInput = { title: string; date: string; time: string | null; repeat?: Repeat; kind?: EventKind };

export async function fetchMe(cfg: Config): Promise<Me> {
  return call<Me>(cfg, '/me', 'GET');
}

export async function fetchWeather(cfg: Config): Promise<Weather> {
  return call<Weather>(cfg, '/weather', 'GET');
}

export async function fetchDeviceState(cfg: Config, id: string): Promise<DeviceState> {
  return call<DeviceState>(cfg, `/devices/${encodeURIComponent(id)}/state`, 'GET');
}

/** Cambia un ajuste del dispositivo (el servidor solo admite switch, temp_set y mode). */
export async function setDevice(cfg: Config, id: string, code: string, value: boolean | number | string): Promise<void> {
  await call(cfg, `/devices/${encodeURIComponent(id)}/set`, 'POST', { code, value });
}

export async function fetchTasks(cfg: Config): Promise<Task[]> {
  return (await call<{ tasks: Task[] }>(cfg, '/tasks', 'GET')).tasks;
}

export async function createTask(cfg: Config, input: TaskInput): Promise<Task> {
  return (await call<{ task: Task }>(cfg, '/tasks', 'POST', input)).task;
}

export async function updateTask(cfg: Config, id: string, patch: Partial<TaskInput> & { done?: boolean }): Promise<Task> {
  return (await call<{ task: Task }>(cfg, `/tasks/${encodeURIComponent(id)}`, 'PATCH', patch)).task;
}

/** Aprueba una tarea hecha con estrellas. El servidor lo concede una sola vez por tarea; los puntos van a quien hizo la tarea. */
export type ApproveResult = { task: Task; awarded: boolean; who: string; stars: number; balance: number };
export async function approveTask(cfg: Config, id: string): Promise<ApproveResult> {
  return call<ApproveResult>(cfg, `/tasks/${encodeURIComponent(id)}/approve`, 'POST', {});
}

export async function deleteTask(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/tasks/${encodeURIComponent(id)}`, 'DELETE');
}

export async function fetchShopping(cfg: Config): Promise<ShopItem[]> {
  return (await call<{ items: ShopItem[] }>(cfg, '/shopping', 'GET')).items;
}

export async function addShopItem(cfg: Config, input: { name: string; low: boolean; once: boolean }): Promise<ShopItem> {
  return (await call<{ item: ShopItem }>(cfg, '/shopping/items', 'POST', input)).item;
}

export async function patchShopItem(cfg: Config, id: string, patch: { low?: boolean; name?: string }): Promise<ShopItem> {
  return (await call<{ item: ShopItem }>(cfg, `/shopping/items/${encodeURIComponent(id)}`, 'PATCH', patch)).item;
}

export async function deleteShopItem(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/shopping/items/${encodeURIComponent(id)}`, 'DELETE');
}

/** «Ya la he hecho»: desmarca los productos fijos y borra los puntuales. */
export async function shopBought(cfg: Config): Promise<void> {
  await call(cfg, '/shopping/bought', 'POST');
}

export async function fetchEvents(cfg: Config): Promise<CalEvent[]> {
  return (await call<{ events: CalEvent[] }>(cfg, '/events', 'GET')).events;
}

export async function createEvent(cfg: Config, input: EventInput): Promise<CalEvent> {
  return (await call<{ event: CalEvent }>(cfg, '/events', 'POST', input)).event;
}

export async function deleteEvent(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/events/${encodeURIComponent(id)}`, 'DELETE');
}

// ---- Servidor v2.4: estrellas y premios ----

export type Prize = { id: string; name: string; cost: number; by?: string; at?: string };
export type StarMove = { at: string; who: string; n: number; label: string };
export type Stars = { balances: Record<string, number>; prizes: Prize[]; recent: StarMove[] };
export type RedeemResult = { ok: boolean; who: string; prize: { id: string; name: string; cost: number }; balance: number };

export async function fetchStars(cfg: Config): Promise<Stars> {
  const r = await call<Partial<Stars>>(cfg, '/stars', 'GET');
  return { balances: r.balances ?? {}, prizes: r.prizes ?? [], recent: r.recent ?? [] };
}

/** Con `id` el servidor vuelve a crear un premio borrado con el mismo identificador (sirve para «Deshacer»). */
export async function createPrize(cfg: Config, input: { name: string; cost: number; id?: string }): Promise<Prize> {
  return (await call<{ prize: Prize }>(cfg, '/prizes', 'POST', input)).prize;
}

export async function deletePrize(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/prizes/${encodeURIComponent(id)}`, 'DELETE');
}

export async function redeemPrize(cfg: Config, id: string, who: string): Promise<RedeemResult> {
  return call<RedeemResult>(cfg, `/prizes/${encodeURIComponent(id)}/redeem`, 'POST', { who });
}

// ---- Ficha de emergencia ----
// Cada campo es { value, share }. La ficha NO se guarda en el móvil: solo vive en el estado de la pantalla mientras está abierta.

export type EField = { value: string; share: boolean };
export type EPerson = { name: EField; allergies: EField; medication: EField; blood: EField };
export type EContact = { name: EField; phone: EField };
export type Emergency = {
  people: EPerson[];
  contacts: EContact[];
  doctors: EContact[];
  insurance: { company: EField; paperLocation: EField };
  notes: EField;
  updatedAt?: string;
  updatedBy?: string;
};

export const EMERGENCY_LIMITS = { people: 8, contacts: 6, doctors: 4, name: 30, contactName: 40, phone: 15, allergies: 120, medication: 120, company: 60, paperLocation: 80, notes: 300 } as const;
export const BLOOD_TYPES = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const emptyField = (): EField => ({ value: '', share: false });
export const emptyPerson = (): EPerson => ({ name: emptyField(), allergies: emptyField(), medication: emptyField(), blood: emptyField() });
export const emptyContact = (): EContact => ({ name: emptyField(), phone: emptyField() });
export const emptyEmergency = (): Emergency => ({
  people: [],
  contacts: [],
  doctors: [],
  insurance: { company: emptyField(), paperLocation: emptyField() },
  notes: emptyField(),
});

const asField = (x: unknown): EField => {
  const o = (x && typeof x === 'object' ? x : {}) as { value?: unknown; share?: unknown };
  return { value: typeof o.value === 'string' ? o.value : '', share: o.share === true };
};
function asList<T>(x: unknown, f: (o: Record<string, unknown>) => T): T[] {
  return Array.isArray(x) ? x.map((o) => f((o && typeof o === 'object' ? o : {}) as Record<string, unknown>)) : [];
}

/** Normaliza lo que manda el servidor (campos que falten = vacíos). */
export function readEmergency(raw: unknown): Emergency {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ins = (o.insurance && typeof o.insurance === 'object' ? o.insurance : {}) as Record<string, unknown>;
  return {
    people: asList(o.people, (p) => ({ name: asField(p.name), allergies: asField(p.allergies), medication: asField(p.medication), blood: asField(p.blood) })),
    contacts: asList(o.contacts, (p) => ({ name: asField(p.name), phone: asField(p.phone) })),
    doctors: asList(o.doctors, (p) => ({ name: asField(p.name), phone: asField(p.phone) })),
    insurance: { company: asField(ins.company), paperLocation: asField(ins.paperLocation) },
    notes: asField(o.notes),
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : undefined,
    updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy : undefined,
  };
}

/** Solo los campos de la lista blanca (el servidor rechaza los desconocidos, así que no se reenvían updatedAt ni updatedBy). */
function emergencyBody(e: Emergency): Omit<Emergency, 'updatedAt' | 'updatedBy'> {
  const f = (x: EField): EField => ({ value: x.value.trim(), share: x.share });
  return {
    people: e.people.map((p) => ({ name: f(p.name), allergies: f(p.allergies), medication: f(p.medication), blood: f(p.blood) })),
    contacts: e.contacts.map((p) => ({ name: f(p.name), phone: f(p.phone) })),
    doctors: e.doctors.map((p) => ({ name: f(p.name), phone: f(p.phone) })),
    insurance: { company: f(e.insurance.company), paperLocation: f(e.insurance.paperLocation) },
    notes: f(e.notes),
  };
}

export async function fetchEmergency(cfg: Config): Promise<{ emergency: Emergency; guestEnabled: boolean }> {
  const r = await call<{ emergency?: unknown; guestEnabled?: unknown }>(cfg, '/emergency', 'GET');
  return { emergency: readEmergency(r.emergency), guestEnabled: r.guestEnabled === true };
}

export async function saveEmergency(cfg: Config, e: Emergency): Promise<Emergency> {
  const r = await call<{ emergency?: unknown }>(cfg, '/emergency', 'PUT', emergencyBody(e));
  return readEmergency(r.emergency);
}

/** Enlace de invitado. `token` y `url` solo llegan al crearlo; la lista nunca los trae. */
export type GuestLink = { id: string; createdAt: string; expiresAt: string; by: string; hours?: number; token?: string; path?: string; url?: string };

export async function fetchGuestLinks(cfg: Config): Promise<{ enabled: boolean; links: GuestLink[] }> {
  const r = await call<{ enabled?: unknown; links?: GuestLink[] }>(cfg, '/emergency/share', 'GET');
  return { enabled: r.enabled === true, links: r.links ?? [] };
}

export async function createGuestLink(cfg: Config, hours: number): Promise<GuestLink> {
  return (await call<{ link: GuestLink }>(cfg, '/emergency/share', 'POST', { hours })).link;
}

export async function revokeGuestLink(cfg: Config, id: string): Promise<void> {
  await call(cfg, `/emergency/share/${encodeURIComponent(id)}`, 'DELETE');
}

// ---- Bloqueo de claves, exportación y copias ----

export type Blocked = { user: string; by: string | null; at: string | null };

export async function fetchBlocked(cfg: Config): Promise<Blocked[]> {
  return (await call<{ blocked?: Blocked[] }>(cfg, '/me/blocked', 'GET')).blocked ?? [];
}

export async function blockUser(cfg: Config, user: string): Promise<void> {
  await call(cfg, '/me/block', 'POST', { user });
}

export async function unblockUser(cfg: Config, user: string): Promise<void> {
  await call(cfg, `/me/block/${encodeURIComponent(user)}`, 'DELETE');
}

/** Copia completa de los datos (contiene datos de menores y la ficha de emergencia). */
export async function fetchExport(cfg: Config): Promise<unknown> {
  return call<unknown>(cfg, '/export', 'GET');
}

export type Backup = { date: string; bytes: number };

export async function fetchBackups(cfg: Config): Promise<Backup[]> {
  return (await call<{ backups?: Backup[] }>(cfg, '/backups', 'GET')).backups ?? [];
}

export type RestoreResult = { ok: boolean; date: string; done: boolean; applied: number; pending: number };

/** La palabra que exige el servidor para restaurar. */
export const RESTORE_WORD = 'RESTAURAR';

export async function restoreBackup(cfg: Config, date: string): Promise<RestoreResult> {
  return call<RestoreResult>(cfg, '/restore', 'POST', { date, confirm: RESTORE_WORD });
}

// ---- Cole: horario, rutinas, vacaciones ----

/** Días lectivos con el nombre que usa el servidor (sin tilde). Índice = lunes 0. */
export const SCHOOL_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'] as const;
export type SchoolDayKey = (typeof SCHOOL_DAYS)[number];
export type SchoolDay = { subjects: string[]; gear: string[] };
export type SchoolKid = { who: string; days: Partial<Record<SchoolDayKey, SchoolDay>> };
export type SchoolTomorrow = { date: string; weekday?: string; schoolDay: boolean; vacation: boolean; kids: { who: string; subjects: string[]; gear: string[] }[] };

export const SCHOOL_LIMITS = { subjects: 10, subject: 30, gear: 10, gearItem: 40, kids: 8, steps: 12, step: 40, who: 30 } as const;

export async function fetchSchool(cfg: Config): Promise<SchoolKid[]> {
  return (await call<{ kids?: SchoolKid[] }>(cfg, '/school', 'GET')).kids ?? [];
}

export async function saveSchool(cfg: Config, who: string, days: Partial<Record<SchoolDayKey, SchoolDay>>): Promise<SchoolKid> {
  return (await call<{ kid: SchoolKid }>(cfg, `/school/${encodeURIComponent(who)}`, 'PUT', { days })).kid;
}

export async function deleteSchool(cfg: Config, who: string): Promise<void> {
  await call(cfg, `/school/${encodeURIComponent(who)}`, 'DELETE');
}

export async function fetchSchoolTomorrow(cfg: Config): Promise<SchoolTomorrow> {
  const r = await call<Partial<SchoolTomorrow>>(cfg, '/school/tomorrow', 'GET');
  return { date: r.date ?? '', weekday: r.weekday, schoolDay: r.schoolDay === true, vacation: r.vacation === true, kids: r.kids ?? [] };
}

export type RoutineStep = { id: string; text: string };
export type RoutineKid = { who: string; morning: RoutineStep[]; evening: RoutineStep[]; leaveAt: string | null };
export type RoutineInput = { morning: string[]; evening: string[]; leaveAt: string | null };
export type RoutineStepToday = RoutineStep & { done: boolean };
export type RoutineKidToday = { who: string; leaveAt: string | null; morning: RoutineStepToday[]; evening: RoutineStepToday[] };
export type RoutinesToday = { date: string; kids: RoutineKidToday[] };

export async function fetchRoutines(cfg: Config): Promise<RoutineKid[]> {
  return (await call<{ kids?: RoutineKid[] }>(cfg, '/routines', 'GET')).kids ?? [];
}

export async function saveRoutine(cfg: Config, who: string, input: RoutineInput): Promise<RoutineKid> {
  return (await call<{ kid: RoutineKid }>(cfg, `/routines/${encodeURIComponent(who)}`, 'PUT', input)).kid;
}

export async function deleteRoutine(cfg: Config, who: string): Promise<void> {
  await call(cfg, `/routines/${encodeURIComponent(who)}`, 'DELETE');
}

export async function checkRoutine(cfg: Config, who: string, id: string, done: boolean): Promise<void> {
  await call(cfg, `/routines/${encodeURIComponent(who)}/check`, 'POST', { id, done });
}

export async function fetchRoutinesToday(cfg: Config): Promise<RoutinesToday> {
  const r = await call<Partial<RoutinesToday>>(cfg, '/routines/today', 'GET');
  return { date: r.date ?? '', kids: r.kids ?? [] };
}

export type Vacation = { from: string; to: string };
export type ModeData = { vacation: Vacation | null };

export async function fetchMode(cfg: Config): Promise<ModeData> {
  const r = await call<{ vacation?: Vacation | null }>(cfg, '/mode', 'GET');
  return { vacation: r.vacation ?? null };
}

export async function saveMode(cfg: Config, vacation: Vacation | null): Promise<ModeData> {
  const r = await call<{ vacation?: Vacation | null }>(cfg, '/mode', 'PUT', { vacation });
  return { vacation: r.vacation ?? null };
}

// ---- Comidas ----

/** Días con el nombre que usa el servidor (sin tilde). Índice = lunes 0. */
export const MEAL_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'] as const;
export type MealDayKey = (typeof MEAL_DAYS)[number];
export type MealDay = { comida: string; cena: string };
export type Meals = Record<MealDayKey, MealDay>;
export const MEAL_MAX = 60;

export const emptyMeals = (): Meals => ({
  lunes: { comida: '', cena: '' },
  martes: { comida: '', cena: '' },
  miercoles: { comida: '', cena: '' },
  jueves: { comida: '', cena: '' },
  viernes: { comida: '', cena: '' },
  sabado: { comida: '', cena: '' },
  domingo: { comida: '', cena: '' },
});

function readMeals(raw: Partial<Meals> | undefined): Meals {
  const out = emptyMeals();
  for (const k of MEAL_DAYS) {
    const d = raw?.[k];
    if (d) out[k] = { comida: d.comida ?? '', cena: d.cena ?? '' };
  }
  return out;
}

export async function fetchMeals(cfg: Config): Promise<Meals> {
  return readMeals((await call<{ meals?: Partial<Meals> }>(cfg, '/meals', 'GET')).meals);
}

export async function saveMeals(cfg: Config, meals: Meals): Promise<Meals> {
  const body = emptyMeals();
  for (const k of MEAL_DAYS) body[k] = { comida: meals[k].comida.trim(), cena: meals[k].cena.trim() };
  return readMeals((await call<{ meals?: Partial<Meals> }>(cfg, '/meals', 'PUT', body)).meals);
}

export type ToShoppingResult = { added: string[]; marked: string[]; skipped: string[] };

export async function mealsToShopping(cfg: Config, items: string[]): Promise<ToShoppingResult> {
  const r = await call<Partial<ToShoppingResult>>(cfg, '/meals/to-shopping', 'POST', { items });
  return { added: r.added ?? [], marked: r.marked ?? [], skipped: r.skipped ?? [] };
}

// ---- Pegatinas con código opaco: la orden vive en el servidor y se puede revocar ----

export type StickerSummary = {
  code: string;
  name: string;
  kind: 'devices' | 'scene';
  action?: Action;
  /** Número de dispositivos (no se exponen sus ids). */
  devices?: number;
  by: string;
  at: string;
};

export type StickerInput =
  | { name: string; action: Action; deviceIds: string[] }
  | { name: string; scene: string };

export type StickerRun = { ok: number | boolean; failed?: { id: string; error: string }[] };

export async function createSticker(cfg: Config, input: StickerInput): Promise<StickerSummary> {
  return (await call<{ sticker: StickerSummary }>(cfg, '/stickers', 'POST', input)).sticker;
}

export async function fetchStickers(cfg: Config): Promise<StickerSummary[]> {
  return (await call<{ stickers: StickerSummary[] }>(cfg, '/stickers', 'GET')).stickers;
}

export async function revokeSticker(cfg: Config, code: string): Promise<void> {
  await call(cfg, `/stickers/${encodeURIComponent(code)}`, 'DELETE');
}

export async function runSticker(cfg: Config, code: string): Promise<StickerRun> {
  return call<StickerRun>(cfg, `/stickers/${encodeURIComponent(code)}/run`, 'POST');
}

/** Resultado de ejecutar una pegatina, para el aviso de la pantalla. */
export function describeSticker(r: StickerRun): Status {
  const failed = r.failed ?? [];
  if (failed.length === 0) return { kind: 'ok', text: tr('common.done') };
  const ok = typeof r.ok === 'number' ? r.ok : 0;
  return { kind: 'error', text: tr('cmd.partial', { ok, total: ok + failed.length, error: failed[0].error }) };
}

export function describeResult(r: CommandResult, total: number): Status {
  if (r.failed.length === 0) {
    return { kind: 'ok', text: total === 1 ? tr('common.done') : tr('cmd.doneMany', { n: total }) };
  }
  return {
    kind: 'error',
    text: tr('cmd.partial', { ok: r.ok, total, error: r.failed[0].error }),
  };
}

// ---- Enlaces de las pegatinas ----
// Antiguos (solo lectura): lucesnfc://run/<escena>                      ejecuta una escena de SmartLife
// lucesnfc://cmd/tuya/<on|off|toggle>/<id,id>  enciende/apaga/alterna dispositivos
// El segmento «tuya» deja sitio para añadir otras plataformas sin invalidar pegatinas ya grabadas.

export type ParsedLink =
  | { type: 'sticker'; code: string }
  | { type: 'scene'; id: string }
  | { type: 'cmd'; action: Action; ids: string[] };

// Pegatinas opacas (las que graba Lar ahora): lar://s/<código de 24 caracteres>. También se lee lucesnfc://s/<código>.
// Los enlaces antiguos de arriba se siguen leyendo, pero ya no se graban.
export const STICKER_CODE_RE = /^[A-Za-z0-9_-]{24}$/;
const STICKER_LINK_RE = /^(?:lar|lucesnfc):\/\/s\/([A-Za-z0-9_-]{24})\/?$/;

export function stickerLink(code: string): string {
  return `lar://s/${code}`;
}

const SCENE_PREFIX = 'lucesnfc://run/';
const CMD_PREFIX = 'lucesnfc://cmd/tuya/';

export function sceneLink(sceneId: string): string {
  return `${SCENE_PREFIX}${encodeURIComponent(sceneId)}`;
}

export function commandLink(action: Action, ids: string[]): string {
  return `${CMD_PREFIX}${action}/${ids.join(',')}`;
}

export function parseLink(url: string): ParsedLink | null {
  const sticker = STICKER_LINK_RE.exec(url.trim());
  if (sticker) return { type: 'sticker', code: sticker[1] };
  if (url.startsWith(SCENE_PREFIX)) {
    const id = decodeURIComponent(url.slice(SCENE_PREFIX.length)).trim();
    return id ? { type: 'scene', id } : null;
  }
  if (url.startsWith(CMD_PREFIX)) {
    const [action, list = ''] = url.slice(CMD_PREFIX.length).split('/');
    if (action !== 'on' && action !== 'off' && action !== 'toggle') return null;
    const ids = list.split(',').filter(Boolean);
    return ids.length > 0 ? { type: 'cmd', action, ids } : null;
  }
  return null;
}

// Una pegatina NTAG213 (la más común) guarda 144 bytes; el registro NDEF añade ~5 de cabecera.
export const MAX_LINK_BYTES = 139;

export function linkBytes(url: string): number {
  return url.length + 5;
}

/** Código HTTP de un error del servidor, o null si no es de ese tipo. */
export function statusOf(e: unknown): number | null {
  const st = (e as { status?: unknown } | null)?.status;
  return typeof st === 'number' ? st : null;
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : tr('common.somethingFailed');
}
