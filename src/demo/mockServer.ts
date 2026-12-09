// Servidor SIMULADO en memoria para la versión de prueba (build con EXPO_PUBLIC_DEMO=1).
// No hace ninguna petición de red ni toca el almacenamiento del navegador: todo vive en variables de este módulo y se pierde al recargar.
// Imita los endpoints del Worker v2.5 (API-v2.4.md y API-v2.5-money.md) con sus formas y sus códigos de error (400, 401, 403, 404, 405, 409...).
//
// REGLAS DE ESTE FICHERO (para poder probarlo con Node sin compilar: `node scripts/test-demo.mjs`):
//  - Es autocontenido: solo `import type` (se borra al compilar). Sin enums, sin namespaces y sin propiedades en parámetros de constructor.
//  - Datos ficticios y neutros: nombres de pila, Madrid, sin direcciones, teléfonos, correos, colegios ni claves reales.
//  - Las fechas son relativas a «hoy» (hora del navegador) para que la demo siempre parezca actual.
import type {
  Blocked,
  CalEvent,
  Control,
  Emergency,
  EField,
  Meals,
  Prize,
  RoutineKid,
  SchoolKid,
  ShopItem,
  StarMove,
  StickerSummary,
  Task,
  Vacation,
  Weather,
} from '../api';
import type { Category, Entry, Goal, Kind, Pending, Recurring, Repeat, Summary } from '../money/api';

/** Marca para comprobar (scripts/check-demo-free.mjs) que el simulador NO está en el build normal y SÍ en el de prueba. */
export const DEMO_MARKER = '__LAR_DEMO_MOCK_SERVER__';
export const DEMO_PIN = '1234';
/** Huella con sal (PBKDF2-HMAC-SHA256, 60000 iteraciones) del PIN de la demo. Es pública a propósito: el PIN se muestra en pantalla. */
export const DEMO_PIN_RECORD = { v: 1 as const, it: 60000, salt: '1a2b3c4d5e6f708192a3b4c5d6e7f801', hash: 'be2b2dd0bec4fe68fa123fc02e48ef444273b7f81af8ce3822dcc83f91ebcc4b' };
export const DEMO_USER = 'papá';
/** Usuarios que pueden usar Economía (equivale a MONEY_USERS del Worker). */
const MONEY_USERS = ['papá', 'mamá'];

export type DemoResponse = {
  status: number;
  body: unknown;
  /** Cuerpo en texto (solo el CSV de Economía). */
  text?: string;
  retryAfter?: string;
};

type Body = Record<string, unknown>;
class DemoHttpError extends Error {
  status: number;
  retryAfter?: string;
  constructor(status: number, message: string, retryAfter?: string) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
function fail(status: number, message: string, retryAfter?: string): never {
  throw new DemoHttpError(status, message, retryAfter);
}
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

// ---------------------------------------------------------------------------------------------------------------------
// Fechas (hora local del navegador; el Worker usa la de Madrid)
// ---------------------------------------------------------------------------------------------------------------------

let clock: () => Date = () => new Date();
const pad = (n: number): string => String(n).padStart(2, '0');
const isoOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
};
const today = (): string => isoOf(clock());
const addDays = (s: string, n: number): string => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
const daysIn = (y: number, m1: number): number => new Date(y, m1, 0).getDate();
const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monIdx = (s: string): number => (parseISO(s).getDay() + 6) % 7;
const monthOf = (s: string): string => s.slice(0, 7);
/** Mismo día y mes en otro año (29-feb cae el 28 en años no bisiestos). */
function inYear(s: string, y: number): string {
  const [, m, d] = s.split('-').map(Number);
  const day = m === 2 && d === 29 && !isLeap(y) ? 28 : d;
  return `${y}-${pad(m)}-${pad(day)}`;
}
/** Suma meses a un AAAA-MM. */
function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
const isoReal = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseISO(s);
  return isoOf(d) === s;
};
const hoursAgo = (h: number): string => new Date(clock().getTime() - h * 3600 * 1000).toISOString();
const nowISO = (): string => clock().toISOString();

let idCounter = 0;
function uid(prefix: string): string {
  idCounter += 1;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Validadores (mensajes genéricos en español; nunca repiten lo recibido)
// ---------------------------------------------------------------------------------------------------------------------

const MSG_BODY = 'El cuerpo debe ser un objeto con datos';
const MSG_FIELDS = 'Hay campos que no se admiten';

function obj(body: unknown): Body {
  if (body === null || typeof body !== 'object' || Array.isArray(body) || Object.keys(body as Body).length === 0) fail(400, MSG_BODY);
  return body as Body;
}
/** Cuerpo opcional: vacío o ausente vale. */
function objOpt(body: unknown): Body {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) fail(400, MSG_BODY);
  return body as Body;
}
function only(o: Body, allowed: string[]): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(400, MSG_FIELDS);
}
const hasLink = (s: string): boolean => /(https?:\/\/|www\.|@|\bhxxp|\[\.\]|\(arroba\)|bit\.ly)/i.test(s);
function plainText(v: unknown, min: number, max: number, what: string): string {
  if (typeof v !== 'string') fail(400, `${what} no es válido`);
  const s = v.trim();
  if (s.length < min || s.length > max || /[\r\n\t]/.test(s)) fail(400, `${what} no es válido`);
  if (hasLink(s)) fail(400, 'No se admiten enlaces ni correos');
  return s;
}
/** Texto de Economía: sin aspecto de IBAN ni de tarjeta. */
function moneyText(v: unknown, min: number, max: number, what: string): string {
  const s = plainText(v, min, max, what);
  const compact = s.normalize('NFKC').replace(/[\s-]/g, '');
  if (/\d{13,}/.test(compact) || /^[A-Za-z]{2}\d{2}\d{8,}/.test(compact)) fail(400, 'No escribas números de cuenta ni de tarjeta');
  return s;
}
function intIn(v: unknown, min: number, max: number, msg: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) fail(400, msg);
  return v;
}
function person(v: unknown): string {
  if (typeof v !== 'string') fail(400, 'El nombre no es válido');
  const s = v.trim();
  if (!/^[\p{L}][\p{L} '’-]{0,29}$/u.test(s)) fail(400, 'El nombre no es válido');
  return s;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], msg: string): T {
  if (typeof v !== 'string' || !(list as readonly string[]).includes(v)) fail(400, msg);
  return v as T;
}
const timeOk = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// ---------------------------------------------------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------------------------------------------------

type DemoDevice = { id: string; name: string; online: boolean; status: Record<string, unknown>; controls: Control[] };
type DemoSticker = StickerSummary & { deviceIds: string[]; scene?: string };
type RecurringBase = Omit<Recurring, 'nextDueDate' | 'monthlyEquivalentCents'> & { by: string; at: string };
type GoalBase = Omit<Goal, 'pct' | 'reached' | 'monthsLeft' | 'monthlyNeededCents' | 'overdue'> & { by: string; at: string };

type State = {
  user: string;
  users: string[];
  devices: DemoDevice[];
  tasks: Task[];
  shop: ShopItem[];
  events: CalEvent[];
  moves: StarMove[];
  prizes: Prize[];
  emergency: Emergency;
  blocked: Blocked[];
  school: SchoolKid[];
  routines: RoutineKid[];
  checks: string[];
  vacation: Vacation | null;
  meals: Meals;
  stickers: DemoSticker[];
  entries: Entry[];
  categories: Category[];
  recurring: RecurringBase[];
  goals: GoalBase[];
  idem: Record<string, { hash: string; id: string }>;
};

const SCENES = [
  { id: 'demo-escena-buenos-dias', name: 'Buenos días' },
  { id: 'demo-escena-cena', name: 'Cena' },
  { id: 'demo-escena-cine', name: 'Cine en casa' },
  { id: 'demo-escena-buenas-noches', name: 'Buenas noches' },
];

const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const SCHOOL_DAY_KEYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
const MEAL_DAY_KEYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const WEEKDAY_ES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

const field = (value: string, share = false): EField => ({ value, share });

function seedDevices(): DemoDevice[] {
  const light = (id: string, name: string, on: boolean, online = true): DemoDevice => ({
    id,
    name,
    online,
    status: { switch_led: on },
    controls: [{ code: 'switch_led', type: 'Boolean' }],
  });
  return [
    light('demo-luz-salon', 'Luz del salón', true),
    light('demo-luz-cocina', 'Luz de la cocina', false),
    light('demo-luz-pasillo', 'Luz del pasillo', false),
    light('demo-luz-lucas', 'Cuarto de Lucas', true),
    light('demo-luz-mauro', 'Cuarto de Mauro', false),
    light('demo-luz-terraza', 'Terraza', false, false),
    {
      id: 'demo-termostato',
      name: 'Termostato del salón',
      online: true,
      status: { switch: true, temp_set: 215, temp_current: 208, mode: 'auto' },
      controls: [
        { code: 'switch', type: 'Boolean' },
        { code: 'temp_set', type: 'Integer', min: 50, max: 300, step: 5, scale: 1, unit: '℃' },
        { code: 'mode', type: 'Enum', range: ['auto', 'manual', 'holiday'] },
      ],
    },
  ];
}

/** Generador pseudoaleatorio con semilla (los mismos meses dan siempre los mismos importes). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedCategories(): Category[] {
  const c = (name: string, budgetCents: number | null, icon: string | null, color: string | null): Category => ({ name, budgetCents, icon, color });
  return [
    c('Alimentación', 60000, 'cart', '#2e7d32'),
    c('Hogar y suministros', null, 'home', null),
    c('Vivienda', null, 'home', null),
    c('Ropa', 8000, null, null),
    c('Colegio', null, 'school', null),
    c('Comedor', null, null, null),
    c('Salud', null, null, null),
    c('Transporte', 12000, null, null),
    c('Ocio', 15000, null, null),
    c('Suscripciones', null, null, null),
    c('Seguros', null, null, null),
    c('Regalos', null, null, null),
    c('Nómina', null, null, null),
    c('Otros', null, null, null),
  ];
}

function seedMoney(s: State): void {
  const t = today();
  const [ty] = t.split('-').map(Number);
  const startOf = (day: number): string => `${ty - 1}-01-${pad(day)}`;
  const at = nowISO();
  const rec = (id: string, name: string, amountCents: number, kind: Kind, category: string, repeat: Repeat, startDate: string): RecurringBase => ({
    id,
    name,
    amountCents,
    kind,
    category,
    repeat,
    startDate,
    active: true,
    by: 'papá',
    at,
  });
  s.recurring = [
    rec('rec-nomina-papa', 'Nómina de Papá', 215000, 'income', 'Nómina', 'monthly', startOf(1)),
    rec('rec-nomina-mama', 'Nómina de Mamá', 148000, 'income', 'Nómina', 'monthly', startOf(3)),
    rec('rec-alquiler', 'Alquiler', 82000, 'expense', 'Vivienda', 'monthly', startOf(2)),
    rec('rec-internet', 'Internet y móviles', 6490, 'expense', 'Hogar y suministros', 'monthly', startOf(8)),
    rec('rec-streaming', 'Plataforma de series', 1399, 'expense', 'Suscripciones', 'monthly', startOf(12)),
    rec('rec-gimnasio', 'Gimnasio', 3500, 'expense', 'Ocio', 'monthly', startOf(15)),
    rec('rec-seguro-coche', 'Seguro del coche', 42000, 'expense', 'Seguros', 'yearly', inYear(addDays(t, 45), ty - 1)),
  ];

  // Movimientos de los últimos 4 meses (el actual solo hasta hoy)
  const entries: Entry[] = [];
  const cur = monthOf(t);
  for (let back = 3; back >= 0; back--) {
    const ym = addMonths(cur, -back);
    const [y, m] = ym.split('-').map(Number);
    const rand = rng(y * 100 + m);
    const dim = daysIn(y, m);
    const add = (day: number, amountCents: number, kind: Kind, category: string, note: string, recurringId: string | null, by = 'papá'): void => {
      const d = Math.min(day, dim);
      const date = `${ym}-${pad(d)}`;
      if (date > t) return;
      entries.push({
        id: `${y}${pad(m)}-${uid('e')}`,
        date,
        amountCents,
        kind,
        category,
        note,
        recurringId,
        by,
        at: new Date(parseISO(date).getTime() + (8 + Math.floor(rand() * 10)) * 3600 * 1000).toISOString(),
      });
    };
    const between = (lo: number, hi: number): number => Math.round((lo + rand() * (hi - lo)) / 5) * 5;
    for (const r of s.recurring) {
      const day = Number(r.startDate.slice(8, 10));
      if (r.repeat === 'monthly') add(day, r.amountCents, r.kind, r.category, r.name, r.id, r.by);
    }
    add(5, 6500, 'expense', 'Comedor', 'Comedor del cole', null, 'mamá');
    add(10, between(6000, 9500), 'expense', 'Hogar y suministros', 'Luz', null);
    add(18, between(2200, 4200), 'expense', 'Hogar y suministros', 'Agua y gas', null);
    for (const day of [3, 8, 13, 19, 24, 28]) add(day, between(2500, 9500), 'expense', 'Alimentación', ['Supermercado', 'Verdura y fruta', 'Compra semanal'][Math.floor(rand() * 3)], null, rand() < 0.5 ? 'mamá' : 'papá');
    add(7, between(4000, 5500), 'expense', 'Transporte', 'Gasolina', null);
    add(21, between(3500, 5500), 'expense', 'Transporte', 'Gasolina', null);
    add(9, between(1500, 4000), 'expense', 'Ocio', 'Cine y palomitas', null, 'mamá');
    add(22, between(2500, 6000), 'expense', 'Ocio', 'Cena fuera', null);
    add(14, between(1500, 3500), 'expense', 'Colegio', 'Material escolar', null, 'mamá');
    if (rand() < 0.6) add(16, between(1500, 6500), 'expense', 'Salud', 'Farmacia', null, 'mamá');
    if (rand() < 0.5) add(25, between(2500, 7000), 'expense', 'Ropa', 'Ropa de los niños', null, 'mamá');
    if (rand() < 0.35) add(26, between(1500, 4000), 'expense', 'Regalos', 'Regalo de cumpleaños', null);
  }
  s.entries = entries;

  const monthLast = (ym: string): string => `${ym}-${pad(daysIn(Number(ym.slice(0, 4)), Number(ym.slice(5, 7))))}`;
  const hist = (daysBack: number, deltaCents: number, by: string) => ({ at: hoursAgo(daysBack * 24), deltaCents, by });
  s.goals = [
    {
      id: 'goal-vacaciones',
      name: 'Vacaciones de verano',
      targetCents: 300000,
      deadline: monthLast(addMonths(cur, 8)),
      savedCents: 120000,
      history: [hist(80, 50000, 'papá'), hist(45, 40000, 'mamá'), hist(12, 30000, 'papá')],
      by: 'papá',
      at,
    },
    {
      id: 'goal-bici',
      name: 'Bicicleta nueva para Lucas',
      targetCents: 25000,
      deadline: null,
      savedCents: 25000,
      history: [hist(60, 15000, 'mamá'), hist(20, 10000, 'papá')],
      by: 'mamá',
      at,
    },
    {
      id: 'goal-emergencia',
      name: 'Fondo de emergencia',
      targetCents: 500000,
      deadline: null,
      savedCents: 180000,
      history: [hist(90, 100000, 'papá'), hist(30, 80000, 'papá')],
      by: 'papá',
      at,
    },
  ];
  s.categories = seedCategories();
}

function build(user: string): State {
  const t = today();
  const idx = monIdx(t);
  const at = (h: number): string => hoursAgo(h);
  const s: State = {
    user,
    users: ['papá', 'mamá', 'lucas', 'mauro'],
    devices: seedDevices(),
    tasks: [],
    shop: [],
    events: [],
    moves: [],
    prizes: [],
    emergency: {
      people: [
        { name: field('Lucas', true), allergies: field('Ninguna conocida (ejemplo)', true), medication: field('', true), blood: field('A+', true) },
        { name: field('Mauro', true), allergies: field('Polen (ejemplo)', true), medication: field('Antihistamínico en primavera (ejemplo)', false), blood: field('O+', true) },
      ],
      contacts: [
        { name: field('Abuela Carmen (ejemplo)', true), phone: field('600 000 001', true) },
        { name: field('Tío Pablo (ejemplo)', true), phone: field('600 000 002', true) },
      ],
      doctors: [{ name: field('Pediatra de ejemplo', true), phone: field('600 000 003', true) }],
      insurance: { company: field('Seguros de ejemplo', false), paperLocation: field('Carpeta azul del cajón del salón (ejemplo)', false) },
      notes: field('Ficha de ejemplo: todos los datos son inventados.', true),
      updatedAt: at(72),
      updatedBy: 'mamá',
    },
    blocked: [],
    school: [],
    routines: [],
    checks: [],
    vacation: null,
    meals: {
      lunes: { comida: 'Lentejas', cena: 'Tortilla de patatas' },
      martes: { comida: 'Pasta con tomate', cena: 'Pescado al horno' },
      miercoles: { comida: 'Arroz con pollo', cena: 'Crema de calabacín' },
      jueves: { comida: 'Garbanzos', cena: 'Huevos revueltos' },
      viernes: { comida: 'Pizza casera', cena: 'Ensalada y embutidos' },
      sabado: { comida: 'Paella', cena: 'Sándwiches' },
      domingo: { comida: 'Cocido', cena: 'Sopa y fruta' },
    },
    stickers: [
      {
        code: 'DEMOluzentrada0000000001',
        name: 'Luces del salón',
        kind: 'devices',
        action: 'toggle',
        devices: 2,
        by: 'papá',
        at: at(500),
        deviceIds: ['demo-luz-salon', 'demo-luz-pasillo'],
      },
      { code: 'DEMOescenacine0000000002', name: 'Cine en casa', kind: 'scene', by: 'mamá', at: at(300), deviceIds: [], scene: 'demo-escena-cine' },
    ],
    entries: [],
    categories: [],
    recurring: [],
    goals: [],
    idem: {},
  };

  const task = (who: string, text: string, day: number | null, done: boolean, stars: number, by: string, extra: Partial<Task> = {}): Task => ({
    id: uid('t'),
    who,
    text,
    day,
    done,
    by,
    at: at(24),
    stars,
    ...extra,
  });
  s.tasks = [
    task('Lucas', 'Recoger la mesa', idx, true, 2, 'mamá'),
    task('Mauro', 'Hacer la cama', idx, false, 1, 'mamá'),
    task('Lucas', 'Sacar la basura', (idx + 1) % 7, false, 2, 'papá'),
    task('Mamá', 'Llamar al fontanero', idx, false, 0, 'papá'),
    task('Papá', 'Revisar los neumáticos', null, false, 0, 'mamá', { date: addDays(t, 4) }),
    task('Mauro', 'Ordenar los juguetes', (idx + 6) % 7, true, 3, 'mamá', { approvedBy: 'papá', approvedAt: at(20) }),
    task('Papá', 'Comprar el regalo de cumpleaños', null, false, 0, 'mamá', { date: addDays(t, 9) }),
    task('Lucas', 'Practicar con la guitarra', idx, false, 1, 'papá'),
  ];

  const item = (name: string, low: boolean, once: boolean, by: string): ShopItem => ({ id: uid('s'), name, low, once, at: at(30), by });
  s.shop = [
    item('Leche', true, false, 'mamá'),
    item('Huevos', true, false, 'papá'),
    item('Pan', false, false, 'mamá'),
    item('Manzanas', true, false, 'mamá'),
    item('Detergente', false, false, 'papá'),
    item('Papel de cocina', false, false, 'mamá'),
    item('Tarta para el cumpleaños', true, true, 'papá'),
  ];

  const ev = (title: string, date: string, time: string | null, by: string, repeat?: CalEvent['repeat'], kind?: CalEvent['kind']): CalEvent => ({
    id: uid('c'),
    title,
    date,
    time,
    ...(repeat ? { repeat } : {}),
    ...(kind ? { kind } : {}),
    by,
    at: at(100),
  });
  s.events = [
    ev('Cena con los abuelos', addDays(t, 1), '21:00', 'mamá'),
    ev('Reunión de padres', addDays(t, 3), '17:30', 'mamá'),
    ev('Dentista de Mauro', addDays(t, 6), '16:00', 'papá'),
    ev('Cumpleaños de Lucas', inYear(addDays(t, 12), parseISO(t).getFullYear() - 3), null, 'mamá', 'yearly', 'birthday'),
    ev('Revisión de la caldera', inYear(addDays(t, 20), parseISO(t).getFullYear() - 1), null, 'papá', 'yearly', 'maintenance'),
    ev('Entrenamiento de fútbol', addDays(t, (3 - idx + 7) % 7), '18:00', 'papá', 'weekly'),
  ];

  const move = (h: number, who: string, n: number, label: string): StarMove => ({ at: at(h), who, n, label });
  s.moves = [
    move(150, 'Lucas', 5, 'Hacer los deberes'),
    move(100, 'Mauro', 2, 'Poner la mesa'),
    move(80, 'Lucas', 4, 'Cuidar de la mascota'),
    move(60, 'Mauro', 4, 'Ayudar con la compra'),
    move(40, 'Lucas', 3, 'Poner la lavadora'),
    move(30, 'Lucas', -5, 'Un helado'),
    move(20, 'Mauro', 3, 'Ordenar los juguetes'),
  ];
  const prize = (name: string, cost: number): Prize => ({ id: uid('p'), name, cost, by: 'mamá', at: at(400) });
  s.prizes = [prize('Un helado', 5), prize('Elegir la película del viernes', 8), prize('Una hora de tablet', 10), prize('Excursión al parque de atracciones', 40)];

  const kid = (who: string, days: SchoolKid['days']): SchoolKid => ({ who, days });
  s.school = [
    kid('Lucas', {
      lunes: { subjects: ['Matemáticas', 'Lengua', 'Inglés', 'Educación Física'], gear: ['Chándal', 'Botella de agua'] },
      martes: { subjects: ['Ciencias', 'Música', 'Plástica'], gear: ['Flauta'] },
      miercoles: { subjects: ['Matemáticas', 'Lengua', 'Inglés'], gear: [] },
      jueves: { subjects: ['Ciencias', 'Educación Física', 'Plástica'], gear: ['Chándal', 'Bata de plástica'] },
      viernes: { subjects: ['Lengua', 'Matemáticas', 'Música'], gear: ['Flauta'] },
    }),
    kid('Mauro', {
      lunes: { subjects: ['Lectura', 'Números', 'Psicomotricidad'], gear: ['Chándal'] },
      martes: { subjects: ['Letras', 'Música', 'Inglés'], gear: [] },
      miercoles: { subjects: ['Números', 'Plástica', 'Lectura'], gear: ['Bata de plástica'] },
      jueves: { subjects: ['Letras', 'Psicomotricidad', 'Inglés'], gear: ['Chándal'] },
      viernes: { subjects: ['Números', 'Cuentos', 'Música'], gear: ['Libro de la biblioteca'] },
    }),
  ];

  const steps = (prefix: string, texts: string[]) => texts.map((text, i) => ({ id: `${prefix}${i + 1}`, text }));
  s.routines = [
    {
      who: 'Lucas',
      morning: steps('m', ['Vestirse', 'Desayunar', 'Lavarse los dientes', 'Preparar la mochila']),
      evening: steps('e', ['Ducharse', 'Ponerse el pijama', 'Lavarse los dientes', 'Leer un rato']),
      leaveAt: '08:15',
    },
    {
      who: 'Mauro',
      morning: steps('m', ['Vestirse', 'Desayunar', 'Lavarse los dientes', 'Coger la mochila']),
      evening: steps('e', ['Bañarse', 'Ponerse el pijama', 'Cuento antes de dormir']),
      leaveAt: '08:15',
    },
  ];
  s.checks = [`${t}|Lucas|m1`, `${t}|Lucas|m2`, `${t}|Mauro|m1`];

  seedMoney(s);
  return s;
}

let S: State = build(DEMO_USER);

/** Vuelve al estado inicial. `user` y `today` (AAAA-MM-DD) son solo para pruebas. */
export function demoReset(opts: { user?: string; today?: string } = {}): void {
  if (opts.today) {
    const fixed = parseISO(opts.today);
    fixed.setHours(10, 0, 0, 0);
    clock = () => new Date(fixed.getTime());
  } else {
    clock = () => new Date();
  }
  S = build(opts.user ?? DEMO_USER);
}

// ---------------------------------------------------------------------------------------------------------------------
// Enrutado
// ---------------------------------------------------------------------------------------------------------------------

type Out = { status: number; body: unknown; text?: string };
const ok = (body: unknown, status = 200): Out => ({ status, body });
const notAllowed = (): never => fail(405, 'Método no permitido');

/**
 * Atiende una petición como lo haría el Worker. Síncrona, sin red ni almacenamiento. Nunca lanza: los errores salen como {status, body:{error}}.
 * `path` incluye la cadena de consulta (`/money/entries?month=2026-10`).
 */
export function demoRequest(method: string, path: string, body?: unknown): DemoResponse {
  try {
    const [pathname, qs = ''] = path.split('?');
    const segs = pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
    const q = new URLSearchParams(qs);
    const data = body === undefined ? undefined : (JSON.parse(JSON.stringify(body)) as unknown);
    const out = route(method.toUpperCase(), segs, q, data);
    return { status: out.status, body: clone(out.body), ...(out.text !== undefined ? { text: out.text } : {}) };
  } catch (e) {
    if (e instanceof DemoHttpError) return { status: e.status, body: { error: e.message }, ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) };
    return { status: 500, body: { error: 'Error interno de la demo' } };
  }
}

function route(method: string, segs: string[], q: URLSearchParams, body: unknown): Out {
  const [a, b] = segs;
  switch (a) {
    case 'health':
      return ok({ ok: true, demo: true });
    case 'me':
      return meRoutes(method, segs, body);
    case 'weather':
      return method === 'GET' ? ok(weather()) : notAllowed();
    case 'scenes':
      return sceneRoutes(method, segs);
    case 'devices':
      return deviceRoutes(method, segs, body);
    case 'commands':
      return method === 'POST' ? commands(body) : notAllowed();
    case 'tasks':
      return taskRoutes(method, segs, body);
    case 'shopping':
      return shopRoutes(method, segs, body);
    case 'events':
      return eventRoutes(method, b, body);
    case 'stars':
      return method === 'GET' ? ok(starsView()) : notAllowed();
    case 'prizes':
      return prizeRoutes(method, segs, body);
    case 'emergency':
      return emergencyRoutes(method, segs, body);
    case 'export':
      return method === 'GET' ? ok(exportAll()) : notAllowed();
    case 'backups':
      return method === 'GET' ? ok(backupsView()) : notAllowed();
    case 'restore':
      return method === 'POST' && !b ? restore(body) : notAllowed();
    case 'school':
      return schoolRoutes(method, segs, body);
    case 'routines':
      return routineRoutes(method, segs, body);
    case 'mode':
      return modeRoutes(method, body);
    case 'meals':
      return mealRoutes(method, segs, body);
    case 'stickers':
      return stickerRoutes(method, segs, body);
    case 'money':
      return moneyRoutes(method, segs, q, body);
    default:
      return fail(404, 'No encontrado');
  }
}

// ---- Usuario y bloqueo ----

function meRoutes(method: string, segs: string[], body: unknown): Out {
  const [, b, c] = segs;
  if (!b) return method === 'GET' ? ok({ user: S.user }) : notAllowed();
  if (b === 'blocked') return method === 'GET' ? ok({ blocked: S.blocked }) : notAllowed();
  if (b === 'block') {
    if (method === 'POST' && !c) {
      const o = obj(body);
      only(o, ['user']);
      const user = person(o.user).toLowerCase();
      if (user === S.user) fail(400, 'No puedes bloquear tu propia clave');
      if (!S.users.includes(user)) fail(404, 'Esa persona no existe');
      if (!S.blocked.some((x) => x.user === user)) S.blocked.push({ user, by: S.user, at: nowISO() });
      return ok({ ok: true, user });
    }
    if (method === 'DELETE' && c) {
      const user = c.toLowerCase();
      if (user === S.user) fail(400, 'No puedes bloquear tu propia clave');
      if (!S.users.includes(user)) fail(404, 'Esa persona no existe');
      S.blocked = S.blocked.filter((x) => x.user !== user);
      return ok({ ok: true });
    }
    return notAllowed();
  }
  return fail(404, 'No encontrado');
}

// ---- Tiempo ----

function weather(): Weather {
  const now = clock();
  const t = today();
  const mo = now.getMonth();
  const maxBase = [10, 12, 16, 19, 23, 29, 33, 32, 27, 21, 14, 10][mo];
  const rise = ['08:20', '08:00', '07:20', '07:40', '07:00', '06:35', '06:50', '07:20', '07:50', '08:20', '07:55', '08:25'][mo];
  const set = ['18:15', '18:50', '19:25', '21:00', '21:30', '21:55', '21:45', '21:15', '20:30', '19:40', '18:10', '18:00'][mo];
  const codes = [1, 2, 3, 61, 0, 1, 2];
  const daily = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(t, i);
    const code = codes[(parseISO(date).getDate() + i) % codes.length];
    const max = maxBase + ((i * 3) % 5) - 2;
    return { date, min: max - 9, max, rain: code === 61 ? 70 : code === 3 ? 20 : 5, code, sunrise: rise, sunset: set };
  });
  const hm = now.getHours() * 60 + now.getMinutes();
  const mins = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return {
    place: 'Madrid',
    current: {
      temp: maxBase - 3,
      feels: maxBase - 4,
      humidity: 48,
      wind: 12,
      code: daily[0].code,
      isDay: hm >= mins(rise) && hm < mins(set),
    },
    daily,
    air: { aqi: 24, level: 'good', pm25: 8, pm10: 15, o3: 62, no2: 14 },
    sunrise: rise,
    sunset: set,
  };
}

// ---- Escenas, dispositivos y órdenes ----

function sceneRoutes(method: string, segs: string[]): Out {
  const [, id, act] = segs;
  if (!id) return method === 'GET' ? ok({ scenes: SCENES }) : notAllowed();
  if (act === 'run' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    if (!SCENES.some((x) => x.id === id)) fail(404, 'Escena no encontrada');
    applyScene(id);
    return ok({ ok: true });
  }
  return fail(404, 'No encontrado');
}

function lightsOf(): DemoDevice[] {
  return S.devices.filter((d) => typeof d.status.switch_led === 'boolean');
}
function setLights(on: (d: DemoDevice) => boolean): void {
  for (const d of lightsOf()) if (d.online) d.status.switch_led = on(d);
}
function applyScene(id: string): void {
  if (id === 'demo-escena-buenas-noches') setLights(() => false);
  else if (id === 'demo-escena-buenos-dias') setLights((d) => d.id !== 'demo-luz-lucas' && d.id !== 'demo-luz-mauro' ? true : d.id === 'demo-luz-lucas');
  else if (id === 'demo-escena-cena') setLights((d) => d.id === 'demo-luz-salon' || d.id === 'demo-luz-cocina');
  else if (id === 'demo-escena-cine') setLights((d) => d.id === 'demo-luz-pasillo');
}

function deviceRoutes(method: string, segs: string[], body: unknown): Out {
  const [, id, act] = segs;
  if (!id) return method === 'GET' ? ok({ devices: S.devices.map((d) => ({ id: d.id, name: d.name, online: d.online })) }) : notAllowed();
  const dev = S.devices.find((d) => d.id === id);
  if (act === 'state' && segs.length === 3) {
    if (method !== 'GET') return notAllowed();
    if (!dev) fail(404, 'Dispositivo no encontrado');
    return ok({ id: dev.id, status: dev.status, controls: dev.controls });
  }
  if (act === 'set' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    if (!dev) fail(404, 'Dispositivo no encontrado');
    const o = obj(body);
    only(o, ['code', 'value']);
    const code = oneOf(o.code, ['switch', 'temp_set', 'mode'] as const, 'Ajuste no permitido');
    const ctl = dev.controls.find((x) => x.code === code);
    if (!ctl) fail(400, 'Este dispositivo no admite ese ajuste');
    if (!dev.online) fail(503, 'El dispositivo está sin conexión', '5');
    if (code === 'switch') {
      if (typeof o.value !== 'boolean') fail(400, 'Valor no válido');
      dev.status.switch = o.value;
    } else if (code === 'temp_set') {
      const v = intIn(o.value, ctl.min ?? 0, ctl.max ?? 0, 'Valor fuera de rango');
      dev.status.temp_set = v;
    } else {
      if (typeof o.value !== 'string' || !(ctl.range ?? []).includes(o.value)) fail(400, 'Valor no válido');
      dev.status.mode = o.value;
    }
    return ok({ ok: true });
  }
  return fail(404, 'No encontrado');
}

type CommandOut = { ok: number; failed: { id: string; error: string }[] };
function runOn(action: 'on' | 'off' | 'toggle', ids: string[]): CommandOut {
  const out: CommandOut = { ok: 0, failed: [] };
  for (const id of ids) {
    const d = S.devices.find((x) => x.id === id);
    if (!d || typeof d.status.switch_led !== 'boolean') out.failed.push({ id, error: 'Dispositivo no permitido' });
    else if (!d.online) out.failed.push({ id, error: 'El dispositivo está sin conexión' });
    else {
      d.status.switch_led = action === 'toggle' ? !d.status.switch_led : action === 'on';
      out.ok += 1;
    }
  }
  return out;
}

function commands(body: unknown): Out {
  const o = obj(body);
  only(o, ['provider', 'action', 'deviceIds']);
  if (o.provider !== 'tuya') fail(400, 'Proveedor no válido');
  const action = oneOf(o.action, ['on', 'off', 'toggle'] as const, 'Acción no válida');
  if (!Array.isArray(o.deviceIds) || o.deviceIds.length < 1 || o.deviceIds.length > 20 || o.deviceIds.some((x) => typeof x !== 'string')) fail(400, 'Lista de dispositivos no válida');
  return ok(runOn(action, o.deviceIds as string[]));
}

// ---- Tareas y estrellas ----

function taskRoutes(method: string, segs: string[], body: unknown): Out {
  const [, id, act] = segs;
  if (!id) {
    if (method === 'GET') return ok({ tasks: S.tasks });
    if (method !== 'POST') return notAllowed();
    if (S.tasks.length >= 300) fail(400, 'Hay demasiadas tareas; borra alguna');
    const o = obj(body);
    only(o, ['who', 'text', 'day', 'date', 'stars']);
    const t: Task = {
      id: uid('t'),
      who: person(o.who),
      text: plainText(o.text, 1, 100, 'La tarea'),
      day: o.day === null || o.day === undefined ? null : intIn(o.day, 0, 6, 'El día no es válido'),
      done: false,
      by: S.user,
      at: nowISO(),
      stars: o.stars === undefined ? 0 : intIn(o.stars, 0, 5, 'Las estrellas no son válidas'),
    };
    if (o.date !== undefined && o.date !== null) {
      if (!isoReal(o.date)) fail(400, 'La fecha no es válida');
      t.date = o.date;
    }
    S.tasks.push(t);
    return ok({ task: t }, 201);
  }
  const t = S.tasks.find((x) => x.id === id);
  if (!act) {
    if (method === 'PATCH') {
      if (!t) fail(404, 'Tarea no encontrada');
      const o = obj(body);
      only(o, ['who', 'text', 'day', 'date', 'stars', 'done']);
      if (t.approvedAt && ('stars' in o || 'who' in o || 'done' in o)) {
        fail(409, 'La tarea ya está aprobada; no se pueden cambiar sus estrellas, la persona ni si está hecha');
      }
      if ('who' in o) t.who = person(o.who);
      if ('text' in o) t.text = plainText(o.text, 1, 100, 'La tarea');
      if ('day' in o) t.day = o.day === null ? null : intIn(o.day, 0, 6, 'El día no es válido');
      if ('date' in o) {
        if (o.date === null) delete t.date;
        else if (isoReal(o.date)) t.date = o.date;
        else fail(400, 'La fecha no es válida');
      }
      if ('stars' in o) t.stars = intIn(o.stars, 0, 5, 'Las estrellas no son válidas');
      if ('done' in o) {
        if (typeof o.done !== 'boolean') fail(400, 'El estado no es válido');
        t.done = o.done;
      }
      return ok({ task: t });
    }
    if (method === 'DELETE') {
      if (!t) fail(404, 'Tarea no encontrada');
      S.tasks = S.tasks.filter((x) => x.id !== id);
      return ok({ ok: true });
    }
    return notAllowed();
  }
  if (act === 'approve' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    if (!t) fail(404, 'Tarea no encontrada');
    objOpt(body);
    const stars = typeof t.stars === 'number' ? t.stars : 0;
    if (stars < 1) fail(400, 'Esta tarea no da estrellas');
    if (!t.done) fail(409, 'La tarea aún no está hecha');
    if (t.approvedAt) return ok({ task: t, awarded: false, who: t.who, stars, balance: balanceOf(t.who) });
    t.approvedBy = S.user;
    t.approvedAt = nowISO();
    S.moves.push({ at: nowISO(), who: t.who, n: stars, label: t.text });
    return ok({ task: t, awarded: true, who: t.who, stars, balance: balanceOf(t.who) });
  }
  return fail(404, 'No encontrado');
}

function balanceOf(who: string): number {
  return Math.max(0, S.moves.filter((m) => m.who === who).reduce((acc, m) => acc + m.n, 0));
}
function starsView(): { balances: Record<string, number>; prizes: Prize[]; recent: StarMove[] } {
  const balances: Record<string, number> = {};
  for (const m of S.moves) balances[m.who] = balanceOf(m.who);
  return { balances, prizes: S.prizes, recent: [...S.moves].reverse().slice(0, 20) };
}

function prizeRoutes(method: string, segs: string[], body: unknown): Out {
  const [, id, act] = segs;
  if (!id) {
    if (method === 'GET') return ok({ prizes: S.prizes });
    if (method !== 'POST') return notAllowed();
    const o = obj(body);
    only(o, ['name', 'cost', 'id']);
    const name = plainText(o.name, 1, 40, 'El premio');
    const cost = intIn(o.cost, 1, 200, 'El coste no es válido');
    if (typeof o.id === 'string') {
      const prev = S.prizes.find((p) => p.id === o.id);
      if (prev) return ok({ prize: prev });
      if (!/^[A-Za-z0-9_-]{4,40}$/.test(o.id)) fail(400, 'El identificador no es válido');
    }
    if (S.prizes.length >= 30) fail(400, 'Hay demasiados premios; borra alguno');
    const prize: Prize = { id: typeof o.id === 'string' ? o.id : uid('p'), name, cost, by: S.user, at: nowISO() };
    S.prizes.push(prize);
    return ok({ prize }, 201);
  }
  const prize = S.prizes.find((p) => p.id === id);
  if (!act) {
    if (method !== 'DELETE') return notAllowed();
    if (!prize) fail(404, 'Premio no encontrado');
    S.prizes = S.prizes.filter((p) => p.id !== id);
    return ok({ ok: true });
  }
  if (act === 'redeem' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    if (!prize) fail(404, 'Premio no encontrado');
    const o = obj(body);
    only(o, ['who']);
    const who = person(o.who);
    const have = balanceOf(who);
    if (have < prize.cost) fail(400, `No hay estrellas suficientes (tiene ${have}, cuesta ${prize.cost})`);
    S.moves.push({ at: nowISO(), who, n: -prize.cost, label: prize.name });
    return ok({ ok: true, who, prize: { id: prize.id, name: prize.name, cost: prize.cost }, balance: balanceOf(who) });
  }
  return fail(404, 'No encontrado');
}

// ---- Compra ----

function shopRoutes(method: string, segs: string[], body: unknown): Out {
  const [, b, id] = segs;
  if (!b) return method === 'GET' ? ok({ items: S.shop }) : notAllowed();
  if (b === 'bought' && segs.length === 2) {
    if (method !== 'POST') return notAllowed();
    S.shop = S.shop.filter((x) => !(x.low && x.once)).map((x) => (x.low ? { ...x, low: false } : x));
    return ok({ ok: true });
  }
  if (b === 'items') {
    if (!id) {
      if (method !== 'POST') return notAllowed();
      const o = obj(body);
      only(o, ['name', 'low', 'once']);
      const name = plainText(o.name, 1, 60, 'El producto');
      if (typeof o.low !== 'boolean' || typeof o.once !== 'boolean') fail(400, 'Datos no válidos');
      const prev = S.shop.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (prev) {
        if (o.low) prev.low = true;
        return ok({ item: prev });
      }
      if (S.shop.length >= 200) fail(400, 'La lista de la compra está llena');
      const item: ShopItem = { id: uid('s'), name, low: o.low, once: o.once, at: nowISO(), by: S.user };
      S.shop.push(item);
      return ok({ item }, 201);
    }
    const item = S.shop.find((x) => x.id === id);
    if (method === 'PATCH') {
      if (!item) fail(404, 'Producto no encontrado');
      const o = obj(body);
      only(o, ['low', 'name']);
      if ('low' in o) {
        if (typeof o.low !== 'boolean') fail(400, 'Datos no válidos');
        item.low = o.low;
      }
      if ('name' in o) item.name = plainText(o.name, 1, 60, 'El producto');
      return ok({ item });
    }
    if (method === 'DELETE') {
      if (!item) fail(404, 'Producto no encontrado');
      S.shop = S.shop.filter((x) => x.id !== id);
      return ok({ ok: true });
    }
    return notAllowed();
  }
  return fail(404, 'No encontrado');
}

// ---- Agenda ----

const REPEATS = ['none', 'weekly', 'monthly', 'yearly'] as const;
const EVENT_KINDS = ['event', 'birthday', 'maintenance'] as const;

function eventRoutes(method: string, id: string | undefined, body: unknown): Out {
  if (!id) {
    if (method === 'GET') return ok({ events: S.events });
    if (method !== 'POST') return notAllowed();
    if (S.events.length >= 300) fail(400, 'Hay demasiadas citas; borra alguna');
    const o = obj(body);
    only(o, ['title', 'date', 'time', 'repeat', 'kind']);
    if (!isoReal(o.date)) fail(400, 'La fecha no es válida');
    if (o.time !== null && o.time !== undefined && !timeOk(o.time)) fail(400, 'La hora no es válida');
    const e: CalEvent = {
      id: uid('c'),
      title: plainText(o.title, 1, 60, 'El título'),
      date: o.date,
      time: typeof o.time === 'string' ? o.time : null,
      by: S.user,
      at: nowISO(),
    };
    if (o.repeat !== undefined) e.repeat = oneOf(o.repeat, REPEATS, 'La repetición no es válida');
    if (o.kind !== undefined) e.kind = oneOf(o.kind, EVENT_KINDS, 'El tipo no es válido');
    S.events.push(e);
    return ok({ event: e }, 201);
  }
  if (method !== 'DELETE') return notAllowed();
  if (!S.events.some((x) => x.id === id)) fail(404, 'Cita no encontrada');
  S.events = S.events.filter((x) => x.id !== id);
  return ok({ ok: true });
}

// ---- Ficha de emergencia ----

function asEField(v: unknown, max: number, kind: 'text' | 'phone' | 'blood'): EField {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(400, 'Campo no válido');
  const o = v as Body;
  only(o, ['value', 'share']);
  const value = typeof o.value === 'string' ? o.value.trim() : '';
  if (o.value !== undefined && typeof o.value !== 'string') fail(400, 'Campo no válido');
  if (o.share !== undefined && typeof o.share !== 'boolean') fail(400, 'Campo no válido');
  if (value.length > max) fail(400, 'Texto demasiado largo');
  if (value) {
    if (kind === 'blood') {
      if (!BLOOD.includes(value)) fail(400, 'Grupo sanguíneo no válido');
    } else if (kind === 'phone') {
      const digits = value.replace(/\D/g, '');
      if (!/^[0-9+\s.\-()]+$/.test(value) || digits.length < 3 || digits.length > 15) fail(400, 'Teléfono no válido');
    } else {
      if (hasLink(value)) fail(400, 'No se admiten enlaces ni correos');
      if (/\d{6,}/.test(value.replace(/[\s.-]/g, ''))) fail(400, 'No escribas números de póliza, documentos ni teléfonos en este campo');
    }
  }
  return { value, share: o.share === true };
}
function list(v: unknown, max: number): Body[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) fail(400, 'Demasiados elementos');
  return v.map((x) => {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) fail(400, 'Elemento no válido');
    return x as Body;
  });
}
const empty = (): EField => ({ value: '', share: false });

function saveEmergency(body: unknown): Emergency {
  const o = obj(body);
  only(o, ['people', 'contacts', 'doctors', 'insurance', 'notes']);
  const ins = o.insurance === undefined ? {} : (o.insurance as Body);
  if (ins === null || typeof ins !== 'object' || Array.isArray(ins)) fail(400, 'Campo no válido');
  only(ins, ['company', 'paperLocation']);
  const e: Emergency = {
    people: list(o.people, 8).map((p) => {
      only(p, ['name', 'allergies', 'medication', 'blood']);
      return {
        name: asEField(p.name ?? empty(), 30, 'text'),
        allergies: asEField(p.allergies ?? empty(), 120, 'text'),
        medication: asEField(p.medication ?? empty(), 120, 'text'),
        blood: asEField(p.blood ?? empty(), 3, 'blood'),
      };
    }),
    contacts: list(o.contacts, 6).map((p) => {
      only(p, ['name', 'phone']);
      return { name: asEField(p.name ?? empty(), 40, 'text'), phone: asEField(p.phone ?? empty(), 30, 'phone') };
    }),
    doctors: list(o.doctors, 4).map((p) => {
      only(p, ['name', 'phone']);
      return { name: asEField(p.name ?? empty(), 40, 'text'), phone: asEField(p.phone ?? empty(), 30, 'phone') };
    }),
    insurance: { company: asEField(ins.company ?? empty(), 60, 'text'), paperLocation: asEField(ins.paperLocation ?? empty(), 80, 'text') },
    notes: asEField(o.notes ?? empty(), 300, 'text'),
    updatedAt: nowISO(),
    updatedBy: S.user,
  };
  S.emergency = e;
  return e;
}

function emergencyRoutes(method: string, segs: string[], body: unknown): Out {
  const [, b, id] = segs;
  if (!b) {
    if (method === 'GET') return ok({ emergency: S.emergency, guestEnabled: false });
    if (method === 'PUT') return ok({ emergency: saveEmergency(body) });
    return notAllowed();
  }
  if (b === 'share') {
    // El enlace de invitado está desactivado en la demo (no se generan enlaces ni hay página pública).
    if (!id) {
      if (method === 'GET') return ok({ enabled: false, links: [] });
      if (method === 'POST') {
        const o = obj(body);
        only(o, ['hours']);
        intIn(o.hours, 1, 48, 'Las horas no son válidas');
        return fail(403, 'El enlace de invitado de emergencia está desactivado');
      }
      return notAllowed();
    }
    if (method !== 'DELETE') return notAllowed();
    return fail(404, 'Enlace no encontrado');
  }
  return fail(404, 'No encontrado');
}

// ---- Copias ----

function lastSundays(): string[] {
  const t = today();
  const back = (parseISO(t).getDay() + 7) % 7; // domingo = 0
  const first = addDays(t, -back);
  return [0, 7, 14, 21].map((n) => addDays(first, -n));
}
function backupsView(): { backups: { date: string; bytes: number; valid: boolean; skipped: number }[]; notice: string; warnings: string[] } {
  return {
    backups: lastSundays().map((date, i) => ({ date, bytes: 21000 - i * 700, valid: true, skipped: 0 })),
    notice: 'Copias de ejemplo de la versión de prueba.',
    warnings: [],
  };
}
function restore(body: unknown): Out {
  const o = obj(body);
  only(o, ['date', 'confirm']);
  if (o.confirm !== 'RESTAURAR') fail(400, 'Para restaurar escribe RESTAURAR');
  if (!isoReal(o.date) || !lastSundays().includes(o.date)) fail(404, 'No existe esa copia');
  const applied = S.tasks.length + S.shop.length + S.events.length + S.prizes.length;
  const user = S.user;
  S = build(user);
  return ok({ ok: true, date: o.date, done: true, applied, pending: 0, skipped: 0, snapshot: 'demo' });
}
function exportAll(): unknown {
  const money = MONEY_USERS.includes(S.user)
    ? { money: { sensitive: true, categories: S.categories, entries: S.entries, recurring: S.recurring, goals: S.goals } }
    : {};
  return {
    app: 'lar',
    version: '2.5',
    exportedAt: nowISO(),
    demo: true,
    data: {
      tasks: S.tasks,
      shopping: S.shop,
      events: S.events,
      prizes: S.prizes,
      stars: { base: null, entries: S.moves },
      emergency: S.emergency,
      school: { kids: S.school },
      meals: S.meals,
      routines: { kids: S.routines },
      mode: { vacation: S.vacation },
      ...money,
    },
  };
}

// ---- Cole, rutinas, vacaciones y comidas ----

function kidRoutes<T extends { who: string }>(
  method: string,
  who: string | undefined,
  listOf: () => T[],
  put: (who: string) => T,
  del: (who: string) => void,
): Out {
  if (!who) return method === 'GET' ? ok({ kids: listOf() }) : notAllowed();
  if (method === 'PUT') return ok({ kid: put(person(who)) });
  if (method === 'DELETE') {
    if (!listOf().some((k) => k.who === who)) fail(404, 'No existe');
    del(who);
    return ok({ ok: true });
  }
  return notAllowed();
}

function strList(v: unknown, maxItems: number, maxLen: number, what: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > maxItems) fail(400, `${what} no es válido`);
  return v.map((x) => plainText(x, 1, maxLen, what));
}

function schoolRoutes(method: string, segs: string[], body: unknown): Out {
  const [, who] = segs;
  if (who === 'tomorrow' && segs.length === 2) {
    if (method !== 'GET') return notAllowed();
    const date = addDays(today(), 1);
    const idx = monIdx(date);
    const vac = S.vacation !== null && date >= S.vacation.from && date <= S.vacation.to;
    const schoolDay = idx < 5 && !vac;
    const dayKey = SCHOOL_DAY_KEYS[idx];
    const kids = schoolDay
      ? S.school.map((k) => ({ who: k.who, subjects: k.days[dayKey as 'lunes']?.subjects ?? [], gear: k.days[dayKey as 'lunes']?.gear ?? [] }))
      : [];
    return ok({ date, weekday: WEEKDAY_ES[idx], schoolDay, vacation: vac, kids });
  }
  return kidRoutes<SchoolKid>(
    method,
    who,
    () => S.school,
    (w) => {
      const o = obj(body);
      only(o, ['days']);
      if (o.days === null || typeof o.days !== 'object' || Array.isArray(o.days)) fail(400, 'Los días no son válidos');
      const days: SchoolKid['days'] = {};
      for (const [k, v] of Object.entries(o.days as Body)) {
        if (!SCHOOL_DAY_KEYS.includes(k)) fail(400, 'Los días no son válidos');
        if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(400, 'Los días no son válidos');
        const dv = v as Body;
        only(dv, ['subjects', 'gear']);
        days[k as 'lunes'] = { subjects: strList(dv.subjects, 10, 30, 'Las asignaturas'), gear: strList(dv.gear, 10, 40, 'El material') };
      }
      const prev = S.school.find((k) => k.who === w);
      if (!prev && S.school.length >= 8) fail(400, 'Has llegado al máximo de niños (8)');
      const kid: SchoolKid = { who: w, days };
      S.school = prev ? S.school.map((k) => (k.who === w ? kid : k)) : [...S.school, kid];
      return kid;
    },
    (w) => {
      S.school = S.school.filter((k) => k.who !== w);
    },
  );
}

function routineRoutes(method: string, segs: string[], body: unknown): Out {
  const [, who, act] = segs;
  const t = today();
  if (who === 'today' && segs.length === 2) {
    if (method !== 'GET') return notAllowed();
    const done = (kid: string, id: string): boolean => S.checks.includes(`${t}|${kid}|${id}`);
    return ok({
      date: t,
      kids: S.routines.map((k) => ({
        who: k.who,
        leaveAt: k.leaveAt,
        morning: k.morning.map((s) => ({ ...s, done: done(k.who, s.id) })),
        evening: k.evening.map((s) => ({ ...s, done: done(k.who, s.id) })),
      })),
    });
  }
  if (who && act === 'check' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    const kid = S.routines.find((k) => k.who === who);
    if (!kid) fail(404, 'No existe');
    const o = obj(body);
    only(o, ['id', 'done']);
    if (typeof o.id !== 'string' || typeof o.done !== 'boolean') fail(400, 'Datos no válidos');
    if (![...kid.morning, ...kid.evening].some((s) => s.id === o.id)) fail(404, 'Ese paso no existe');
    const key = `${t}|${who}|${o.id}`;
    S.checks = S.checks.filter((x) => x !== key);
    if (o.done) S.checks.push(key);
    return ok({ ok: true });
  }
  if (act) return fail(404, 'No encontrado');
  return kidRoutes<RoutineKid>(
    method,
    who,
    () => S.routines,
    (w) => {
      const o = obj(body);
      only(o, ['morning', 'evening', 'leaveAt']);
      if (o.leaveAt !== null && o.leaveAt !== undefined && !timeOk(o.leaveAt)) fail(400, 'La hora no es válida');
      const mk = (prefix: string, texts: string[]) => texts.map((text, i) => ({ id: `${prefix}${i + 1}`, text }));
      const prev = S.routines.find((k) => k.who === w);
      if (!prev && S.routines.length >= 8) fail(400, 'Has llegado al máximo de niños (8)');
      const kid: RoutineKid = {
        who: w,
        morning: mk('m', strList(o.morning, 12, 40, 'Los pasos')),
        evening: mk('e', strList(o.evening, 12, 40, 'Los pasos')),
        leaveAt: typeof o.leaveAt === 'string' ? o.leaveAt : null,
      };
      S.routines = prev ? S.routines.map((k) => (k.who === w ? kid : k)) : [...S.routines, kid];
      return kid;
    },
    (w) => {
      S.routines = S.routines.filter((k) => k.who !== w);
      S.checks = S.checks.filter((x) => x.split('|')[1] !== w);
    },
  );
}

function modeRoutes(method: string, body: unknown): Out {
  if (method === 'GET') return ok({ vacation: S.vacation });
  if (method !== 'PUT') return notAllowed();
  const o = obj(body);
  only(o, ['vacation']);
  const v = o.vacation;
  if (v === null) {
    S.vacation = null;
    return ok({ vacation: null });
  }
  if (typeof v !== 'object' || Array.isArray(v)) fail(400, 'Las vacaciones no son válidas');
  const vo = v as Body;
  only(vo, ['from', 'to']);
  if (!isoReal(vo.from) || !isoReal(vo.to) || vo.from > vo.to) fail(400, 'Las fechas de vacaciones no son válidas');
  if ((parseISO(vo.to).getTime() - parseISO(vo.from).getTime()) / 86400000 > 120) fail(400, 'El rango máximo de vacaciones es de 120 días');
  S.vacation = { from: vo.from, to: vo.to };
  return ok({ vacation: S.vacation });
}

function mealRoutes(method: string, segs: string[], body: unknown): Out {
  const [, b] = segs;
  if (!b) {
    if (method === 'GET') return ok({ meals: S.meals });
    if (method !== 'PUT') return notAllowed();
    const o = obj(body);
    const next = clone(S.meals);
    for (const k of MEAL_DAY_KEYS) next[k as 'lunes'] = { comida: '', cena: '' };
    for (const [k, v] of Object.entries(o)) {
      if (!MEAL_DAY_KEYS.includes(k) || v === null || typeof v !== 'object' || Array.isArray(v)) fail(400, MSG_FIELDS);
      const dv = v as Body;
      only(dv, ['comida', 'cena']);
      const txt = (x: unknown): string => (x === undefined || x === '' ? '' : plainText(x, 1, 60, 'La comida'));
      next[k as 'lunes'] = { comida: txt(dv.comida), cena: txt(dv.cena) };
    }
    S.meals = next;
    return ok({ meals: S.meals });
  }
  if (b === 'to-shopping' && segs.length === 2) {
    if (method !== 'POST') return notAllowed();
    const o = obj(body);
    only(o, ['items']);
    if (!Array.isArray(o.items) || o.items.length < 1 || o.items.length > 20) fail(400, 'La lista no es válida');
    const names = o.items.map((x) => plainText(x, 1, 60, 'El producto'));
    const out = { added: [] as string[], marked: [] as string[], skipped: [] as string[] };
    for (const name of names) {
      const prev = S.shop.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (prev) {
        if (prev.low) out.skipped.push(name);
        else {
          prev.low = true;
          out.marked.push(name);
        }
      } else {
        if (S.shop.length >= 200) fail(400, 'La lista de la compra está llena');
        S.shop.push({ id: uid('s'), name, low: true, once: true, at: nowISO(), by: S.user });
        out.added.push(name);
      }
    }
    return ok(out);
  }
  return fail(404, 'No encontrado');
}

// ---- Pegatinas ----

function stickerView(s: DemoSticker): StickerSummary {
  const v: StickerSummary = { code: s.code, name: s.name, kind: s.kind, by: s.by, at: s.at };
  if (s.kind === 'devices') {
    v.action = s.action;
    v.devices = s.deviceIds.length;
  }
  return v;
}
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

function stickerRoutes(method: string, segs: string[], body: unknown): Out {
  const [, code, act] = segs;
  if (!code) {
    if (method === 'GET') return ok({ stickers: S.stickers.map(stickerView) });
    if (method !== 'POST') return notAllowed();
    if (S.stickers.length >= 100) fail(400, 'Hay demasiadas pegatinas; revoca alguna');
    const o = obj(body);
    only(o, ['name', 'action', 'deviceIds', 'scene']);
    const name = plainText(o.name, 1, 40, 'El nombre');
    let c = '';
    for (let i = 0; i < 24; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    let s: DemoSticker;
    if (typeof o.scene === 'string') {
      if (!SCENES.some((x) => x.id === o.scene)) fail(404, 'Escena no encontrada');
      s = { code: c, name, kind: 'scene', by: S.user, at: nowISO(), deviceIds: [], scene: o.scene };
    } else {
      const action = oneOf(o.action, ['on', 'off', 'toggle'] as const, 'Acción no válida');
      if (!Array.isArray(o.deviceIds) || o.deviceIds.length < 1 || o.deviceIds.length > 20 || o.deviceIds.some((x) => typeof x !== 'string' || !S.devices.some((d) => d.id === x))) {
        fail(400, 'Lista de dispositivos no válida');
      }
      s = { code: c, name, kind: 'devices', action, devices: o.deviceIds.length, by: S.user, at: nowISO(), deviceIds: o.deviceIds as string[] };
    }
    S.stickers.push(s);
    return ok({ sticker: stickerView(s) }, 201);
  }
  const s = S.stickers.find((x) => x.code === code);
  if (!act) {
    if (method !== 'DELETE') return notAllowed();
    if (!s) fail(404, 'Pegatina no encontrada');
    S.stickers = S.stickers.filter((x) => x.code !== code);
    return ok({ ok: true });
  }
  if (act === 'run' && segs.length === 3) {
    if (method !== 'POST') return notAllowed();
    if (!s) fail(404, 'Pegatina no encontrada');
    if (s.kind === 'scene' && s.scene) {
      applyScene(s.scene);
      return ok({ ok: true });
    }
    return ok(runOn(s.action ?? 'toggle', s.deviceIds));
  }
  return fail(404, 'No encontrado');
}

// ---------------------------------------------------------------------------------------------------------------------
// Economía (/money/*): importes en céntimos
// ---------------------------------------------------------------------------------------------------------------------

const MAX_CENTS = 100000000;
const round1 = (v: number): number => Math.round(v * 10) / 10;

function monthParam(q: URLSearchParams): string {
  const m = q.get('month');
  if (m === null) return monthOf(today());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) fail(400, 'El mes no es válido');
  return m;
}
function moneyDate(v: unknown): string {
  if (!isoReal(v) || v < '2000-01-01' || v > addDays(today(), 366)) fail(400, 'La fecha no es válida');
  return v;
}
function reqId(o: Body): string | null {
  if (o.requestId === undefined) return null;
  if (typeof o.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(o.requestId)) fail(400, 'El requestId no es válido');
  return o.requestId;
}
/** Idempotencia por persona y ruta. Devuelve el id ya creado si es una repetición idéntica. */
function replay(route: string, requestId: string | null, o: Body, exists: (id: string) => boolean): string | null {
  if (requestId === null) return null;
  const key = `${S.user}|${route}|${requestId}`;
  const { requestId: _omit, ...rest } = o;
  void _omit;
  const hash = JSON.stringify(rest);
  const prev = S.idem[key];
  if (!prev) return null;
  if (prev.hash !== hash) fail(409, 'Ese requestId ya se usó con otros datos; usa uno nuevo');
  if (!exists(prev.id)) fail(409, 'El elemento de ese requestId ya no existe; usa un requestId nuevo');
  return prev.id;
}
function remember(route: string, requestId: string | null, o: Body, id: string): void {
  if (requestId === null) return;
  const { requestId: _omit, ...rest } = o;
  void _omit;
  S.idem[`${S.user}|${route}|${requestId}`] = { hash: JSON.stringify(rest), id };
}

function catName(name: unknown): string {
  const s = moneyText(name, 1, 30, 'La categoría');
  const found = S.categories.find((c) => c.name.toLowerCase() === s.toLowerCase());
  if (!found) fail(400, 'La categoría no existe');
  return found.name;
}

function moneyRoutes(method: string, segs: string[], q: URLSearchParams, body: unknown): Out {
  if (!MONEY_USERS.includes(S.user)) fail(403, 'No tienes acceso a esta función');
  const [, b, id, act] = segs;
  switch (b) {
    case 'entries':
      return entryRoutes(method, id, q, body);
    case 'categories':
      return categoryRoutes(method, body);
    case 'recurring':
      return recurringRoutes(method, id, body);
    case 'goals':
      return goalRoutes(method, id, act, body);
    case 'summary':
      return method === 'GET' ? ok(summary(monthParam(q))) : notAllowed();
    case 'export.csv':
      return method === 'GET' ? csv(q) : notAllowed();
    default:
      return fail(404, 'No encontrado');
  }
}

// -- Movimientos --

const byDateDesc = (x: Entry, y: Entry): number => (x.date === y.date ? (x.at < y.at ? 1 : x.at > y.at ? -1 : 0) : x.date < y.date ? 1 : -1);

function entryRoutes(method: string, id: string | undefined, q: URLSearchParams, body: unknown): Out {
  if (!id) {
    if (method === 'GET') {
      const month = monthParam(q);
      const entries = S.entries.filter((e) => monthOf(e.date) === month).sort(byDateDesc);
      return ok({ month, entries, count: entries.length });
    }
    if (method !== 'POST') return notAllowed();
    const o = obj(body);
    only(o, ['amountCents', 'kind', 'category', 'date', 'note', 'recurringId', 'id', 'requestId']);
    const requestId = reqId(o);
    const again = replay('entries', requestId, o, (x) => S.entries.some((e) => e.id === x));
    if (again) return ok({ entry: S.entries.find((e) => e.id === again) }, 200);
    const amountCents = intIn(o.amountCents, 1, MAX_CENTS, 'El importe no es válido');
    const kind = oneOf(o.kind, ['expense', 'income'] as const, 'El tipo no es válido');
    const category = catName(o.category);
    const date = o.date === undefined ? today() : moneyDate(o.date);
    const note = o.note === undefined || o.note === null || o.note === '' ? '' : moneyText(o.note, 1, 60, 'La nota');
    const recurringId = o.recurringId === undefined || o.recurringId === null ? null : plainText(o.recurringId, 1, 60, 'El fijo');
    let newId: string;
    if (o.id !== undefined) {
      if (typeof o.id !== 'string' || !/^\d{6}-[A-Za-z0-9_-]{4,30}$/.test(o.id) || o.id.slice(0, 6) !== date.slice(0, 4) + date.slice(5, 7)) fail(400, 'El identificador no es válido');
      const prev = S.entries.find((e) => e.id === o.id);
      if (prev) return ok({ entry: prev });
      newId = o.id;
    } else {
      newId = `${date.slice(0, 4)}${date.slice(5, 7)}-${uid('')}`.slice(0, 40);
    }
    if (S.entries.length >= 5000) fail(400, 'Has llegado al máximo de movimientos activos (5000)');
    const entry: Entry = { id: newId, date, amountCents, kind, category, note, recurringId, by: S.user, at: nowISO() };
    S.entries.push(entry);
    remember('entries', requestId, o, entry.id);
    return ok({ entry }, 201);
  }
  if (method !== 'DELETE') return notAllowed();
  if (!S.entries.some((e) => e.id === id)) fail(404, 'Movimiento no encontrado');
  S.entries = S.entries.filter((e) => e.id !== id);
  return ok({ ok: true });
}

// -- Categorías --

function categoryRoutes(method: string, body: unknown): Out {
  if (method === 'GET') return ok({ categories: S.categories, max: 40 });
  if (method !== 'PUT') return notAllowed();
  const o = obj(body);
  only(o, ['categories']);
  if (!Array.isArray(o.categories) || o.categories.length < 1 || o.categories.length > 40) fail(400, 'La lista de categorías no es válida');
  const seen = new Set<string>();
  const next: Category[] = o.categories.map((raw) => {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail(400, 'Categoría no válida');
    const c = raw as Body;
    only(c, ['name', 'budgetCents', 'icon', 'color']);
    const name = moneyText(c.name, 1, 30, 'La categoría');
    if (seen.has(name.toLowerCase())) fail(400, 'Hay categorías repetidas');
    seen.add(name.toLowerCase());
    const budgetCents = c.budgetCents === undefined || c.budgetCents === null ? null : intIn(c.budgetCents, 1, MAX_CENTS, 'El presupuesto no es válido');
    const icon = c.icon === undefined || c.icon === null ? null : typeof c.icon === 'string' && /^[a-z0-9-]{1,24}$/.test(c.icon) ? c.icon : fail(400, 'El icono no es válido');
    const color = c.color === undefined || c.color === null ? null : typeof c.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : fail(400, 'El color no es válido');
    return { name, budgetCents, icon, color };
  });
  S.categories = next;
  return ok({ categories: S.categories, max: 40 });
}

// -- Fijos --

/** Fechas de cobro de un fijo dentro de un mes (AAAA-MM). */
function occurrences(r: RecurringBase, ym: string): string[] {
  const [y, m] = ym.split('-').map(Number);
  const dim = daysIn(y, m);
  const [, sm, sd] = r.startDate.split('-').map(Number);
  let out: string[] = [];
  if (r.repeat === 'monthly') out = [`${ym}-${pad(Math.min(sd, dim))}`];
  else if (r.repeat === 'yearly') {
    if (m === sm) out = [`${ym}-${pad(sm === 2 && sd === 29 && !isLeap(y) ? 28 : Math.min(sd, dim))}`];
  } else {
    for (let d = 1; d <= dim; d++) {
      const date = `${ym}-${pad(d)}`;
      if (date >= r.startDate && Math.round((parseISO(date).getTime() - parseISO(r.startDate).getTime()) / 86400000) % 7 === 0) out.push(date);
    }
  }
  return out.filter((d) => d >= r.startDate);
}
function nextDue(r: RecurringBase): string | null {
  if (!r.active) return null;
  const t = today();
  for (let i = 0; i <= 26; i++) {
    const hit = occurrences(r, addMonths(monthOf(t), i)).find((d) => d >= t);
    if (hit) return hit;
  }
  return null;
}
function monthlyEq(r: RecurringBase): number {
  return Math.round(r.repeat === 'weekly' ? (r.amountCents * 52) / 12 : r.repeat === 'yearly' ? r.amountCents / 12 : r.amountCents);
}
function recView(r: RecurringBase): Recurring & { by: string; at: string } {
  return { ...r, nextDueDate: nextDue(r), monthlyEquivalentCents: monthlyEq(r) };
}
const REPEAT_MONEY = ['monthly', 'yearly', 'weekly'] as const;

function recurringRoutes(method: string, id: string | undefined, body: unknown): Out {
  if (!id) {
    if (method === 'GET') {
      const active = S.recurring.filter((r) => r.active && r.kind === 'expense');
      const monthly = active.reduce((acc, r) => acc + monthlyEq(r), 0);
      const yearly = active.reduce((acc, r) => acc + (r.repeat === 'weekly' ? Math.round((r.amountCents * 52)) : r.repeat === 'yearly' ? r.amountCents : r.amountCents * 12), 0);
      return ok({ recurring: S.recurring.map(recView), totals: { monthlyCents: monthly, yearlyCents: yearly }, max: 60 });
    }
    if (method !== 'POST') return notAllowed();
    const o = obj(body);
    only(o, ['name', 'amountCents', 'category', 'repeat', 'startDate', 'kind', 'active', 'id', 'requestId']);
    const requestId = reqId(o);
    const again = replay('recurring', requestId, o, (x) => S.recurring.some((r) => r.id === x));
    if (again) return ok({ recurring: recView(S.recurring.find((r) => r.id === again) as RecurringBase) });
    if (S.recurring.length >= 60) fail(400, 'Has llegado al máximo de fijos (60)');
    const r: RecurringBase = {
      id: typeof o.id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(o.id) ? o.id : uid('rec-'),
      name: moneyText(o.name, 1, 60, 'El nombre'),
      amountCents: intIn(o.amountCents, 1, MAX_CENTS, 'El importe no es válido'),
      kind: o.kind === undefined ? 'expense' : oneOf(o.kind, ['expense', 'income'] as const, 'El tipo no es válido'),
      category: catName(o.category),
      repeat: oneOf(o.repeat, REPEAT_MONEY, 'La repetición no es válida'),
      startDate: moneyDate(o.startDate),
      active: o.active === undefined ? true : o.active === true,
      by: S.user,
      at: nowISO(),
    };
    if (o.active !== undefined && typeof o.active !== 'boolean') fail(400, 'Datos no válidos');
    S.recurring.push(r);
    remember('recurring', requestId, o, r.id);
    return ok({ recurring: recView(r) }, 201);
  }
  const r = S.recurring.find((x) => x.id === id);
  if (method === 'PATCH') {
    if (!r) fail(404, 'Fijo no encontrado');
    const o = obj(body);
    only(o, ['name', 'amountCents', 'category', 'repeat', 'startDate', 'kind', 'active']);
    if ('name' in o) r.name = moneyText(o.name, 1, 60, 'El nombre');
    if ('amountCents' in o) r.amountCents = intIn(o.amountCents, 1, MAX_CENTS, 'El importe no es válido');
    if ('category' in o) r.category = catName(o.category);
    if ('repeat' in o) r.repeat = oneOf(o.repeat, REPEAT_MONEY, 'La repetición no es válida');
    if ('startDate' in o) r.startDate = moneyDate(o.startDate);
    if ('kind' in o) r.kind = oneOf(o.kind, ['expense', 'income'] as const, 'El tipo no es válido');
    if ('active' in o) {
      if (typeof o.active !== 'boolean') fail(400, 'Datos no válidos');
      r.active = o.active;
    }
    return ok({ recurring: recView(r) });
  }
  if (method === 'DELETE') {
    if (!r) fail(404, 'Fijo no encontrado');
    S.recurring = S.recurring.filter((x) => x.id !== id);
    return ok({ ok: true });
  }
  return notAllowed();
}

// -- Metas --

function goalView(g: GoalBase): Goal & { by: string; at: string } {
  const t = today();
  const reached = g.savedCents >= g.targetCents;
  const pct = round1((g.savedCents / g.targetCents) * 100);
  let monthsLeft: number | null = null;
  let monthlyNeededCents: number | null = null;
  let overdue = false;
  if (g.deadline) {
    if (reached) monthlyNeededCents = 0;
    else if (g.deadline < t) overdue = true;
    else {
      const [ty, tm] = t.split('-').map(Number);
      const [dy, dm] = g.deadline.split('-').map(Number);
      monthsLeft = Math.max(1, dy * 12 + dm - (ty * 12 + tm));
      monthlyNeededCents = Math.ceil((g.targetCents - g.savedCents) / monthsLeft);
    }
  }
  return { ...g, pct, reached, monthsLeft, monthlyNeededCents, overdue };
}

function goalRoutes(method: string, id: string | undefined, act: string | undefined, body: unknown): Out {
  if (!id) {
    if (method === 'GET') return ok({ goals: S.goals.map(goalView), max: 30 });
    if (method !== 'POST') return notAllowed();
    const o = obj(body);
    only(o, ['name', 'targetCents', 'deadline', 'id', 'requestId']);
    const requestId = reqId(o);
    const again = replay('goals', requestId, o, (x) => S.goals.some((g) => g.id === x));
    if (again) return ok({ goal: goalView(S.goals.find((g) => g.id === again) as GoalBase) });
    if (S.goals.length >= 30) fail(400, 'Has llegado al máximo de metas (30)');
    let deadline: string | null = null;
    if (o.deadline !== undefined && o.deadline !== null) {
      deadline = moneyDate(o.deadline);
      if (deadline < today()) fail(400, 'La fecha límite no puede ser anterior a hoy');
    }
    const g: GoalBase = {
      id: typeof o.id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(o.id) ? o.id : uid('goal-'),
      name: moneyText(o.name, 1, 60, 'El nombre'),
      targetCents: intIn(o.targetCents, 1, MAX_CENTS, 'El objetivo no es válido'),
      deadline,
      savedCents: 0,
      history: [],
      by: S.user,
      at: nowISO(),
    };
    S.goals.push(g);
    remember('goals', requestId, o, g.id);
    return ok({ goal: goalView(g) }, 201);
  }
  const g = S.goals.find((x) => x.id === id);
  if (!act) {
    if (method === 'PATCH') {
      if (!g) fail(404, 'Meta no encontrada');
      const o = obj(body);
      only(o, ['name', 'targetCents', 'deadline']);
      if ('name' in o) g.name = moneyText(o.name, 1, 60, 'El nombre');
      if ('targetCents' in o) g.targetCents = intIn(o.targetCents, 1, MAX_CENTS, 'El objetivo no es válido');
      if ('deadline' in o) {
        if (o.deadline === null) g.deadline = null;
        else {
          const d = moneyDate(o.deadline);
          if (d < today()) fail(400, 'La fecha límite no puede ser anterior a hoy');
          g.deadline = d;
        }
      }
      return ok({ goal: goalView(g) });
    }
    if (method === 'DELETE') {
      if (!g) fail(404, 'Meta no encontrada');
      S.goals = S.goals.filter((x) => x.id !== id);
      return ok({ ok: true });
    }
    return notAllowed();
  }
  if (act === 'contribute') {
    if (method !== 'POST') return notAllowed();
    if (!g) fail(404, 'Meta no encontrada');
    const o = obj(body);
    only(o, ['kind', 'amountCents', 'requestId']);
    const requestId = reqId(o);
    const route = `goals/${id}/contribute`;
    const again = replay(route, requestId, o, (x) => S.goals.some((gg) => gg.id === x));
    if (again) return ok({ goal: goalView(g) });
    const kind = oneOf(o.kind, ['contribute', 'withdraw'] as const, 'El tipo no es válido');
    const amount = intIn(o.amountCents, 1, MAX_CENTS, 'El importe no es válido');
    const delta = kind === 'contribute' ? amount : -amount;
    if (g.savedCents + delta < 0) fail(400, 'No hay tanto ahorrado en esta meta');
    if (g.savedCents + delta > MAX_CENTS) fail(400, 'El ahorro supera el máximo permitido');
    g.savedCents += delta;
    g.history = [...g.history, { at: nowISO(), deltaCents: delta, by: S.user }].slice(-50);
    remember(route, requestId, o, g.id);
    return ok({ goal: goalView(g) });
  }
  return fail(404, 'No encontrado');
}

// -- Resumen mensual --

function summary(month: string): Summary {
  const t = today();
  const cur = monthOf(t);
  const prevMonth = addMonths(month, -1);
  const inMonth = (ym: string): Entry[] => S.entries.filter((e) => monthOf(e.date) === ym);
  const totals = (list: Entry[]) => {
    const incomeCents = list.filter((e) => e.kind === 'income').reduce((a, e) => a + e.amountCents, 0);
    const expenseCents = list.filter((e) => e.kind === 'expense').reduce((a, e) => a + e.amountCents, 0);
    return { incomeCents, expenseCents, savingsCents: incomeCents - expenseCents };
  };
  const list = inMonth(month);
  const prevList = inMonth(prevMonth);
  const now = totals(list);
  const before = totals(prevList);

  const spend = (l: Entry[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const e of l) if (e.kind === 'expense') m.set(e.category, (m.get(e.category) ?? 0) + e.amountCents);
    return m;
  };
  const sNow = spend(list);
  const sPrev = spend(prevList);
  const names = new Set<string>([...sNow.keys(), ...sPrev.keys()]);
  for (const c of S.categories) if (c.budgetCents !== null) names.add(c.name);
  const byCategory = [...names]
    .map((name) => {
      const cat = S.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
      const spentCents = sNow.get(name) ?? 0;
      const previousCents = sPrev.get(name) ?? 0;
      const budgetCents = cat ? cat.budgetCents : null;
      return {
        category: name,
        spentCents,
        budgetCents,
        overBudget: budgetCents !== null && spentCents > budgetCents,
        pct: now.expenseCents > 0 ? round1((spentCents / now.expenseCents) * 100) : 0,
        previousCents,
        deltaCents: spentCents - previousCents,
        orphan: !cat,
      };
    })
    .sort((x, y) => y.spentCents - x.spentCents);

  const inc = new Map<string, number>();
  for (const e of list) if (e.kind === 'income') inc.set(e.category, (inc.get(e.category) ?? 0) + e.amountCents);
  const incomeByCategory = [...inc.entries()].map(([category, incomeCents]) => ({ category, incomeCents })).sort((x, y) => y.incomeCents - x.incomeCents);

  // Fijos previstos que aún no se han apuntado (no en meses cerrados)
  const pending: Pending[] = [];
  if (month >= cur) {
    const used = new Set<string>();
    for (const r of S.recurring) {
      if (!r.active) continue;
      for (const due of occurrences(r, month)) {
        let hit = list.find((e) => !used.has(e.id) && e.recurringId === r.id);
        if (!hit) hit = list.find((e) => !used.has(e.id) && !e.recurringId && e.kind === r.kind && e.category === r.category && e.amountCents === r.amountCents);
        if (hit) used.add(hit.id);
        else pending.push({ recurringId: r.id, name: r.name, kind: r.kind, category: r.category, amountCents: r.amountCents, dueDate: due, overdue: due < t });
      }
    }
    pending.sort((x, y) => (x.dueDate < y.dueDate ? -1 : x.dueDate > y.dueDate ? 1 : 0));
  }
  const pendingExpenseCents = pending.filter((p) => p.kind === 'expense').reduce((a, p) => a + p.amountCents, 0);
  const pendingIncomeCents = pending.filter((p) => p.kind === 'income').reduce((a, p) => a + p.amountCents, 0);

  return {
    month,
    previousMonth: prevMonth,
    ...now,
    byCategory,
    incomeByCategory,
    previous: before,
    change: {
      incomeCents: now.incomeCents - before.incomeCents,
      expenseCents: now.expenseCents - before.expenseCents,
      savingsCents: now.savingsCents - before.savingsCents,
      expensePct: before.expenseCents > 0 ? round1(((now.expenseCents - before.expenseCents) / before.expenseCents) * 100) : null,
    },
    forecast: { pending, pendingExpenseCents, pendingIncomeCents, projectedSavingsCents: now.savingsCents + pendingIncomeCents - pendingExpenseCents },
    goals: S.goals.map(goalView),
  };
}

// -- CSV --

function csvCell(v: string): string {
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function euros(cents: number): string {
  return `${Math.floor(cents / 100)},${pad(cents % 100)}`;
}
function csv(q: URLSearchParams): Out {
  const month = q.get('month');
  if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(400, 'El mes no es válido');
  const rows = S.entries
    .filter((e) => month === null || monthOf(e.date) === month)
    .sort((x, y) => (x.date === y.date ? (x.at < y.at ? -1 : 1) : x.date < y.date ? -1 : 1));
  const lines = ['fecha;tipo;categoria;importe_eur;nota;persona'];
  for (const e of rows) lines.push([e.date, e.kind === 'expense' ? 'gasto' : 'ingreso', csvCell(e.category), euros(e.amountCents), csvCell(e.note), csvCell(e.by)].join(';'));
  return { status: 200, body: null, text: `\ufeff${lines.join('\r\n')}\r\n` };
}
