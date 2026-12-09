// Servidor para Cloudflare Workers (v2.5): firma las peticiones a la API de Tuya (SmartLife), da el
// tiempo y la calidad del aire, controla el termostato y guarda tareas, compra y citas, estrellas y premios, ficha de emergencia
// (con enlace de invitado opcional), bloqueo de claves, copias de seguridad, horario del cole, rutinas, comidas, modo vacaciones y,
// desde la v2.5, ECONOMÍA FAMILIAR (/money/*: movimientos, categorías, fijos, metas, resumen y CSV; ver más abajo y API-v2.5-money.md).
// Contrato completo de rutas: API-v2.4.md y API-v2.5-money.md.
// Un único archivo, sin dependencias. Variables (Settings > Variables and Secrets):
//   TUYA_CLIENT_ID, TUYA_CLIENT_SECRET (secret), TUYA_UID (secret)
//   APP_API_KEYS (secret) = "lucas:clave1,ana:clave2"  una clave por persona (mínimo 24 caracteres cada una);
//     APP_API_KEY = clave única (admin, también de 24+). Si hay una entrada mal formada, repetida o corta, el Worker
//     se niega a arrancar (503 «Servidor sin configurar») en vez de aceptar claves débiles. Generar: openssl rand -base64 24 | tr '+/' '-_'
//   TUYA_REGION  eu (por defecto) | eu-w | us | us-w | cn | in
//   DEVICE_ALLOWLIST (opcional) = "id1,id2"  si existe, /devices, /commands y /devices/:id/* solo operan sobre esos ids
//   WEATHER_LAT, WEATHER_LON, WEATHER_PLACE (opcional)   -> tiempo y calidad del aire (Open-Meteo); lat/lon obligatorias para /weather
//   Binding KV llamado TASKS                              -> tareas, compra y citas (una clave KV por elemento, ver más abajo)
//   NOTIFY_EMAILS = "papa@example.com,mama@example.com" (secret), MAIL_PROVIDER = brevo | resend, MAIL_API_KEY (secret), MAIL_FROM
//   Opcionales: WEATHER_TZ (Europe/Madrid; zona de la salida y puesta del sol), TUYA_MAX_PER_MIN (30), LOG_SALT (secret, para trocear las IP en los logs), RL_AUTH (binding de límites de Cloudflare),
//     ALLOW_TEST_URLS=1 (SOLO pruebas: permite TUYA_BASE_URL, WEATHER_BASE_URL, AIR_BASE_URL y MAIL_BASE_URL)
//     EMERGENCY_GUEST=on  activa el enlace de invitado de la ficha de emergencia (/g/:token). Sin ella la función no existe.
//     SCHOOL_MAIL_NAMES=off  el correo del cole dice «Mañana: …» sin nombre del niño (por defecto on)
//     STARS_DAILY_MAX (40) tope de estrellas concedidas por persona y día; REDEEM_SETTLE_MS (500); RL_GUEST (binding de límites para /g/)
//     WEB_ORIGINS = "https://lar-panel.pages.dev"  orígenes EXACTOS (coma) de la versión web que pueden llamar a la API desde el navegador (CORS). Sin ella: sin CORS. Nunca «*». No afecta a /g/*.
//     MONEY_USERS = "lucas,ana"  quién puede usar /money/* (OBLIGATORIA para usarlo: sin ella o vacía nadie entra; el resto recibe 403)
//     RESTORE_BATCH (30)  escrituras por llamada a POST /restore (subir a ~800 en el plan de pago de Workers)
//   Cron (UTC; el Worker comprueba la hora de Madrid y no duplica):
//     "*/10 15,16 * * 2"  -> compra: martes 17:00-17:50 Madrid (cada 10 min, así un fallo del proveedor se reintenta)
//     "*/10 20,21 * * *"  -> avisos: cada día 22:00-22:50 Madrid (y, los domingos, la copia de seguridad semanal backup:<fecha>)
//
// Almacenamiento (KV, binding TASKS) – límites de la plataforma que condicionan el diseño:
//  - KV no tiene transacciones ni compare-and-set: dos escrituras simultáneas a la MISMA clave -> gana la última. Por eso cada
//    elemento vive en su propia clave (item:task:<id>, item:shop:<id>, item:event:<id>) y dos personas que tocan elementos
//    distintos nunca se pisan. Editar a la vez el MISMO elemento sigue siendo «gana el último».
//  - KV es eventualmente consistente entre centros de datos (hasta ~60 s): otra ubicación puede tardar en ver un alta/baja/cambio, y
//    list() también. Dentro de una misma ubicación se ve al momento.
//  - Máximo 1 escritura por segundo por clave y límites diarios de escritura en el plan gratuito; 1000 claves por list() (se pagina);
//    metadatos de hasta 1 KB (se guarda ahí una copia del elemento para listar con una sola operación; si no cabe, se lee por clave).
//  - Operaciones por invocación: 50 en el plan gratuito, 1000 en el de pago (las operaciones masivas se trocean).
//  - Un fallo de KV (lectura o escritura) nunca se interpreta como «lista vacía» ni deja escribir encima: responde 503.
// Pegatinas NFC con identificador opaco: /stickers (ver NOTAS-HEFESTO.md). Esquema en la pegatina: lar://s/<código de 24 caracteres>.

const REGIONS = {
  eu: 'https://openapi.tuyaeu.com',
  'eu-w': 'https://openapi-weaz.tuyaeu.com',
  us: 'https://openapi.tuyaus.com',
  'us-w': 'https://openapi-ueaz.tuyaus.com',
  cn: 'https://openapi.tuyacn.com',
  in: 'https://openapi.tuyain.com',
};

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

// Los errores con `status` son nuestros (mensaje en español, seguro de enseñar); cualquier otro es un fallo interno.
function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Cabeceras de seguridad en TODAS las respuestas (también 4xx/5xx)
function secure(res) {
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  if (!res.headers.has('Content-Security-Policy')) res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); // la página de invitado trae la suya
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return res;
}

function json(obj, status = 200, headers = {}) {
  return secure(new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...headers } }));
}

// fetch con tiempo máximo: una API externa colgada no retiene la petición
const fetchT = (url, init = {}, ms = 8000) => fetch(url, { ...init, signal: AbortSignal.timeout(ms) });

// ---- Configuración ----

const DAY_S = 86400;
const MIN_KEY_LENGTH = 24; // 24 caracteres aleatorios (hex/base64url) = 96+ bits: la fuerza bruta deja de ser viable
const ID_RE = /^\w{10,40}$/;

// Fallo cerrado: cualquier entrada rara invalida TODA la configuración de claves. El detalle va a los logs, no al cliente.
function configBroken(why) {
  console.error('Configuración inválida: ' + why);
  return httpError(503, 'Servidor sin configurar');
}

function parseKeys(env) {
  const out = [];
  const add = (user, key, from) => {
    if (!user) throw configBroken(`${from}: falta el nombre de usuario`);
    if (key.length < MIN_KEY_LENGTH) throw configBroken(`${from}: la clave de «${user}» está vacía o tiene menos de ${MIN_KEY_LENGTH} caracteres`);
    if (out.some((k) => k.user === user)) throw configBroken(`${from}: usuario repetido «${user}»`);
    if (out.some((k) => k.key === key)) throw configBroken(`${from}: dos usuarios comparten la misma clave`);
    out.push({ user, key });
  };
  for (const part of String(env.APP_API_KEYS ?? '').split(',')) {
    if (!part.trim()) continue; // comas sobrantes / secreto vacío
    const i = part.indexOf(':');
    add(i > 0 ? part.slice(0, i).trim().slice(0, 30) : '', i >= 0 ? part.slice(i + 1).trim() : '', 'APP_API_KEYS');
  }
  if (env.APP_API_KEY != null && String(env.APP_API_KEY).trim() !== '') add('admin', String(env.APP_API_KEY).trim(), 'APP_API_KEY');
  if (!out.length) throw configBroken('no hay ninguna clave en APP_API_KEYS');
  return out;
}

// Solo las rutas de Tuya necesitan esto: tareas, compra, citas y tiempo funcionan aunque falte (lo ve quien ya se ha identificado)
function tuyaConfig(env) {
  const missing = ['TUYA_CLIENT_ID', 'TUYA_CLIENT_SECRET', 'TUYA_UID'].filter((k) => !env[k]);
  if (missing.length) throw httpError(500, `Falta configurar en Cloudflare: ${missing.join(', ')}`);
  const region = String(env.TUYA_REGION || 'eu').toLowerCase();
  const base = (env.ALLOW_TEST_URLS === '1' && env.TUYA_BASE_URL) || (Object.hasOwn(REGIONS, region) ? REGIONS[region] : null);
  if (!base) throw httpError(500, `TUYA_REGION no válida: usa una de ${Object.keys(REGIONS).join(', ')}`);
  return { base, clientId: env.TUYA_CLIENT_ID, secret: env.TUYA_CLIENT_SECRET, uid: env.TUYA_UID };
}

// Lista de permitidos opcional. null = sin restricción. Mal formada = fallo cerrado (nunca «todo permitido» por un error de tecleo).
function deviceAllowlist(env) {
  const raw = String(env.DEVICE_ALLOWLIST ?? '').trim();
  if (!raw) return null;
  const ids = raw.split(',').map((x) => x.trim()).filter(Boolean);
  if (!ids.length || !ids.every((id) => ID_RE.test(id))) throw configBroken('DEVICE_ALLOWLIST mal formada');
  return new Set(ids);
}

// Devuelve { user, hash } (hash = sha256 de la clave configurada) o null. Recorre todas las claves siempre (sin salir antes).
async function identify(request, keys) {
  const header = request.headers.get('x-api-key');
  if (!header) return null; // sin cabecera o vacía: nunca coincide con nada
  const given = await sha256(header);
  let found = null;
  for (const k of keys) {
    const wanted = await sha256(k.key);
    let diff = 0;
    for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ wanted.charCodeAt(i);
    if (diff === 0 && found === null) found = { user: k.user, hash: wanted };
  }
  return found;
}

// ---- Claves bloqueadas (móvil perdido) ----
// revoked:<sha256 de la clave> en KV (TTL 1 año). Se guarda el hash de la CLAVE, no del usuario: al cambiar la clave en Cloudflare el hash
// nuevo no está bloqueado. Caché en memoria de 30 s por instancia (para no leer KV en cada petición): tras bloquear, otra instancia puede
// seguir aceptando la clave hasta 30 s (+ hasta ~60 s de consistencia eventual de KV entre centros de datos). En la instancia que bloquea
// el efecto es inmediato. Si KV falla se usa el último valor conocido; sin ninguno, 503 (fallo cerrado).
const REVOKE_TTL = 365 * DAY_S;
const REVOKE_CACHE_MS = 30_000;
const revokedCache = new Map(); // hash -> { revoked, exp }

async function isRevoked(env, hash) {
  if (!env.TASKS) return false; // sin almacén no se puede bloquear nada (y no hay datos que proteger)
  const c = revokedCache.get(hash);
  if (c && c.exp > Date.now()) return c.revoked;
  let revoked;
  try {
    revoked = (await env.TASKS.get(`revoked:${hash}`)) != null;
  } catch (e) {
    console.error('KV (bloqueos): ' + (e?.message ?? e));
    if (c) return c.revoked; // último valor conocido
    throw httpError(503, MSG_KV);
  }
  if (revokedCache.size > 200) revokedCache.clear();
  revokedCache.set(hash, { revoked, exp: Date.now() + REVOKE_CACHE_MS });
  return revoked;
}

// ---- Límites de uso ----
// Los contadores viven en la memoria de cada instancia (isolate) del Worker: frenan torpes y ahorran cuota, pero NO son un límite
// global exacto (Cloudflare puede tener varias instancias y reciclarlas). Lo que impide la fuerza bruta es la longitud de la clave.
// Refuerzos sin coste: regla de límite de tasa en el WAF de Cloudflare, o el binding opcional RL_AUTH.

const failures = new Map(); // ip -> { n, reset }
const hits = new Map(); // usuario -> { n, reset }

function bump(map, id, windowMs) {
  const now = Date.now();
  if (map.size > 1000) for (const [k, v] of map) if (v.reset < now) map.delete(k);
  if (map.size > 5000) map.clear(); // tope duro: el coste por petición no crece sin límite
  let e = map.get(id);
  if (!e || e.reset < now) e = { n: 0, reset: now + windowMs };
  e.n += 1;
  map.set(id, e);
  return e.n;
}

function unbump(map, id) {
  const e = map.get(id);
  if (e && e.n > 0) e.n -= 1;
}

function peek(map, id) {
  const e = map.get(id);
  return e && e.reset >= Date.now() ? e.n : 0;
}

const tooMany = (message, seconds) => json({ error: message }, 429, { 'Retry-After': String(seconds) });
// Cupo propio de una ruta delicada (por persona): lanza 429 con Retry-After
function quota(user, bucket, max, windowSec, message) {
  if (bump(hits, `${user}:${bucket}`, windowSec * 1000) > max) throw Object.assign(httpError(429, message), { retryAfter: windowSec });
}

function audit(user, what, extra = {}) {
  console.log(JSON.stringify({ at: new Date().toISOString(), user, what, ...extra }));
}

// ---- Cliente de Tuya ----

const tokens = new Map(); // clientId -> { value, exp }
const tokenFlights = new Map(); // clientId -> Promise (una sola petición de token a la vez)

// Mensajes de Tuya (en inglés) -> español genérico. Solo se enseña el código numérico; el detalle va al log.
const TUYA_ES = {
  1106: 'Tuya no da permiso para esa operación',
  2008: 'El dispositivo no admite ese comando o valor',
  2009: 'El dispositivo está sin conexión',
};

function tuyaFail(r, fallback = 'Tuya rechazó la petición') {
  console.error(JSON.stringify({ what: 'tuya-error', code: r?.code, msg: r?.msg }));
  const code = /^\d{1,6}$/.test(String(r?.code)) ? Number(r.code) : null;
  return httpError(502, `${(code && TUYA_ES[code]) || fallback}${code ? ` (código ${code})` : ''}`);
}

async function tuyaRaw(cfg, method, path, bodyObj, token) {
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const t = Date.now().toString();
  const nonce = crypto.randomUUID();
  const stringToSign = [method, await sha256(body), '', path].join('\n');
  const sign = (await hmac(cfg.secret, cfg.clientId + (token ?? '') + t + nonce + stringToSign)).toUpperCase();
  let res;
  try {
    res = await fetchT(cfg.base + path, {
      method,
      headers: {
        client_id: cfg.clientId,
        sign,
        t,
        nonce,
        sign_method: 'HMAC-SHA256',
        'Content-Type': 'application/json',
        ...(token ? { access_token: token } : {}),
      },
      body: body || undefined,
    });
  } catch (e) {
    throw httpError(502, e?.name === 'TimeoutError' ? 'Tuya tarda demasiado en responder' : 'No se pudo conectar con Tuya');
  }
  let r;
  try {
    r = await res.json();
  } catch {
    throw httpError(502, 'Tuya devolvió una respuesta no válida');
  }
  if (!r || typeof r !== 'object') throw httpError(502, 'Tuya devolvió una respuesta no válida');
  return r;
}

async function getToken(cfg, force = false) {
  const cached = tokens.get(cfg.clientId);
  if (!force && cached && Date.now() < cached.exp) return cached.value;
  if (tokenFlights.has(cfg.clientId)) return tokenFlights.get(cfg.clientId);
  const p = (async () => {
    const r = await tuyaRaw(cfg, 'GET', '/v1.0/token?grant_type=1', null, null);
    if (!r.success) throw tuyaFail(r, 'Tuya no ha concedido acceso');
    if (typeof r.result?.access_token !== 'string') throw httpError(502, 'Tuya devolvió una respuesta no válida');
    const ttl = Number(r.result.expire_time) || 7200; // sin expire_time: 2 h (así no se pide un token por llamada)
    const entry = { value: r.result.access_token, exp: Date.now() + Math.max(ttl - 120, 60) * 1000 };
    tokens.set(cfg.clientId, entry);
    return entry.value;
  })().finally(() => tokenFlights.delete(cfg.clientId));
  tokenFlights.set(cfg.clientId, p);
  return p;
}

async function tuya(cfg, method, path, bodyObj) {
  let r = await tuyaRaw(cfg, method, path, bodyObj, await getToken(cfg));
  if (!r.success && r.code === 1010) r = await tuyaRaw(cfg, method, path, bodyObj, await getToken(cfg, true)); // token caducado
  if (!r.success) throw tuyaFail(r);
  return r.result;
}

const asArray = (v) => (Array.isArray(v) ? v : []);
const objects = (v) => asArray(v).filter((x) => x && typeof x === 'object');

// ---- Escenas ----

// Id de escena para la app: "<homeId>-<sceneId>"
async function listScenes(cfg) {
  const homes = objects(await tuya(cfg, 'GET', `/v1.0/users/${encodeURIComponent(cfg.uid)}/homes`));
  const out = [];
  for (const h of homes) {
    let scenes;
    try {
      scenes = await tuya(cfg, 'GET', `/v1.1/homes/${h.home_id}/scenes`);
    } catch {
      scenes = await tuya(cfg, 'GET', `/v1.0/homes/${h.home_id}/scenes`);
    }
    for (const sc of objects(scenes)) out.push({ id: `${h.home_id}-${sc.scene_id}`, name: String(sc.name ?? 'Escena') });
  }
  return out;
}

async function triggerScene(cfg, compositeId) {
  const i = compositeId.indexOf('-');
  const home = compositeId.slice(0, i);
  const scene = compositeId.slice(i + 1);
  if (i < 1 || !/^\d+$/.test(home) || !/^\w+$/.test(scene)) throw httpError(400, 'Id de escena no válido');
  await tuya(cfg, 'POST', `/v1.0/homes/${home}/scenes/${scene}/trigger`);
}

// ---- Dispositivos ----

// Tuya acepta cualquier id del proyecto (también de otras cuentas enlazadas): se exige que el id salga en el listado de ESTA casa.
// El listado se guarda 60 s (lo rellena también GET /devices), así que no gasta cuota extra; un id desconocido solo fuerza una nueva
// lectura si la caché tiene más de 15 s (para que un dispositivo recién añadido funcione sin que se pueda gastar cuota a base de ids falsos).
const OWNED_TTL = 60_000;
const OWNED_REFRESH_MIN = 15_000;
let owned = { key: '', at: 0, ids: new Set() };

async function listDevices(cfg) {
  const devices = objects(await tuya(cfg, 'GET', `/v1.0/users/${encodeURIComponent(cfg.uid)}/devices`));
  const out = devices
    .filter((d) => typeof d.id === 'string')
    .map((d) => ({ id: d.id, name: String(d.name ?? 'Sin nombre'), online: Boolean(d.online) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  owned = { key: cfg.clientId + cfg.uid, at: Date.now(), ids: new Set(out.map((d) => d.id)) };
  return out;
}

// Lista de permitidos (barata) y pertenencia al usuario Tuya (con caché). Se llama antes de cualquier orden o lectura de un dispositivo.
async function assertAllowed(cfg, env, ids) {
  const allow = deviceAllowlist(env);
  if (allow) for (const id of ids) if (!allow.has(id)) throw httpError(403, 'Ese dispositivo no está permitido');
  const key = cfg.clientId + cfg.uid;
  const fresh = () => owned.key === key && Date.now() - owned.at < OWNED_TTL;
  if (!fresh()) await listDevices(cfg);
  if (ids.some((id) => !owned.ids.has(id)) && Date.now() - owned.at >= OWNED_REFRESH_MIN) await listDevices(cfg);
  if (ids.some((id) => !owned.ids.has(id))) throw httpError(403, 'Ese dispositivo no es de esta casa');
}

async function visibleDevices(cfg, env) {
  const allow = deviceAllowlist(env);
  const all = await listDevices(cfg);
  return allow ? all.filter((d) => allow.has(d.id)) : all;
}

// Código del interruptor de cada dispositivo (switch_led en bombillas, switch_1 en enchufes…)
const switchCodes = new Map();
const SWITCH_PREFERENCE = ['switch_led', 'switch_1', 'switch'];

async function switchCodeFor(cfg, id) {
  if (switchCodes.has(id)) return switchCodes.get(id);
  const r = await tuya(cfg, 'GET', `/v1.0/devices/${id}/functions`);
  const codes = objects(r?.functions)
    .filter((f) => typeof f.code === 'string' && /^switch/.test(f.code) && String(f.type).toLowerCase() === 'boolean')
    .map((f) => f.code);
  const pick = SWITCH_PREFERENCE.find((c) => codes.includes(c)) ?? codes[0];
  if (!pick) throw httpError(400, 'Este dispositivo no tiene un interruptor controlable');
  switchCodes.set(id, pick);
  return pick;
}

async function commandDevice(cfg, id, action) {
  const code = await switchCodeFor(cfg, id);
  let value = action === 'on';
  if (action === 'toggle') {
    const status = objects(await tuya(cfg, 'GET', `/v1.0/devices/${id}/status`));
    value = !status.find((s) => s.code === code)?.value;
  }
  await tuya(cfg, 'POST', `/v1.0/devices/${id}/commands`, { commands: [{ code, value }] });
}

// provider existe para poder añadir más plataformas (google, alexa) sin cambiar los enlaces de las pegatinas
async function runCommands(cfg, env, { provider, action, deviceIds }) {
  if (typeof provider !== 'string' || !provider) throw httpError(400, 'Falta indicar la plataforma');
  if (provider !== 'tuya') throw httpError(400, 'Plataforma no soportada todavía');
  if (!['on', 'off', 'toggle'].includes(action)) throw httpError(400, 'Acción no válida');
  if (!Array.isArray(deviceIds) || deviceIds.length === 0 || deviceIds.length > 20) {
    throw httpError(400, 'Lista de dispositivos no válida');
  }
  if (!deviceIds.every((id) => typeof id === 'string' && ID_RE.test(id))) {
    throw httpError(400, 'Id de dispositivo no válido');
  }
  const ids = [...new Set(deviceIds)]; // sin duplicados: no se puede multiplicar una orden (ni un toggle doble)
  await assertAllowed(cfg, env, ids);
  const results = await Promise.allSettled(ids.map((id) => commandDevice(cfg, id, action)));
  const failed = results
    .map((r, i) =>
      r.status === 'rejected'
        ? { id: ids[i], error: r.reason?.status ? r.reason.message : 'No se pudo enviar la orden a este dispositivo', status: r.reason?.status ?? 502 }
        : null,
    )
    .filter(Boolean);
  return { ok: ids.length - failed.length, failed: failed.map(({ id, error }) => ({ id, error })), firstStatus: failed[0]?.status ?? 200 };
}

// ---- Termostato / estado de un dispositivo ----

const SETTABLE = ['switch', 'temp_set', 'mode']; // lo único que la app puede cambiar con /devices/:id/set

function parseValues(v) {
  try {
    const o = typeof v === 'string' ? JSON.parse(v) : v;
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}

async function deviceState(cfg, id) {
  const [status, spec] = await Promise.all([
    tuya(cfg, 'GET', `/v1.0/devices/${id}/status`),
    tuya(cfg, 'GET', `/v1.0/devices/${id}/specifications`),
  ]);
  const controls = objects(spec?.functions)
    .filter((f) => SETTABLE.includes(f.code))
    .map((f) => ({ ...parseValues(f.values), code: f.code, type: String(f.type ?? '').toLowerCase() })); // code y type siempre los del control
  const pairs = objects(status).filter((s) => typeof s.code === 'string').map((s) => [s.code, s.value]);
  return { id, status: Object.fromEntries(pairs), controls };
}

const fmtNum = (n) => String(n).replace('.', ',');

function checkInteger(c, value) {
  const { min, max } = c;
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw httpError(400, 'No se conoce el rango de este ajuste en el dispositivo; no se cambia');
  const scale = Number.isInteger(c.scale) && c.scale > 0 && c.scale <= 6 ? c.scale : 0;
  const f = 10 ** scale;
  const how = scale ? ` Con escala ${scale} el valor se envía multiplicado por ${f} (por ejemplo ${fmtNum(min / f)} se envía como ${min}).` : '';
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw httpError(400, `El valor debe ser un número entero.${how}`);
  if (value < min || value > max) {
    throw httpError(400, scale ? `Valor fuera de rango: de ${fmtNum(min / f)} a ${fmtNum(max / f)}.${how}` : `Valor fuera de rango (${min} a ${max})`);
  }
  const step = Number.isFinite(c.step) && c.step > 1 ? c.step : 1;
  if ((value - min) % step !== 0) throw httpError(400, `El valor debe ir de ${step} en ${step} (a partir de ${min})`);
}

async function setDevice(cfg, env, id, code, value) {
  if (typeof code !== 'string' || !SETTABLE.includes(code)) throw httpError(400, 'Ese ajuste no está permitido');
  await assertAllowed(cfg, env, [id]);
  const { controls } = await deviceState(cfg, id);
  const c = controls.find((x) => x.code === code);
  if (!c) throw httpError(400, 'Este dispositivo no tiene ese ajuste');
  if (c.type === 'boolean') {
    if (typeof value !== 'boolean') throw httpError(400, 'Valor no válido');
  } else if (c.type === 'integer') {
    checkInteger(c, value);
  } else if (c.type === 'enum') {
    if (!asArray(c.range).includes(value)) throw httpError(400, 'Valor no válido');
  } else {
    throw httpError(400, 'Tipo de ajuste no soportado');
  }
  await tuya(cfg, 'POST', `/v1.0/devices/${id}/commands`, { commands: [{ code, value }] });
}

// ---- Tiempo y calidad del aire (Open-Meteo, sin clave) ----

const AQI_LEVELS = [
  [20, 'Buena'],
  [40, 'Aceptable'],
  [60, 'Moderada'],
  [80, 'Mala'],
  [100, 'Muy mala'],
  [Infinity, 'Extrema'],
];
let weatherCache = null; // { key, exp, promise }

// Vacío o con espacios = sin configurar (Number('') valdría 0 y consultaría el golfo de Guinea)
function coord(v, limit) {
  const s = String(v ?? '').trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return NaN;
  const n = Number(s);
  return Math.abs(n) <= limit ? n : NaN;
}

const getJson = (url) =>
  fetchT(url)
    .then((r) => r.json())
    .catch(() => null);

// Open-Meteo devuelve la hora local de la zona pedida («2026-10-27T07:58»): se queda HH:MM
const hhmm = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(v)?.[1]) || null;

async function fetchWeather(env, lat, lon) {
  const tz = String(env.WEATHER_TZ || 'Europe/Madrid').trim() || 'Europe/Madrid';
  const test = env.ALLOW_TEST_URLS === '1';
  const wbase = (test && env.WEATHER_BASE_URL) || 'https://api.open-meteo.com';
  const abase = (test && env.AIR_BASE_URL) || 'https://air-quality-api.open-meteo.com';
  const [w, a] = await Promise.all([
    getJson(
      `${wbase}/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(tz)}&forecast_days=3` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunrise,sunset',
    ),
    getJson(`${abase}/v1/air-quality?latitude=${lat}&longitude=${lon}&timezone=auto&current=european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide`),
  ]);
  if (!w?.current || typeof w.current !== 'object') throw httpError(502, 'No se pudo obtener el tiempo');
  const aqi = a?.current?.european_aqi;
  const d = w.daily && typeof w.daily === 'object' ? w.daily : {};
  return {
    place: env.WEATHER_PLACE || '',
    current: {
      temp: w.current.temperature_2m,
      feels: w.current.apparent_temperature,
      humidity: w.current.relative_humidity_2m,
      wind: w.current.wind_speed_10m,
      code: w.current.weather_code,
      isDay: w.current.is_day === 1,
    },
    sunrise: hhmm(d.sunrise?.[0]), // hoy, hora local (WEATHER_TZ, por defecto Europe/Madrid)
    sunset: hhmm(d.sunset?.[0]),
    daily: asArray(d.time).map((date, i) => ({
      date,
      sunrise: hhmm(d.sunrise?.[i]),
      sunset: hhmm(d.sunset?.[i]),
      min: d.temperature_2m_min?.[i] ?? null,
      max: d.temperature_2m_max?.[i] ?? null,
      rain: d.precipitation_probability_max?.[i] ?? null,
      code: d.weather_code?.[i] ?? null,
    })),
    air: // si falla solo la calidad del aire, el tiempo sale igual con air:null
      typeof aqi === 'number'
        ? {
            aqi,
            level: AQI_LEVELS.find(([max]) => aqi <= max)[1],
            pm25: a.current.pm2_5,
            pm10: a.current.pm10,
            o3: a.current.ozone,
            no2: a.current.nitrogen_dioxide,
          }
        : null,
  };
}

async function getWeather(env) {
  const lat0 = coord(env.WEATHER_LAT, 90);
  const lon0 = coord(env.WEATHER_LON, 180);
  if (!Number.isFinite(lat0) || !Number.isFinite(lon0)) throw httpError(500, 'Falta configurar WEATHER_LAT y WEATHER_LON en Cloudflare');
  // ~1 km: basta para el tiempo y no entrega la casa exacta a un tercero
  const lat = Math.round(lat0 * 100) / 100;
  const lon = Math.round(lon0 * 100) / 100;
  const key = `${lat},${lon},${env.WEATHER_PLACE ?? ''},${env.WEATHER_TZ ?? ''},${env.ALLOW_TEST_URLS === '1' ? (env.WEATHER_BASE_URL ?? '') : ''}`;
  if (weatherCache && weatherCache.key === key && weatherCache.exp > Date.now()) return weatherCache.promise; // también peticiones en vuelo
  const entry = { key, exp: Infinity, promise: null };
  entry.promise = fetchWeather(env, lat, lon).then(
    (v) => {
      entry.exp = Date.now() + 10 * 60 * 1000;
      return v;
    },
    (e) => {
      if (weatherCache === entry) weatherCache = null; // los fallos no se guardan
      throw e;
    },
  );
  weatherCache = entry;
  return entry.promise;
}

// ---- Almacén de tareas, compra y citas (KV: una clave por elemento) ----

const MSG_KV = 'El almacén de datos no responde; inténtalo de nuevo en un momento';
const MSG_BROKEN = (what) => `Los datos guardados (${what}) están dañados; avisa al administrador`;

function store(env) {
  if (!env.TASKS) throw httpError(500, 'Falta enlazar el almacén KV llamado TASKS en Cloudflare');
  return env.TASKS;
}

// Todo fallo de KV (lectura, escritura, límite, red) sube como 503: jamás «lista vacía» ni escritura encima de lo que no se pudo leer.
async function kvOp(env, fn) {
  const s = store(env);
  try {
    return await fn(s);
  } catch (e) {
    if (e?.status) throw e;
    console.error('KV: ' + (e?.message ?? e));
    throw httpError(503, MSG_KV);
  }
}
const kvGet = (env, key) => kvOp(env, (s) => s.get(key));
const kvPut = (env, key, value, opts) => kvOp(env, (s) => s.put(key, value, opts));
const kvDel = (env, key) => kvOp(env, (s) => s.delete(key));
const kvList = (env, opts) => kvOp(env, (s) => s.list(opts));

const byteLen = (s) => enc.encode(s).length;
const DAY = DAY_S;
const DONE_TTL = 30 * DAY; // las tareas hechas desaparecen solas a los 30 días (así nunca llenan el tope)
const eventExpiration = (date) => Math.max(Date.parse(`${date}T00:00:00Z`) / 1000 + 30 * DAY, Date.now() / 1000 + DAY); // 30 días tras la cita

// Marca de tiempo estrictamente creciente en esta instancia (ordena altas del mismo milisegundo)
let lastAt = 0;
function nowIso() {
  lastAt = Math.max(Date.now(), lastAt + 1);
  return new Date(lastAt).toISOString();
}

// Texto de una sola línea: sin caracteres de control, de dirección de texto ni invisibles, y sin enlaces/direcciones
// (acaba en correos reales que se envían desde la cuenta de la familia). Los emoji con ZWJ se respetan.
const cls = (...r) => new RegExp('[' + r.map(([a, b]) => String.fromCharCode(a) + (b ? '-' + String.fromCharCode(b) : '')).join('') + ']', 'g'); // clase de caracteres a partir de códigos (sin escapes)
const STRIP_RE = cls([0xad], [0x34f], [0x61c], [0x115f], [0x1160], [0x17b4], [0x17b5], [0x180e], [0x200b], [0x2060, 0x2064], [0x2800], [0x3164], [0xfeff], [0xffa0]); // invisibles: se eliminan
const SPACE_RE = cls([0, 0x1f], [0x7f, 0x9f], [0x2028], [0x2029], [0x202a, 0x202e], [0x2066, 0x2069]); // controles, saltos de línea y marcas bidi -> espacio
const VISIBLE_RE = cls([0x200c, 0x200f], [0xfe0e], [0xfe0f]);
const LINK_RE = /(https?:|ftp:|www\.|\w@\w|\b[a-z0-9-]{2,}\.(com|net|org|es|eu|io|info|app|dev|xyz|top|ru|cn|me|co|cat)\b)/i;

function flatten(s) {
  return s.replace(SPACE_RE, ' ').replace(STRIP_RE, '').replace(/\s+/g, ' ').trim();
}

// Enlaces y direcciones, tras normalizar Unicode (NFKC: «ｗｗｗ．x．com» -> «www.x.com») y desofuscar «[.]» y «(arroba)»; acortadores y «hxxp»
const SHORT_RE = /\b(bit\.ly|goo\.gl|t\.co|tinyurl\.com|is\.gd|ow\.ly|cutt\.ly|rb\.gy|shorturl\.at|t\.me|wa\.me|lnkd\.in|buff\.ly)\b/i;
function looksLikeLink(t) {
  const n = t
    .normalize('NFKC')
    .replace(/\s*[[(]\s*(?:\.|dot)\s*[\])]\s*/gi, '.')
    .replace(/\s*[[(]\s*(?:@|at|arroba)\s*[\])]\s*/gi, '@');
  return LINK_RE.test(n) || SHORT_RE.test(n) || /\bhxxps?\s*:/i.test(n);
}
// Números largos (póliza, DNI, teléfono) en campos que no son de teléfono: 8 o más cifras en total, o 6+ seguidas aunque haya separadores
// (espacios . - / ; , : _ ( )) entre ellas; tras NFKC y contando cualquier dígito Unicode. Las fechas con barras cuentan: escríbelas con letras.
function tooManyDigits(t) {
  const n = t.normalize('NFKC');
  if ((n.match(/\p{Nd}/gu) ?? []).length >= 8) return true;
  return /\p{Nd}(?:[\s.\-/;,:_()]{0,3}\p{Nd}){5,}/u.test(n);
}

function cleanString(v, max, bad, what) {
  if (typeof v !== 'string') throw httpError(400, bad);
  const t = flatten(v);
  const visible = t.replace(VISIBLE_RE, '').trim(); // ZWNJ/ZWJ/marcas de dirección/selectores de variante no cuentan como contenido
  const n = [...t].length; // caracteres Unicode reales, no unidades UTF-16
  if (!visible || n > max) throw httpError(400, `${what} debe tener entre 1 y ${max} caracteres`);
  if (looksLikeLink(t)) throw httpError(400, 'No se permiten enlaces ni direcciones de correo en el texto');
  return t;
}
const cleanText = (v) => cleanString(v, 140, 'Texto no válido', 'El texto');
const cleanWho = (v) => cleanString(v, 30, 'Persona no válida', 'La persona');
const cleanName = (v, max = 60) => cleanString(v, max, 'Nombre no válido', 'El nombre');

// Para datos ya guardados (versiones anteriores o editados a mano): se aplanan y se desactivan los enlaces al escribir el correo
const mailSafe = (v) => flatten(String(v ?? '')).replace(/(https?|ftp):\/\//gi, '$1[:]//').replace(/www\./gi, 'www[.]').replace(/@/g, '[@]');

function cleanDay(v) {
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v) || v < 0 || v > 6) throw httpError(400, 'Día no válido (0 = lunes … 6 = domingo)');
  return v;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function validDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; // 2026-02-31 se «corrige» a marzo: no vale
}

const ITEM_ID_RE = /^[\w-]{8,40}$/; // mismo patrón que las rutas

// Definición de cada colección. `legacy` = clave de la lista única de las versiones anteriores.
const COLLECTIONS = {
  task: { name: 'task', prefix: 'item:task:', legacy: 'tasks:v1', max: 300, full: 'Hay demasiadas tareas; borra alguna', none: 'Tarea no encontrada' },
  shop: { name: 'shop', prefix: 'item:shop:', legacy: 'shop:v1', max: 200, full: 'Hay demasiados productos', none: 'Producto no encontrado' },
  event: { name: 'event', prefix: 'item:event:', legacy: 'events:v1', max: 300, full: 'Hay demasiadas citas; borra alguna', none: 'Cita no encontrada' },
  prize: { name: 'prize', prefix: 'item:prize:', legacy: null, max: 30, full: 'Hay demasiados premios; borra alguno', none: 'Premio no encontrado' },
  // v2.5 (economía): fijos y metas. `meta` = lo que va en los metadatos de KV (la meta sin su historial)
  mrec: { name: 'mrec', prefix: 'money:rec:', legacy: null, max: 60, full: 'Hay demasiados fijos (máximo 60); borra alguno', none: 'Fijo no encontrado' },
  mgoal: { name: 'mgoal', prefix: 'money:goal:', legacy: null, max: 30, full: 'Hay demasiadas metas (máximo 30); borra alguna', none: 'Meta no encontrada', meta: (g) => goalMeta(g) },
};

const keyOf = (c, id) => c.prefix + id;
const tombOf = (c, id) => `del:${c.name}:${id}`;

function parseItem(raw, what) {
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    v = null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.id !== 'string') throw httpError(500, MSG_BROKEN(what));
  return v;
}

async function readItem(env, c, id) {
  const raw = await kvGet(env, keyOf(c, id));
  return raw == null ? null : parseItem(raw, keyOf(c, id));
}

// Guarda el elemento y, si cabe (≤ 1 KB), una copia en los metadatos para listar con una sola operación
function writeItem(env, c, item, extra = {}) {
  const raw = JSON.stringify(item);
  const opts = { ...extra };
  const meta = c.meta ? c.meta(item) : item;
  if (byteLen(JSON.stringify(meta)) <= 900) opts.metadata = meta;
  return kvPut(env, keyOf(c, item.id), raw, opts);
}

function expirationFor(c, item) {
  if (c.name === 'task' && item.done) return { expirationTtl: DONE_TTL };
  if (c.name === 'event' && validDate(item.date) && (item.repeat ?? 'none') === 'none') return { expiration: Math.floor(eventExpiration(item.date)) }; // las que se repiten no caducan
  return {};
}

const byAt = (a, b) => (String(a.at ?? '') < String(b.at ?? '') ? -1 : String(a.at ?? '') > String(b.at ?? '') ? 1 : String(a.id) < String(b.id) ? -1 : 1);
const SORTERS = {
  task: byAt,
  shop: byAt,
  prize: byAt,
  mrec: byAt,
  mgoal: byAt,
  event: (a, b) => {
    const ka = `${a.date}${a.time ?? ''}`;
    const kb = `${b.date}${b.time ?? ''}`;
    return ka < kb ? -1 : ka > kb ? 1 : byAt(a, b);
  },
};

// Lee todos los elementos de la colección (list() con límite y paginación; metadatos o lectura por clave si no caben)
async function listItems(env, c) {
  await ensureMigrated(env, c);
  const keys = [];
  let cursor;
  for (let page = 0; page < 5; page++) {
    const r = await kvList(env, { prefix: c.prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    keys.push(...asArray(r?.keys));
    if (!r || r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  const items = await Promise.all(
    keys.map(async (k) => {
      if (k.metadata && typeof k.metadata === 'object' && typeof k.metadata.id === 'string') return k.metadata;
      const raw = await kvGet(env, k.name);
      if (raw == null) return null; // borrado entre el list y el get
      try {
        return parseItem(raw, k.name);
      } catch (e) {
        console.error('Elemento dañado ignorado: ' + k.name); // uno roto no inutiliza el resto (y nunca se sobrescribe)
        return null;
      }
    }),
  );
  return items.filter(Boolean).sort(SORTERS[c.name]);
}

// ---- Migración de las listas antiguas (tasks:v1, shop:v1, events:v1) a una clave por elemento ----
// Se hace una sola vez por colección y es idempotente: no pisa elementos que ya existan, deja intacta la lista antigua (copia de
// seguridad / vuelta atrás) y marca migrated:<colección> al terminar. Trocea de 40 en 40 por el límite de operaciones del plan gratuito.
const MIGRATE_BATCH = 40;
const migratedHere = new Set();

function normalizeLegacy(c, x, i) {
  const o = x && typeof x === 'object' ? x : {};
  const id = typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : crypto.randomUUID();
  const at = typeof o.at === 'string' && o.at ? o.at : new Date(i).toISOString(); // sin fecha: conserva el orden de la lista
  if (c.name === 'task') {
    return { id, who: String(o.who ?? ''), text: String(o.text ?? ''), day: Number.isInteger(o.day) ? o.day : null, done: o.done === true, by: String(o.by ?? ''), at };
  }
  if (c.name === 'shop') return { id, name: String(o.name ?? ''), low: o.low === true, once: o.once === true, at };
  return { id, title: String(o.title ?? ''), date: String(o.date ?? ''), time: typeof o.time === 'string' ? o.time : null, by: String(o.by ?? ''), at };
}

const migrating = new Map(); // colección -> Promise: varias peticiones simultáneas comparten una sola migración
function ensureMigrated(env, c) {
  if (migratedHere.has(c.name)) return Promise.resolve();
  if (!migrating.has(c.name)) migrating.set(c.name, migrate(env, c).finally(() => migrating.delete(c.name)));
  return migrating.get(c.name);
}

async function migrate(env, c) {
  if (!c.legacy) {
    migratedHere.add(c.name); // colección nueva (v2.4): no hay lista antigua que pasar
    return;
  }
  if ((await kvGet(env, `migrated:${c.name}`)) == null) {
    const raw = await kvGet(env, c.legacy);
    if (raw != null) {
      let list;
      try {
        list = JSON.parse(raw);
      } catch {
        list = null;
      }
      if (!Array.isArray(list)) throw httpError(500, MSG_BROKEN(c.legacy)); // no se toca nada hasta que alguien lo repare
      const present = new Set();
      let cursor;
      for (let page = 0; page < 5; page++) {
        const r = await kvList(env, { prefix: c.prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
        for (const k of asArray(r?.keys)) present.add(k.name);
        if (!r || r.list_complete !== false || !r.cursor) break;
        cursor = r.cursor;
      }
      const todo = list.map((x, i) => normalizeLegacy(c, x, i)).filter((it) => !present.has(keyOf(c, it.id)));
      for (const it of todo.slice(0, MIGRATE_BATCH)) await writeItem(env, c, it, expirationFor(c, it));
      if (todo.length > MIGRATE_BATCH) throw httpError(503, 'Se están pasando los datos guardados al formato nuevo; vuelve a intentarlo en un momento');
    }
    await kvPut(env, `migrated:${c.name}`, new Date().toISOString());
  }
  migratedHere.add(c.name);
}

// ---- Operaciones sobre elementos ----

async function createItem(env, c, build, body) {
  const wanted = body.id === undefined ? null : body.id; // id opcional elegido por el cliente: reintentar el mismo alta no duplica
  if (wanted !== null && (typeof wanted !== 'string' || !ITEM_ID_RE.test(wanted))) throw httpError(400, 'Id no válido');
  const item = build(wanted ?? crypto.randomUUID());
  await ensureMigrated(env, c);
  if (wanted) {
    const prev = await readItem(env, c, wanted);
    if (prev) return { item: prev, created: false };
    if ((await kvGet(env, tombOf(c, wanted))) != null) throw httpError(409, 'Ese elemento se acaba de borrar');
  }
  const countKeys = async () => asArray((await kvList(env, { prefix: c.prefix, limit: c.max + 1 }))?.keys).length;
  const before = await countKeys();
  if (before >= c.max) throw httpError(400, c.full);
  await writeItem(env, c, item, expirationFor(c, item));
  // Sin transacciones, varias altas simultáneas podrían pasar la comprobación: cerca del tope se vuelve a contar y quien sobra se
  // retira (lejos del tope no hace falta y se ahorra una operación list(), que en el plan gratuito tiene cupo diario)
  if (before >= c.max - 20 && (await countKeys()) > c.max) {
    await kvDel(env, keyOf(c, item.id));
    throw httpError(400, c.full);
  }
  return { item, created: true };
}

// `change(copia)` valida y modifica; si no cambia nada no se escribe. Al terminar se comprueba la lápida para que un borrado
// simultáneo no «resucite» el elemento (la lápida dura 2 min).
async function updateItem(env, c, id, change) {
  await ensureMigrated(env, c);
  const item = await readItem(env, c, id);
  if (!item) throw httpError(404, c.none);
  const next = { ...item };
  change(next);
  if (JSON.stringify(next) === JSON.stringify(item)) return item;
  await writeItem(env, c, next, expirationFor(c, next));
  if ((await kvGet(env, tombOf(c, id))) != null) {
    await kvDel(env, keyOf(c, id));
    throw httpError(404, c.none);
  }
  return next;
}

async function removeItem(env, c, id) {
  await ensureMigrated(env, c);
  if (!(await readItem(env, c, id))) throw httpError(404, c.none);
  await kvPut(env, tombOf(c, id), '1', { expirationTtl: 120 }); // primero la lápida, luego el borrado
  await kvDel(env, keyOf(c, id));
}

// Trabaja en tandas para no pasar de las operaciones permitidas por invocación
async function inBatches(list, size, fn) {
  for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn));
}


// ---- Pegatinas NFC con identificador opaco ----
// La pegatina solo lleva un código aleatorio (lar://s/<código>, 144 bits = 24 caracteres base64url). La orden vive aquí, una clave KV
// por pegatina (sticker:<código>, sin carreras entre pegatinas) y se ejecuta con la clave de quien la toca. Copiar o fotografiar la
// pegatina no revela dispositivos y no sirve sin una clave válida; revocar = borrar la clave. /commands y /scenes/:id/run siguen igual.
const STICKER_PREFIX = 'sticker:';
const STICKER_RE = /^[A-Za-z0-9_-]{24}$/;
const MAX_STICKERS = 100;
const SCENE_RE = /^\d+-\w+$/;
const NO_STICKER = () => httpError(404, 'Pegatina no encontrada'); // mismo error para código mal formado, inexistente o revocado

function newStickerCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(18)); // 18 bytes = 144 bits = 24 caracteres sin relleno
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

const codeTag = async (code) => (await sha256(code)).slice(0, 8); // para el log: nunca el código entero

async function createSticker(cfg, env, user, body) {
  const name = cleanName(body.name);
  const rec = { name, by: user, at: nowIso() };
  if (body.scene !== undefined) {
    if (typeof body.scene !== 'string' || !SCENE_RE.test(body.scene) || body.deviceIds !== undefined) throw httpError(400, 'Escena no válida');
    rec.scene = body.scene;
  } else {
    if (!['on', 'off', 'toggle'].includes(body.action)) throw httpError(400, 'Acción no válida');
    if (!Array.isArray(body.deviceIds) || body.deviceIds.length === 0 || body.deviceIds.length > 20) throw httpError(400, 'Lista de dispositivos no válida');
    if (!body.deviceIds.every((id) => typeof id === 'string' && ID_RE.test(id))) throw httpError(400, 'Id de dispositivo no válido');
    rec.action = body.action;
    rec.deviceIds = [...new Set(body.deviceIds)];
    await assertAllowed(cfg, env, rec.deviceIds); // no se graba una pegatina para algo que luego no se podría ejecutar
  }
  const n = asArray((await kvList(env, { prefix: STICKER_PREFIX, limit: MAX_STICKERS + 1 }))?.keys).length;
  if (n >= MAX_STICKERS) throw httpError(400, 'Hay demasiadas pegatinas; revoca alguna');
  const code = newStickerCode();
  const raw = JSON.stringify(rec);
  await kvPut(env, STICKER_PREFIX + code, raw, byteLen(raw) <= 900 ? { metadata: rec } : {});
  return { code, ...stickerView(rec) };
}

// Lo mínimo para que la app gestione sus pegatinas: nunca los ids de dispositivo
function stickerView(r) {
  return { name: r.name, kind: r.scene ? 'scene' : 'devices', ...(r.scene ? {} : { action: r.action, devices: asArray(r.deviceIds).length }), by: r.by, at: r.at };
}

async function listStickers(env) {
  const keys = [];
  let cursor;
  for (let page = 0; page < 2; page++) {
    const r = await kvList(env, { prefix: STICKER_PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) });
    keys.push(...asArray(r?.keys));
    if (!r || r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  const out = await Promise.all(
    keys.map(async (k) => {
      const code = k.name.slice(STICKER_PREFIX.length);
      if (!STICKER_RE.test(code)) return null;
      let rec = k.metadata && typeof k.metadata === 'object' ? k.metadata : null;
      if (!rec) {
        const raw = await kvGet(env, k.name);
        try { rec = raw == null ? null : JSON.parse(raw); } catch { rec = null; }
      }
      return rec && typeof rec === 'object' && typeof rec.name === 'string' ? { code, ...stickerView(rec) } : null;
    }),
  );
  return out.filter(Boolean).sort((a, b) => (String(a.at) < String(b.at) ? -1 : 1));
}

async function readSticker(env, code) {
  if (typeof code !== 'string' || !STICKER_RE.test(code)) throw NO_STICKER();
  const raw = await kvGet(env, STICKER_PREFIX + code);
  if (raw == null) throw NO_STICKER();
  let rec;
  try { rec = JSON.parse(raw); } catch { rec = null; }
  if (!rec || typeof rec !== 'object') throw httpError(500, MSG_BROKEN('pegatina'));
  return rec;
}

async function runSticker(cfg, env, user, code) {
  const rec = await readSticker(env, code);
  const tag = await codeTag(code);
  if (rec.scene) {
    await triggerScene(cfg, rec.scene);
    audit(user, 'sticker-run', { sticker: tag, name: rec.name, scene: rec.scene });
    return json({ ok: 1, failed: [] });
  }
  const { firstStatus, ...result } = await runCommands(cfg, env, { provider: 'tuya', action: rec.action, deviceIds: rec.deviceIds }); // allowlist y propiedad AL EJECUTAR
  audit(user, 'sticker-run', { sticker: tag, name: rec.name, action: rec.action, devices: rec.deviceIds, failed: result.failed.length });
  return result.ok === 0 ? json({ error: result.failed[0].error, ...result }, firstStatus) : json(result);
}

// ---- Tareas ----

const listTasks = async (env) => (await listItems(env, COLLECTIONS.task)).map((t) => (Number.isInteger(t.stars) ? t : { ...t, stars: 0 })); // tareas antiguas: 0 estrellas

function createTask(env, user, body) {
  return createItem(
    env,
    COLLECTIONS.task,
    (id) => ({ id, who: cleanWho(body.who), text: cleanText(body.text), day: cleanDay(body.day), date: cleanTaskDate(body.date), stars: cleanStars(body.stars), done: false, by: user, at: nowIso() }),
    body,
  );
}

function updateTask(env, id, body) {
  return updateItem(env, COLLECTIONS.task, id, (t) => {
    const before = { done: t.done, who: t.who, stars: t.stars ?? 0 };
    if ('done' in body) {
      if (typeof body.done !== 'boolean') throw httpError(400, 'Valor no válido');
      t.done = body.done;
    }
    if ('text' in body) t.text = cleanText(body.text);
    if ('who' in body) t.who = cleanWho(body.who);
    if ('day' in body) t.day = cleanDay(body.day);
    if ('date' in body) t.date = cleanTaskDate(body.date);
    if ('stars' in body) t.stars = cleanStars(body.stars);
    // Una tarea aprobada ya dio sus estrellas a su dueño: no se puede cambiar lo que justifica ese apunte
    if (t.approvedAt && (t.done !== before.done || t.who !== before.who || (t.stars ?? 0) !== before.stars)) {
      throw httpError(409, 'La tarea ya está aprobada; no se pueden cambiar sus estrellas, la persona ni si está hecha');
    }
  });
}

// ---- Compra ----

const listShop = (env) => listItems(env, COLLECTIONS.shop);

// Producto fijo (once = false) o puntual (once = true: desaparece al comprar)
function addShopItem(env, body) {
  return createItem(
    env,
    COLLECTIONS.shop,
    (id) => ({ id, name: cleanName(body.name), low: body.low === true, once: body.once === true, at: nowIso() }),
    body,
  );
}

function patchShopItem(env, id, body) {
  return updateItem(env, COLLECTIONS.shop, id, (it) => {
    if ('low' in body) {
      if (typeof body.low !== 'boolean') throw httpError(400, 'Valor no válido');
      it.low = body.low;
    }
    if ('name' in body) it.name = cleanName(body.name);
  });
}

// "Ya la he hecho": los fijos marcados se desmarcan y los puntuales marcados se borran (los no marcados no se tocan).
// Cada elemento es una operación independiente e idempotente: repetirla (o que falle a medias) es seguro.
async function shopBought(env) {
  const c = COLLECTIONS.shop;
  const low = (await listShop(env)).filter((x) => x.low);
  await inBatches(low, 10, async (it) => {
    try {
      if (it.once) await removeItem(env, c, it.id);
      else await updateItem(env, c, it.id, (x) => { x.low = false; });
    } catch (e) {
      if (e?.status !== 404) throw e; // otro usuario lo borró a la vez: ya está
    }
  });
}

// ---- Citas ----

const listEvents = (env) => listItems(env, COLLECTIONS.event);

function addEvent(env, user, body) {
  return createItem(
    env,
    COLLECTIONS.event,
    (id) => {
      if (!validDate(body.date)) throw httpError(400, 'Fecha no válida (AAAA-MM-DD)');
      const time = body.time == null || body.time === '' ? null : body.time; // el campo vacío de un formulario = sin hora
      if (time !== null && !(typeof time === 'string' && TIME_RE.test(time))) throw httpError(400, 'Hora no válida (HH:MM)');
      const kind = cleanKind(body.kind);
      const repeat = kind === 'birthday' ? 'yearly' : cleanRepeat(body.repeat); // un cumpleaños se repite cada año
      return { id, title: cleanName(body.title, 100), date: body.date, time: kind === 'birthday' ? null : time, repeat, kind, by: user, at: nowIso() };
    },
    body,
  );
}

const deleteEvent = (env, id) => removeItem(env, COLLECTIONS.event, id);

const REPEATS = ['none', 'weekly', 'monthly', 'yearly'];
const KINDS = ['event', 'birthday', 'maintenance']; // maintenance = revisión (caldera, ITV…): sale como «Revisión: …» en los avisos
function cleanRepeat(v) {
  if (v == null || v === '') return 'none';
  if (!REPEATS.includes(v)) throw httpError(400, 'Repetición no válida');
  return v;
}
function cleanKind(v) {
  if (v == null || v === '') return 'event';
  if (!KINDS.includes(v)) throw httpError(400, 'Tipo de cita no válido');
  return v;
}
function cleanTaskDate(v) {
  if (v == null || v === '') return null;
  if (!validDate(v)) throw httpError(400, 'Fecha no válida (AAAA-MM-DD)');
  return v;
}
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// ¿La cita (o su repetición) cae en esa fecha? Un día 31 mensual cae el último día de los meses cortos; el 29-feb anual, el 28 en años no bisiestos.
function occursOn(e, date) {
  if (!validDate(e.date) || !validDate(date) || date < e.date) return false;
  const rep = e.repeat ?? 'none';
  if (rep === 'none') return date === e.date;
  if (rep === 'weekly') return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${e.date}T12:00:00Z`)) / 86400000) % 7 === 0;
  const [y, m, d] = date.split('-').map(Number);
  const [, m0, d0] = e.date.split('-').map(Number);
  if (rep === 'monthly') return d === Math.min(d0, daysInMonth(y, m));
  if (rep === 'yearly') return m === m0 && d === Math.min(d0, daysInMonth(y, m));
  return false;
}

// ---- v2.4: utilidades de validación y documentos ----

// Rechaza campos desconocidos sin reflejar lo que mandó el cliente
function exact(obj, allowed) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw httpError(400, 'Cuerpo no válido');
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw httpError(400, 'Hay campos que no se admiten');
}
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const arrayOf = (v, max, msg) => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw httpError(400, 'Lista no válida');
  if (v.length > max) throw httpError(400, msg);
  return v;
};

// Texto que puede ir vacío (una sola línea, sin enlaces). `digits:false` desactiva el rechazo de números largos.
function optText(v, max, what, digits = false) {
  if (typeof v !== 'string') throw httpError(400, `${what} no válido`);
  const t = flatten(v);
  if ([...t].length > max) throw httpError(400, `${what} no puede pasar de ${max} caracteres`);
  if (looksLikeLink(t)) throw httpError(400, 'No se permiten enlaces ni direcciones de correo en el texto');
  if (digits && tooManyDigits(t)) throw httpError(400, 'No escribas números de póliza, documentos ni teléfonos en este campo');
  return t;
}

const KID_RE = /^[\p{L}][\p{L}\p{M}'’ -]{0,29}$/u;
const kidKey = (w) => String(w).normalize('NFC').toLocaleLowerCase('es');
// Menores: solo nombre de pila o apodo (letras)
function cleanKid(v) {
  const t = cleanString(v, 30, 'Nombre no válido', 'El nombre');
  if (!KID_RE.test(t)) throw httpError(400, 'Usa solo un nombre de pila o apodo (letras)');
  return t;
}
// Mismas reglas del nombre de un niño en la API y en las copias (el nombre reservado «tomorrow»/«today» chocaría con rutas)
function cleanKidName(v) {
  const who = cleanKid(v);
  if (['tomorrow', 'today'].includes(kidKey(who))) throw httpError(400, 'Ese nombre no está permitido');
  return who;
}
function pathKid(raw) {
  let s;
  try {
    s = decodeURIComponent(raw);
  } catch {
    throw httpError(400, 'Nombre no válido');
  }
  return cleanKidName(s);
}

async function getDoc(env, key) {
  const raw = await kvGet(env, key);
  if (raw == null) return null;
  try {
    const v = JSON.parse(raw);
    if (isObj(v)) return v;
  } catch {
    /* cae abajo */
  }
  throw httpError(500, MSG_BROKEN(key));
}
const putDoc = (env, key, obj, opts) => kvPut(env, key, JSON.stringify(obj), opts);

// Elementos pequeños en una clave cada uno (un niño = una clave): sin carreras entre niños
async function listKeyed(env, prefix, max = 50) {
  const keys = asArray((await kvList(env, { prefix, limit: max + 1 }))?.keys);
  const out = await Promise.all(
    keys.map(async (k) => {
      const raw = await kvGet(env, k.name);
      try {
        const v = raw == null ? null : JSON.parse(raw);
        return isObj(v) && typeof v.who === 'string' ? v : null;
      } catch {
        console.error('Elemento dañado ignorado (' + prefix + '…)'); // sin el nombre del niño
        return null;
      }
    }),
  );
  return out.filter(Boolean).sort((a, b) => kidKey(a.who).localeCompare(kidKey(b.who), 'es'));
}

const MAX_KIDS = 8;
const DAYKEYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const SCHOOL_DAYS = DAYKEYS.slice(0, 5);
const dayKey = (date) => DAYKEYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];

// ---- Estrellas y premios ----
// Libro de puntos: una clave por movimiento (led:<id>). Ganar usa una clave determinista por tarea (led:e-<tareaId>): aprobar dos veces o
// a la vez escribe SIEMPRE la misma clave, así que una tarea nunca puntúa dos veces. Canjear usa una clave aleatoria (led:r-<uuid>).
// El saldo NO se guarda: se recalcula repitiendo los movimientos ordenados por (fecha, id) y un canje que dejaría el saldo por debajo
// de cero se IGNORA de forma determinista. Así el saldo mostrado nunca es negativo, aunque KV (sin transacciones) deje entrar dos
// canjes a la vez; quien canjea vuelve a leer tras escribir y, si su canje ha quedado ignorado, lo retira y recibe 400.
// Límite de KV: con consistencia eventual entre centros de datos (~60 s) dos canjes desde sitios distintos pueden no verse el uno al otro;
// el saldo seguirá siendo no negativo (uno de los dos canjes se ignora), pero a quien lo pidió se le habrá dicho «ok».
// Limpieza: al pasar de LEDGER_COMPACT_AT movimientos, los de más de 24 h se pliegan en ledger-base:v1 y se borran (40 por llamada).
const LEDGER_PREFIX = 'led:';
const LEDGER_BASE = 'ledger-base:v1';
const LEDGER_MAX = 500;
const LEDGER_COMPACT_AT = 200;
const LEDGER_ID_RE = /^[er]-[\w-]{1,40}$/;

const asEntry = (e) => (isObj(e) && typeof e.id === 'string' && LEDGER_ID_RE.test(e.id) && (e.kind === 'earn' || e.kind === 'spend') && Number.isInteger(e.n) && typeof e.who === 'string' && typeof e.at === 'string' ? e : null);

async function readLedger(env) {
  const keys = [];
  let cursor;
  for (let page = 0; page < 2; page++) {
    const r = await kvList(env, { prefix: LEDGER_PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) });
    keys.push(...asArray(r?.keys));
    if (!r || r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  const [base, entries] = await Promise.all([
    getDoc(env, LEDGER_BASE),
    Promise.all(
      keys.map(async (k) => {
        if (asEntry(k.metadata)) return k.metadata;
        const raw = await kvGet(env, k.name);
        try {
          return raw == null ? null : asEntry(JSON.parse(raw));
        } catch {
          return null;
        }
      }),
    ),
  ]);
  return { base, entries: entries.filter(Boolean) };
}

// Repite los movimientos: devuelve saldos por persona y cuáles canjes valen
function computeBalances({ base, entries }) {
  const bal = new Map(); // clave de persona -> { who, n }
  for (const b of asArray(base?.bal)) if (isObj(b) && typeof b.k === 'string') bal.set(b.k, { who: String(b.who ?? b.k), n: Number(b.n) || 0 });
  const upTo = typeof base?.upTo === 'string' ? base.upTo : '';
  const live = entries.filter((e) => e.at > upTo).sort(byAt);
  const valid = new Map();
  for (const e of live) {
    const k = kidKey(e.who);
    const cur = bal.get(k) ?? { who: e.who, n: 0 };
    if (e.kind === 'earn') {
      cur.n += e.n;
      valid.set(e.id, true);
    } else if (cur.n >= e.n) {
      cur.n -= e.n;
      valid.set(e.id, true);
    } else valid.set(e.id, false); // saldo insuficiente en el orden real: no cuenta
    cur.who = e.who;
    bal.set(k, cur);
  }
  return { bal, valid, live };
}

const putLedger = (env, entry) => kvPut(env, LEDGER_PREFIX + entry.id, JSON.stringify(entry), { metadata: entry });

async function compactIfNeeded(env, L) {
  if (L.entries.length < LEDGER_COMPACT_AT) return L;
  const hour = 3600_000;
  const cutoff = new Date(Math.floor((Date.now() - DAY * 1000) / hour) * hour).toISOString(); // a la hora en punto: dos limpiezas simultáneas escriben lo mismo
  const old = L.entries.filter((e) => e.at <= cutoff);
  if (!old.length) return L;
  const prevUpTo = typeof L.base?.upTo === 'string' ? L.base.upTo : '';
  const { bal } = computeBalances({ base: L.base, entries: old.filter((e) => e.at > prevUpTo) });
  const base = { upTo: cutoff > prevUpTo ? cutoff : prevUpTo, bal: [...bal].map(([k, v]) => ({ k, who: v.who, n: v.n })) };
  await putDoc(env, LEDGER_BASE, base);
  const drop = old.sort(byAt).slice(0, 40); // trozos por el límite de operaciones; el resto queda ignorado (at <= upTo) y se borra la próxima vez
  await inBatches(drop, 10, (e) => kvDel(env, LEDGER_PREFIX + e.id));
  const gone = new Set(drop.map((e) => e.id));
  return { base, entries: L.entries.filter((e) => !gone.has(e.id)) };
}

const cleanStars = (v) => {
  if (v === undefined || v === null) return 0;
  if (!Number.isInteger(v) || v < 0 || v > 5) throw httpError(400, 'Las estrellas deben ser un número entero de 0 a 5');
  return v;
};

async function approveTask(env, user, id) {
  const c = COLLECTIONS.task;
  await ensureMigrated(env, c);
  const task = await readItem(env, c, id);
  if (!task) throw httpError(404, c.none);
  if (task.done !== true) throw httpError(409, 'La tarea aún no está hecha');
  const stars = Number.isInteger(task.stars) ? task.stars : 0;
  if (stars < 1) throw httpError(400, 'Esta tarea no da estrellas');
  let L = await readLedger(env);
  let awarded = false;
  let result = task;
  if (!task.approvedAt) {
    // Contra la autopuntuación (crear, hacer, aprobar y borrar en bucle): tope de aprobaciones por persona y día y de estrellas por niño y día
    quota(user, 'approve', 60, 86400, 'Demasiadas aprobaciones hoy; sigue mañana');
    L = await compactIfNeeded(env, L);
    const eid = `e-${task.id}`;
    if (!L.entries.some((e) => e.id === eid)) {
      if (L.entries.length >= LEDGER_MAX) throw httpError(400, 'Hay demasiados movimientos de estrellas; inténtalo más tarde');
      const dayMax = Number(env.STARS_DAILY_MAX) || 40;
      const today = madridNow().date;
      const given = L.entries.filter((e) => e.kind === 'earn' && kidKey(e.who) === kidKey(task.who) && madridNow(new Date(e.at)).date === today).reduce((n, e) => n + e.n, 0);
      if (given + stars > dayMax) throw httpError(400, `Se ha llegado al máximo de estrellas por persona y día (${dayMax}); sigue mañana`);
      const entry = { id: eid, kind: 'earn', who: task.who, n: stars, at: nowIso(), by: user, label: [...task.text].slice(0, 40).join('') };
      await putLedger(env, entry);
      L = { ...L, entries: [...L.entries, entry] };
      awarded = true;
    }
    result = await updateItem(env, c, id, (t) => {
      if (!t.approvedAt) {
        t.approvedBy = user;
        t.approvedAt = nowIso();
      }
    });
  }
  const balance = computeBalances(L).bal.get(kidKey(task.who))?.n ?? 0;
  return { task: result, awarded, who: task.who, stars, balance };
}

async function starsView(env) {
  const L = await readLedger(env);
  const { bal, valid, live } = computeBalances(L);
  const balances = Object.fromEntries([...bal.values()].map((v) => [v.who, v.n]));
  const recent = live
    .filter((e) => valid.get(e.id))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, 20)
    .map((e) => ({ at: e.at, who: e.who, n: e.kind === 'earn' ? e.n : -e.n, label: e.label ?? '' }));
  return { balances, prizes: await listItems(env, COLLECTIONS.prize), recent };
}

function createPrize(env, user, body) {
  exact(body, ['name', 'cost', 'id']);
  return createItem(
    env,
    COLLECTIONS.prize,
    (id) => {
      if (!Number.isInteger(body.cost) || body.cost < 1 || body.cost > 200) throw httpError(400, 'El coste debe ser un número entero de 1 a 200');
      return { id, name: cleanName(body.name, 40), cost: body.cost, by: user, at: nowIso() };
    },
    body,
  );
}

async function redeemPrize(env, user, prizeId, body) {
  exact(body, ['who']);
  const prize = await readItem(env, COLLECTIONS.prize, prizeId);
  if (!prize) throw httpError(404, COLLECTIONS.prize.none);
  const who = cleanWho(body.who);
  const k = kidKey(who);
  let L = await compactIfNeeded(env, await readLedger(env));
  const have = computeBalances(L).bal.get(k)?.n ?? 0;
  if (have < prize.cost) throw httpError(400, `No hay estrellas suficientes (tiene ${have}, cuesta ${prize.cost})`);
  if (L.entries.length >= LEDGER_MAX) throw httpError(400, 'Hay demasiados movimientos de estrellas; inténtalo más tarde');
  const entry = { id: `r-${crypto.randomUUID()}`, kind: 'spend', who: computeBalances(L).bal.get(k)?.who ?? who, n: prize.cost, at: nowIso(), by: user, label: prize.name };
  await putLedger(env, entry);
  // Comprobación atómica «lo más posible»: se vuelve a leer y, si por una petición simultánea el canje ha quedado ignorado, se retira
  let after = computeBalances(await readLedger(env));
  // Segunda comprobación tras una pausa: un canje lento (con fecha anterior) pudo escribirse mientras tanto y dejar este sin saldo
  const settle = env.REDEEM_SETTLE_MS === undefined ? 500 : Number(env.REDEEM_SETTLE_MS) || 0;
  if (after.valid.get(entry.id) === true && settle > 0) {
    await new Promise((r) => setTimeout(r, settle));
    after = computeBalances(await readLedger(env));
  }
  if (after.valid.get(entry.id) !== true) {
    await kvDel(env, LEDGER_PREFIX + entry.id);
    throw httpError(400, `No hay estrellas suficientes (tiene ${after.bal.get(k)?.n ?? 0}, cuesta ${prize.cost})`);
  }
  return { ok: true, who: entry.who, prize: { id: prize.id, name: prize.name, cost: prize.cost }, balance: after.bal.get(k)?.n ?? 0 };
}

// ---- Ficha de emergencia ----
const EMERGENCY_KEY = 'emergency:v1';
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function cleanPhone(v) {
  if (typeof v !== 'string') throw httpError(400, 'Teléfono no válido');
  const t = flatten(v);
  const digits = t.replace(/\D/g, '').length;
  if (t === '' ) return '';
  if (t.length > 20 || !/^\+?[\d\s().-]+$/.test(t) || digits < 3 || digits > 15) throw httpError(400, 'Teléfono no válido (3 a 15 cifras)');
  return t;
}
function cleanBlood(v) {
  if (typeof v !== 'string') throw httpError(400, 'Grupo sanguíneo no válido');
  const t = flatten(v).toUpperCase().replace(/^0/, 'O');
  if (t !== '' && !BLOOD.includes(t)) throw httpError(400, 'Grupo sanguíneo no válido');
  return t;
}
// Un campo es { value, share }; share por defecto false (privado)
function field(f, kind, max, what, { required = false } = {}) {
  const raw = f === undefined ? { value: '' } : f;
  if (!isObj(raw)) throw httpError(400, `${what} no válido`);
  exact(raw, ['value', 'share']);
  if (raw.share !== undefined && typeof raw.share !== 'boolean') throw httpError(400, `${what} no válido`);
  let value;
  if (kind === 'phone') value = cleanPhone(raw.value ?? '');
  else if (kind === 'blood') value = cleanBlood(raw.value ?? '');
  else if (kind === 'kid') value = raw.value === '' ? '' : cleanKid(raw.value);
  else value = optText(raw.value ?? '', max, what, true);
  if (required && value === '') throw httpError(400, `${what}: falta rellenarlo`);
  return { value, share: raw.share === true };
}

function cleanEmergency(b) {
  exact(b, ['people', 'contacts', 'doctors', 'insurance', 'notes']);
  const people = arrayOf(b.people, 8, 'Máximo 8 personas en la ficha').map((p) => {
    if (!isObj(p)) throw httpError(400, 'Persona no válida');
    exact(p, ['name', 'allergies', 'medication', 'blood']);
    return {
      name: field(p.name, 'kid', 30, 'El nombre', { required: true }),
      allergies: field(p.allergies, 'text', 120, 'Las alergias'),
      medication: field(p.medication, 'text', 120, 'La medicación'),
      blood: field(p.blood, 'blood', 3, 'El grupo sanguíneo'),
    };
  });
  const contact = (c, what) => {
    if (!isObj(c)) throw httpError(400, `${what} no válido`);
    exact(c, ['name', 'phone']);
    return { name: field(c.name, 'text', 40, 'El nombre', { required: true }), phone: field(c.phone, 'phone', 20, 'El teléfono', { required: true }) };
  };
  const contacts = arrayOf(b.contacts, 6, 'Máximo 6 contactos en la ficha').map((c) => contact(c, 'Contacto'));
  const doctors = arrayOf(b.doctors, 4, 'Máximo 4 médicos o centros en la ficha').map((c) => contact(c, 'Médico'));
  const ins = b.insurance === undefined ? {} : b.insurance;
  exact(ins, ['company', 'paperLocation']);
  const insurance = { company: field(ins.company, 'text', 60, 'La compañía'), paperLocation: field(ins.paperLocation, 'text', 80, 'El lugar del papel') };
  return { people, contacts, doctors, insurance, notes: field(b.notes, 'text', 300, 'Las notas') };
}

const emptyEmergency = () => ({
  people: [], contacts: [], doctors: [], insurance: { company: { value: '', share: false }, paperLocation: { value: '', share: false } }, notes: { value: '', share: false }, updatedAt: null, updatedBy: null,
});
const guestOn = (env) => String(env.EMERGENCY_GUEST ?? '').trim().toLowerCase() === 'on';

// ---- Enlace de invitado de emergencia (opcional, EMERGENCY_GUEST=on) ----
// Token opaco de 144 bits (como las pegatinas). En KV solo queda su huella sha256 (eg:<hash>), con TTL real (expirationTtl) y la hora de
// caducidad también dentro del registro (KV puede tardar en borrar). Máximo 3 activos. La página pública no necesita clave.
const GUEST_PREFIX = 'eg:';
const MAX_GUESTS = 3;
const hashToken = (t) => sha256(`guest:${t}`);

async function activeGuests(env) {
  const r = await kvList(env, { prefix: GUEST_PREFIX, limit: 50 });
  return asArray(r?.keys)
    .map((k) => ({ hash: k.name.slice(GUEST_PREFIX.length), ...(isObj(k.metadata) ? k.metadata : {}) }))
    .filter((g) => /^[0-9a-f]{64}$/.test(g.hash) && Number(g.exp) > Date.now());
}
const guestView = (g) => ({ id: g.hash.slice(0, 12), createdAt: g.at, expiresAt: new Date(g.exp).toISOString(), by: g.by });

async function createGuestLink(env, user, request, body) {
  exact(body, ['hours']);
  if (!guestOn(env)) throw httpError(403, 'El enlace de invitado de emergencia está desactivado');
  if (!Number.isInteger(body.hours) || body.hours < 1 || body.hours > 48) throw httpError(400, 'Las horas deben ser un número entero de 1 a 48');
  if ((await activeGuests(env)).length >= MAX_GUESTS) throw httpError(409, `Ya hay ${MAX_GUESTS} enlaces activos; revoca alguno`);
  const token = newStickerCode();
  const hash = await hashToken(token);
  const now = Date.now();
  const rec = { by: user, at: new Date(now).toISOString(), exp: now + body.hours * 3600_000 };
  await kvPut(env, GUEST_PREFIX + hash, JSON.stringify(rec), { metadata: rec, expirationTtl: body.hours * 3600 });
  if ((await activeGuests(env)).length > MAX_GUESTS) {
    await kvDel(env, GUEST_PREFIX + hash); // altas simultáneas: sobra, se retira
    throw httpError(409, `Ya hay ${MAX_GUESTS} enlaces activos; revoca alguno`);
  }
  const path = `/g/${token}`;
  return { token, path, url: new URL(path, request.url).href, hours: body.hours, ...guestView({ hash, ...rec }) };
}

async function revokeGuestLink(env, x) {
  let hash = null;
  if (STICKER_RE.test(x)) hash = await hashToken(x);
  else if (/^[0-9a-f]{12}$/.test(x)) {
    const r = await kvList(env, { prefix: GUEST_PREFIX + x, limit: 2 });
    hash = asArray(r?.keys)[0]?.name.slice(GUEST_PREFIX.length) ?? null;
  }
  if (!hash || (await kvGet(env, GUEST_PREFIX + hash)) == null) throw httpError(404, 'Enlace no encontrado');
  await kvDel(env, GUEST_PREFIX + hash);
  return hash.slice(0, 12);
}

const esc = (s) => String(s).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[c]);
const GUEST_CSS = 'body{font:17px/1.4 system-ui,sans-serif;margin:0;padding:16px;background:#fff;color:#111}main{max-width:36rem;margin:0 auto}h1{font-size:1.4rem}h2{font-size:1.1rem;margin:1.2rem 0 .3rem}dl{margin:0}dt{font-weight:600;margin-top:.5rem}dd{margin:0}a{color:#0645ad}p.s{color:#555;font-size:.85rem;margin-top:1.5rem}';
let guestStyleHash;
async function guestHash() {
  guestStyleHash ??= btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(GUEST_CSS)))));
  return guestStyleHash;
}
const GUEST_HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'no-store' };
const GUEST_404 = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>No disponible</title></head><body><p>Enlace no válido o caducado.</p></body></html>';
const guestNotFound = () => new Response(GUEST_404, { status: 404, headers: GUEST_HEADERS });

function whenMadrid(ms) {
  try {
    return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

// Solo lo marcado share:true, todo escapado; sin scripts, formularios ni recursos externos
function guestHtml(doc, exp, styleHash) {
  const shown = (f) => (isObj(f) && f.share === true && typeof f.value === 'string' && f.value !== '' ? f.value : null);
  const row = (label, f) => (shown(f) !== null ? `<dt>${esc(label)}</dt><dd>${esc(shown(f))}</dd>` : '');
  const tel = (v) => `<a href="tel:${esc(v.replace(/[^\d+]/g, ''))}">${esc(v)}</a>`;
  let body = '';
  asArray(doc?.people).forEach((p, i) => {
    const rows = row('Alergias', p.allergies) + row('Medicación', p.medication) + row('Grupo sanguíneo', p.blood);
    if (rows || shown(p.name) !== null) body += `<section><h2>${esc(shown(p.name) ?? `Persona ${i + 1}`)}</h2><dl>${rows}</dl></section>`;
  });
  const people = (title, list) => {
    const items = asArray(list)
      .map((c) => {
        const n = shown(c.name);
        const t = shown(c.phone);
        return n === null && t === null ? '' : `<li>${n !== null ? esc(n) : 'Contacto'}${t !== null ? `: ${tel(t)}` : ''}</li>`;
      })
      .join('');
    return items ? `<section><h2>${esc(title)}</h2><ul>${items}</ul></section>` : '';
  };
  body += people('Contactos', doc?.contacts) + people('Pediatra / centro de salud', doc?.doctors);
  const ins = row('Compañía', doc?.insurance?.company) + row('Dónde está el papel', doc?.insurance?.paperLocation);
  if (ins) body += `<section><h2>Seguro</h2><dl>${ins}</dl></section>`;
  if (shown(doc?.notes) !== null) body += `<section><h2>Notas</h2><p>${esc(shown(doc.notes))}</p></section>`;
  if (!body) body = '<p>No hay datos compartidos.</p>';
  return (
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Ficha de emergencia</title>' +
    `<style>${GUEST_CSS}</style></head><body><main><h1>Ficha de emergencia</h1>${body}` +
    `<p class="s">Enlace temporal de solo lectura. Válido hasta ${esc(whenMadrid(exp))}.</p></main></body></html>`
  );
}

const guestHits = new Map(); // ip -> visitas
const guestMiss = new Map(); // ip -> fallos
const guestGlobal = new Map(); // '*' -> consultas a KV por minuto en esta instancia
const GUEST_GLOBAL_PER_MIN = 150; // tope total (todas las IP): una rotación de IP no puede agotar las lecturas diarias de KV
const GUEST_MAX_HITS = 12;
const GUEST_MAX_MISS = 5;

// Ruta pública: NO usa la clave de la app. Límite por IP muy estricto, mismo 404 para todo lo que no sea un enlace vivo, auditoría sin IP completa.
async function guestPage(request, env, token) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const ipTag = (await sha256(ip + (env.LOG_SALT ?? ''))).slice(0, 10);
  if (peek(guestMiss, ip) >= GUEST_MAX_MISS || bump(guestHits, ip, 10 * 60 * 1000) > GUEST_MAX_HITS) {
    audit('guest', 'limit', { ip: ipTag });
    return new Response('<!doctype html><meta charset="utf-8"><title>Espera</title><p>Demasiados intentos; espera unos minutos.</p>', { status: 429, headers: { ...GUEST_HEADERS, 'Retry-After': '600' } });
  }
  const miss = () => {
    bump(guestMiss, ip, 10 * 60 * 1000);
    audit('guest', 'miss', { ip: ipTag });
    return guestNotFound();
  };
  if (request.method !== 'GET' || !guestOn(env) || !STICKER_RE.test(token)) return miss();
  // Antes de leer KV: binding opcional RL_GUEST y tope global en memoria (el token ya tiene el formato correcto)
  const limited = (env.RL_GUEST && !(await env.RL_GUEST.limit({ key: ip }).then((r) => r.success, () => true))) || bump(guestGlobal, '*', 60_000) > GUEST_GLOBAL_PER_MIN;
  if (limited) {
    audit('guest', 'limit', { ip: ipTag });
    return new Response('<!doctype html><meta charset="utf-8"><title>Espera</title><p>Demasiados intentos; espera unos minutos.</p>', { status: 429, headers: { ...GUEST_HEADERS, 'Retry-After': '60' } });
  }
  const hash = await hashToken(token);
  const raw = await kvGet(env, GUEST_PREFIX + hash);
  let rec = null;
  try {
    rec = raw == null ? null : JSON.parse(raw);
  } catch {
    rec = null;
  }
  if (!isObj(rec) || !(Number(rec.exp) > Date.now())) return miss();
  const doc = (await getDoc(env, EMERGENCY_KEY)) ?? emptyEmergency();
  audit('guest', 'emergency-view', { link: hash.slice(0, 12), ip: ipTag });
  const h = await guestHash();
  return new Response(guestHtml(doc, Number(rec.exp), h), {
    status: 200,
    headers: { ...GUEST_HEADERS, 'Content-Security-Policy': `default-src 'none'; style-src 'sha256-${h}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` },
  });
}

// ---- Bloqueo de claves ----
async function setBlocked(env, keys, caller, callerHash, target, on) {
  if (typeof target !== 'string' || !target) throw httpError(400, 'Falta indicar la persona');
  const t = keys.find((k) => k.user === target);
  if (!t) throw httpError(404, 'Esa persona no existe');
  if (target === caller) throw httpError(400, 'No puedes bloquear tu propia clave');
  const hash = await sha256(t.key);
  if (!on) {
    await kvDel(env, `revoked:${hash}`);
    revokedCache.set(hash, { revoked: false, exp: Date.now() + REVOKE_CACHE_MS });
    return;
  }
  // Quien bloquea no puede estar ya bloqueado (lectura fresca, sin la caché de 30 s: otra instancia pudo bloquearle hace un momento)
  if ((await kvGet(env, `revoked:${callerHash}`)) != null) throw httpError(401, 'Clave de acceso incorrecta');
  const rec = { by: caller, at: new Date().toISOString() };
  await kvPut(env, `revoked:${hash}`, JSON.stringify(rec), { metadata: rec, expirationTtl: REVOKE_TTL });
  // Verificación posterior (dos bloqueos cruzados simultáneos): nunca puede quedar toda la casa sin una clave utilizable
  const revoked = new Set(asArray((await kvList(env, { prefix: 'revoked:', limit: 100 }))?.keys).map((k) => k.name.slice('revoked:'.length)));
  const all = await Promise.all(keys.map((k) => sha256(k.key)));
  if (all.every((h) => revoked.has(h)) || revoked.has(callerHash)) {
    await kvDel(env, `revoked:${hash}`);
    revokedCache.delete(hash);
    throw httpError(409, 'No se puede bloquear: se quedaría sin acceso toda la casa');
  }
  revokedCache.set(hash, { revoked: true, exp: Date.now() + REVOKE_CACHE_MS }); // en esta instancia, efecto inmediato
  // Los enlaces de invitado creados por la persona bloqueada dejan de valer (un móvil perdido no debe dejar enlaces vivos)
  for (const k of asArray((await kvList(env, { prefix: GUEST_PREFIX, limit: 50 }))?.keys)) if (isObj(k.metadata) && k.metadata.by === target) await kvDel(env, k.name);
}

async function listBlocked(env, keys) {
  const r = await kvList(env, { prefix: 'revoked:', limit: 100 });
  const found = new Map(asArray(r?.keys).map((k) => [k.name.slice('revoked:'.length), isObj(k.metadata) ? k.metadata : {}]));
  const out = [];
  for (const k of keys) {
    const m = found.get(await sha256(k.key)); // solo cuentan las claves que siguen vigentes (una clave cambiada en Cloudflare ya no está bloqueada)
    if (m) out.push({ user: k.user, by: m.by ?? null, at: m.at ?? null });
  }
  return out;
}

// ---- Horario del cole, rutinas, comidas y modo vacaciones ----
const SCHOOL_PREFIX = 'school:kid:';
const ROUTINE_PREFIX = 'routine:kid:';
const MEALS_KEY = 'meals:v1';
const MODE_KEY = 'mode:v1';

function cleanList(v, max, len, what, tooMany) {
  return arrayOf(v, max, tooMany).map((x) => cleanString(x, len, `${what} no válido`, what));
}

function cleanSchoolDays(days) {
  const d = days === undefined ? {} : days;
  exact(d, SCHOOL_DAYS);
  return Object.fromEntries(
    SCHOOL_DAYS.map((name) => {
      const v = d[name] === undefined ? {} : d[name];
      exact(v, ['subjects', 'gear']);
      return [name, { subjects: cleanList(v.subjects, 10, 30, 'La asignatura', 'Máximo 10 asignaturas por día'), gear: cleanList(v.gear, 10, 40, 'El material', 'Máximo 10 cosas de material por día') }];
    }),
  );
}

async function putKid(env, prefix, who, body, build, noun) {
  const key = prefix + kidKey(who);
  const existing = await kvGet(env, key);
  if (existing == null && asArray((await kvList(env, { prefix, limit: MAX_KIDS + 1 }))?.keys).length >= MAX_KIDS) throw httpError(400, `Ya hay ${MAX_KIDS} niños en ${noun}`);
  const kid = { who, ...build(body), at: new Date().toISOString() };
  await kvPut(env, key, JSON.stringify(kid));
  if (existing == null && asArray((await kvList(env, { prefix, limit: MAX_KIDS + 2 }))?.keys).length > MAX_KIDS) {
    await kvDel(env, key); // altas simultáneas: sobra
    throw httpError(400, `Ya hay ${MAX_KIDS} niños en ${noun}`);
  }
  return kid;
}
async function delKid(env, prefix, who) {
  const key = prefix + kidKey(who);
  if ((await kvGet(env, key)) == null) throw httpError(404, 'Niño no encontrado');
  await kvDel(env, key);
}

const kidSchool = (k) => ({ who: k.who, days: Object.fromEntries(SCHOOL_DAYS.map((d) => [d, { subjects: asArray(k.days?.[d]?.subjects), gear: asArray(k.days?.[d]?.gear) }])) });
const putSchoolKid = (env, who, body) => {
  exact(body, ['days']);
  return putKid(env, SCHOOL_PREFIX, who, body, (b) => ({ days: cleanSchoolDays(b.days) }), 'el horario');
};

async function getMode(env) {
  const d = await getDoc(env, MODE_KEY);
  return d && (d.vacation === null || isObj(d.vacation)) ? d : { vacation: null };
}
const inVacation = (mode, date) => isObj(mode?.vacation) && mode.vacation.from <= date && date <= mode.vacation.to;

function cleanVacation(v) {
  if (v === null) return null;
  exact(v, ['from', 'to']);
  if (!validDate(v.from) || !validDate(v.to)) throw httpError(400, 'Fecha no válida (AAAA-MM-DD)');
  if (v.to < v.from) throw httpError(400, 'La fecha final no puede ser anterior a la inicial');
  if ((Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86400000 + 1 > 120) throw httpError(400, 'El periodo de vacaciones no puede pasar de 120 días');
  return { from: v.from, to: v.to };
}

// Lo que toca mañana en el cole (lectivo = lunes a viernes y sin modo vacaciones)
async function schoolTomorrow(env, now = new Date()) {
  const date = addDays(madridNow(now).date, 1);
  const weekday = dayKey(date);
  const out = { date, weekday, schoolDay: false, vacation: false, kids: [] };
  if (!SCHOOL_DAYS.includes(weekday)) return out;
  out.vacation = inVacation(await getMode(env), date);
  if (out.vacation) return out;
  out.schoolDay = true;
  out.kids = (await listKeyed(env, SCHOOL_PREFIX))
    .map((k) => ({ who: k.who, ...kidSchool(k).days[weekday] }))
    .filter((k) => k.subjects.length || k.gear.length);
  return out;
}

function cleanRoutine(b) {
  exact(b, ['morning', 'evening', 'leaveAt']);
  const steps = (v, pre) => cleanList(v, 12, 40, 'El paso', 'Máximo 12 pasos').map((text, i) => ({ id: `${pre}${i + 1}`, text }));
  const leaveAt = b.leaveAt === undefined || b.leaveAt === null || b.leaveAt === '' ? null : b.leaveAt;
  if (leaveAt !== null && !(typeof leaveAt === 'string' && TIME_RE.test(leaveAt))) throw httpError(400, 'Hora no válida (HH:MM)');
  return { morning: steps(b.morning, 'm'), evening: steps(b.evening, 'e'), leaveAt };
}
const kidRoutine = (k) => ({ who: k.who, morning: asArray(k.morning), evening: asArray(k.evening), leaveAt: k.leaveAt ?? null });
const ROUTINE_TTL = 2 * DAY_S;

async function checkRoutine(env, who, body) {
  exact(body, ['id', 'done']);
  if (typeof body.id !== 'string' || !/^[me]\d{1,2}$/.test(body.id) || typeof body.done !== 'boolean') throw httpError(400, 'Paso no válido');
  const raw = await kvGet(env, ROUTINE_PREFIX + kidKey(who));
  let kid = null;
  try {
    kid = raw == null ? null : JSON.parse(raw);
  } catch {
    throw httpError(500, MSG_BROKEN('rutina')); // sin volcar el dato al log
  }
  if (!kid || ![...asArray(kid.morning), ...asArray(kid.evening)].some((s) => s.id === body.id)) throw httpError(404, 'Paso no encontrado');
  const key = `rc:${madridNow().date}:${kidKey(who)}:${body.id}`;
  if (body.done) await kvPut(env, key, '1', { expirationTtl: ROUTINE_TTL });
  else await kvDel(env, key);
}

async function routinesToday(env) {
  const date = madridNow().date;
  const [kids, r] = await Promise.all([listKeyed(env, ROUTINE_PREFIX), kvList(env, { prefix: `rc:${date}:`, limit: 1000 })]);
  const done = new Set(asArray(r?.keys).map((k) => k.name.slice(3 + date.length + 1)));
  return {
    date,
    kids: kids.map((k) => {
      const v = kidRoutine(k);
      const mark = (s) => ({ ...s, done: done.has(`${kidKey(k.who)}:${s.id}`) });
      return { who: v.who, leaveAt: v.leaveAt, morning: v.morning.map(mark), evening: v.evening.map(mark) };
    }),
  };
}

function cleanMeals(b) {
  exact(b, DAYKEYS);
  return Object.fromEntries(
    DAYKEYS.map((d) => {
      const v = b[d] === undefined ? {} : b[d];
      exact(v, ['comida', 'cena']);
      return [d, { comida: optText(v.comida ?? '', 60, 'La comida'), cena: optText(v.cena ?? '', 60, 'La cena') }];
    }),
  );
}
const emptyMeals = () => Object.fromEntries(DAYKEYS.map((d) => [d, { comida: '', cena: '' }]));
async function getMeals(env) {
  const d = await getDoc(env, MEALS_KEY);
  const m = emptyMeals();
  for (const day of DAYKEYS) if (isObj(d?.meals?.[day])) m[day] = { comida: String(d.meals[day].comida ?? ''), cena: String(d.meals[day].cena ?? '') };
  return m;
}

// Añade a la compra como puntuales marcados. Una sola lectura de la lista y escrituras directas (sin recontar por cada alta: cabe en el
// límite de operaciones). Si ya hay uno marcado con ese nombre se salta; si existe sin marcar, se marca.
async function mealsToShopping(env, body) {
  exact(body, ['items']);
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) throw httpError(400, 'Indica entre 1 y 20 productos');
  const c = COLLECTIONS.shop;
  const names = [];
  for (const raw of body.items) {
    const name = cleanName(raw, 60);
    if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  const current = await listItems(env, c);
  const same = (it, name) => String(it.name).toLowerCase() === name.toLowerCase();
  const out = { added: [], marked: [], skipped: [] };
  const toAdd = [];
  const toMark = [];
  for (const name of names) {
    const hit = current.filter((it) => same(it, name));
    if (hit.some((it) => it.low)) out.skipped.push(name);
    else if (hit.length) toMark.push({ it: hit[0], name });
    else toAdd.push(name);
  }
  if (current.length + toAdd.length > c.max) throw httpError(400, c.full);
  await inBatches(toMark, 10, async ({ it, name }) => {
    try {
      await updateItem(env, c, it.id, (x) => { x.low = true; });
      out.marked.push(name);
    } catch (e) {
      if (e?.status !== 404) throw e;
    }
  });
  const created = [];
  await inBatches(toAdd, 10, async (name) => {
    const item = { id: crypto.randomUUID(), name, low: true, once: true, at: nowIso() };
    await writeItem(env, c, item, {});
    created.push(item);
    out.added.push(name);
  });
  if (toAdd.length && asArray((await kvList(env, { prefix: c.prefix, limit: c.max + 1 }))?.keys).length > c.max) {
    await inBatches(created, 10, (it) => kvDel(env, keyOf(c, it.id))); // altas simultáneas: no se pasa del tope
    throw httpError(400, c.full);
  }
  return out;
}

// ---- v2.5: Economía familiar (/money/*) ----
// Datos introducidos a mano; NADA bancario (se rechazan textos con aspecto de IBAN o de tarjeta). Importes en céntimos enteros (EUR).
// Solo los usuarios de MONEY_USERS (por defecto todos los que tienen clave). Auditoría y logs SIN importes, notas ni nombres de categorías.
// Los datos de economía NUNCA van en correos. Almacenamiento (una clave por elemento, como el resto):
//   money:e:<id>  movimiento activo (id = AAAAMM-<aleatorio>: el mes va en la clave, así «un mes» es un list() con prefijo; copia en metadatos)
//   money:a:<id>  movimiento archivado (más de 24 meses; el cron los pasa de 20 en 20; no cuentan para el tope de 5000)
//   money:cfg     categorías · money:rec:<id> fijos · money:goal:<id> metas (el historial va en el valor; los metadatos llevan la meta sin historial)
//   money:req:<hash>  respuesta guardada 48 h de un alta con requestId (idempotencia)
const MONEY_MAX_CENTS = 100_000_000; // 1.000.000 €
const MONEY_ENTRY_MAX = 5000;
const MONEY_CAT_MAX = 40;
const MONEY_ARCHIVE_MONTHS = 24;
const MONEY_ARCHIVE_STEP = 20; // movimientos archivados por pasada del cron (2 operaciones KV cada uno)
const MONEY_ENTRY = 'money:e:';
const MONEY_ARCH = 'money:a:';
const MONEY_CFG = 'money:cfg';
const MONEY_REQ = 'money:req:';
const MSG_MONEY_403 = 'No tienes acceso a esta función';
const MONEY_ENTRY_ID_RE = /^\d{6}-[\w-]{4,30}$/;
const RID_RE = /^[\w-]{8,64}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONEY_MIN_DATE = '2000-01-01';
const DEFAULT_CATS = ['Alimentación', 'Hogar y suministros', 'Vivienda', 'Ropa', 'Colegio', 'Comedor', 'Salud', 'Transporte', 'Ocio', 'Suscripciones', 'Seguros', 'Regalos', 'Otros'];

// ¿Puede esta persona usar la economía? FALLA CERRADO: sin la variable MONEY_USERS, o vacía, NADIE entra (hay que listar a los adultos).
function moneyAllowed(env, user) {
  if (env.MONEY_USERS === undefined || env.MONEY_USERS === null) return false;
  return String(env.MONEY_USERS).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).includes(String(user).toLowerCase());
}

// ---- Validación ----
// Aspecto de número de tarjeta (13+ cifras aunque haya espacios o guiones) o de IBAN (2 letras, 2 cifras y una cola con 8+ cifras), tras NFKC
function looksBanking(t) {
  const n = t.normalize('NFKC');
  if (/\p{Nd}(?:[\s.\-_/]{0,3}\p{Nd}){12,}/u.test(n)) return true;
  // IBAN: dos letras (que no sean el final de otra palabra), dos cifras de control y una cola de 10-30 letras/cifras con 8 o más cifras, aunque haya espacios, puntos o guiones sueltos
  for (const m of n.toUpperCase().matchAll(/(?<![\p{L}\p{Nd}])\p{Lu}{2}[\s.\-_]?\p{Nd}{2}(?:[\s.\-_]?[\p{Lu}\p{Nd}]){10,30}/gu)) if ((m[0].match(/\p{Nd}/gu) ?? []).length >= 10) return true;
  return false;
}
const noBanking = (t) => {
  if (looksBanking(t)) throw httpError(400, 'No escribas números de cuenta ni de tarjeta');
  if (/[<>]/.test(t.normalize('NFKC'))) throw httpError(400, 'No se permiten los símbolos < y >'); // sin HTML
  return t;
};
const moneyName = (v, max = 60) => noBanking(cleanString(v, max, 'Nombre no válido', 'El nombre'));
const moneyNote = (v) => (v === undefined || v === null ? '' : noBanking(optText(v, 60, 'La nota')));
function cents(v) {
  if (!Number.isInteger(v) || v < 1 || v > MONEY_MAX_CENTS) throw httpError(400, 'Importe no válido (céntimos enteros entre 1 y 100000000)');
  return v;
}
const optCents = (v) => (v === undefined || v === null ? null : cents(v));
const eurosStr = (c) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
const round1 = (x) => Math.round(x * 10) / 10;
const todayMadrid = () => madridNow().date;
function moneyDate(v, today) {
  if (!validDate(v) || v < MONEY_MIN_DATE || v > addDays(today, 366)) throw httpError(400, 'Fecha no válida (AAAA-MM-DD, entre 2000 y dentro de un año)');
  return v;
}
const moneyMonth = (v, today) => {
  if (v === undefined) return today.slice(0, 7);
  if (typeof v !== 'string' || !MONTH_RE.test(v)) throw httpError(400, 'Mes no válido (AAAA-MM)');
  return v;
};
function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const monthDiff = (a, b) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return yb * 12 + mb - (ya * 12 + ma); };
const KIND_MONEY = ['expense', 'income'];
const kindMoney = (v) => (KIND_MONEY.includes(v) ? v : (() => { throw httpError(400, 'Tipo no válido (expense o income)'); })());
function queryOk(request, allowed) {
  const u = new URL(request.url);
  for (const k of u.searchParams.keys()) if (!allowed.includes(k)) throw httpError(400, 'Parámetros no válidos');
  return u.searchParams;
}

// ---- Categorías ----
function cleanCategories(b) {
  exact(b, ['categories']);
  const list = b.categories;
  if (!Array.isArray(list) || list.length < 1) throw httpError(400, 'Hace falta al menos una categoría');
  if (list.length > MONEY_CAT_MAX) throw httpError(400, `Máximo ${MONEY_CAT_MAX} categorías`);
  const seen = new Set();
  return list.map((x) => {
    if (!isObj(x)) throw httpError(400, 'Categoría no válida');
    exact(x, ['name', 'budgetCents', 'icon', 'color']);
    const name = moneyName(x.name, 30);
    if (seen.has(kidKey(name))) throw httpError(400, 'Hay categorías repetidas');
    seen.add(kidKey(name));
    if (x.icon != null && !(typeof x.icon === 'string' && /^[a-z0-9-]{1,24}$/.test(x.icon))) throw httpError(400, 'Icono no válido');
    if (x.color != null && !(typeof x.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(x.color))) throw httpError(400, 'Color no válido');
    return { name, budgetCents: optCents(x.budgetCents), icon: x.icon ?? null, color: x.color ?? null };
  });
}
async function getMoneyCats(env) {
  const d = await getDoc(env, MONEY_CFG);
  if (!d || !Array.isArray(d.categories) || !d.categories.length) return DEFAULT_CATS.map((name) => ({ name, budgetCents: null, icon: null, color: null }));
  return d.categories.filter((c) => isObj(c) && typeof c.name === 'string').map((c) => ({ name: c.name, budgetCents: Number.isInteger(c.budgetCents) ? c.budgetCents : null, icon: c.icon ?? null, color: c.color ?? null }));
}
function canonCategory(cats, name) {
  if (typeof name !== 'string') throw httpError(400, 'Categoría no válida (usa una de la lista)');
  const k = kidKey(flatten(name));
  const c = cats.find((x) => kidKey(x.name) === k);
  if (!c) throw httpError(400, 'Categoría no válida (usa una de la lista)');
  return c.name;
}

// ---- Movimientos ----
// Orden de claves fijo: así el valor guardado, el de la copia y el de una restauración son idénticos byte a byte
const entryRaw = (e) => ({ id: e.id, date: e.date, amountCents: e.amountCents, kind: e.kind, category: e.category, note: e.note, recurringId: e.recurringId ?? null, by: e.by, at: e.at });
const looksEntry = (m) => isObj(m) && typeof m.id === 'string' && typeof m.date === 'string' && Number.isInteger(m.amountCents) && typeof m.kind === 'string' && typeof m.category === 'string';
const entryMonthOfId = (id) => `${id.slice(0, 4)}-${id.slice(4, 6)}`;
// Validación COMÚN de la API y de las restauraciones. `category` se comprueba aparte contra la lista (la API) o solo como texto (la copia).
function checkEntryCore(x, today) {
  const date = moneyDate(x.date, today);
  if (typeof x.id !== 'string' || !MONEY_ENTRY_ID_RE.test(x.id) || entryMonthOfId(x.id) !== date.slice(0, 7)) throw httpError(400, 'Id no válido');
  if (x.recurringId != null && !(typeof x.recurringId === 'string' && ITEM_ID_RE.test(x.recurringId))) throw httpError(400, 'Fijo no válido');
  return { id: x.id, date, amountCents: cents(x.amountCents), kind: kindMoney(x.kind), category: moneyName(x.category, 30), note: moneyNote(x.note), recurringId: x.recurringId ?? null };
}
const entryKeyOf = (e, archived) => (archived ? MONEY_ARCH : MONEY_ENTRY) + e.id;
const putEntry = (env, e, archived = false) => {
  const raw = JSON.stringify(entryRaw(e));
  return kvPut(env, entryKeyOf(e, archived), raw, byteLen(raw) <= 900 ? { metadata: entryRaw(e) } : {});
};
async function listPrefixAll(env, prefix, maxPages = 6) {
  const out = [];
  let cursor;
  for (let p = 0; p < maxPages; p++) {
    const r = await kvList(env, { prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    out.push(...asArray(r?.keys));
    if (!r || r.list_complete !== false || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}
// Movimientos de una lista de claves (metadatos si valen; si no, lectura por clave). Uno dañado se ignora sin enseñar nada.
async function readEntries(env, keys) {
  const out = [];
  for (let i = 0; i < keys.length; i += 10) {
    const part = await Promise.all(keys.slice(i, i + 10).map(async (k) => {
      if (looksEntry(k.metadata)) return k.metadata;
      const raw = await kvGet(env, k.name);
      try {
        const v = raw == null ? null : JSON.parse(raw);
        return looksEntry(v) ? v : null;
      } catch {
        console.error('Movimiento dañado ignorado');
        return null;
      }
    }));
    out.push(...part.filter(Boolean));
  }
  return out;
}
const byEntryDesc = (a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(a.at) !== String(b.at) ? (String(a.at) < String(b.at) ? 1 : -1) : a.id < b.id ? 1 : -1);
const archiveCutoff = (today) => addMonths(today.slice(0, 7), -MONEY_ARCHIVE_MONTHS); // meses anteriores a este están archivados
// Un mes entero: activos + (si es antiguo) archivados, sin duplicados (un archivado a medias puede estar en los dos sitios)
async function monthEntries(env, ym, today) {
  const p = ym.replace('-', '') + '-';
  const keys = await listPrefixAll(env, MONEY_ENTRY + p, 6);
  const arch = ym < archiveCutoff(today) ? await listPrefixAll(env, MONEY_ARCH + p, 6) : [];
  const seen = new Set();
  return (await readEntries(env, [...keys, ...arch])).filter((e) => !seen.has(e.id) && seen.add(e.id) && e.date.slice(0, 7) === ym && ym === entryMonthOfId(e.id)).sort(byEntryDesc);
}
async function allEntries(env) {
  const [a, b] = [await listPrefixAll(env, MONEY_ENTRY, 6), await listPrefixAll(env, MONEY_ARCH, 25)];
  const seen = new Set();
  const out = [];
  for (const [keys, archived] of [[a, false], [b, true]]) for (const e of await readEntries(env, keys)) if (!seen.has(e.id) && seen.add(e.id)) out.push({ ...entryRaw(e), archived });
  return out.sort(byEntryDesc);
}

// ---- Idempotencia en altas ----
// requestId (cuerpo) o cabecera Idempotency-Key. Con requestId: la respuesta (estado y cuerpo) se guarda 48 h; repetir la petición la
// devuelve igual, sin duplicar. El id del elemento nuevo sale del requestId (determinista), así dos peticiones simultáneas con el mismo
// requestId escriben la MISMA clave.
async function idempotent(env, user, request, body, scope, fn) {
  const { requestId, ...rest } = body;
  const hdr = request.headers.get('idempotency-key');
  if (requestId !== undefined && !(typeof requestId === 'string' && RID_RE.test(requestId))) throw httpError(400, 'requestId no válido');
  if (hdr !== null && !RID_RE.test(hdr)) throw httpError(400, 'Idempotency-Key no válida');
  if (requestId !== undefined && hdr !== null && requestId !== hdr) throw httpError(400, 'requestId e Idempotency-Key no coinciden');
  const rid = requestId ?? hdr;
  if (rid === null || rid === undefined) {
    const r = await fn(rest, null);
    return json(r.body, r.status);
  }
  const h = await sha256(`money|${user}|${scope}|${rid}`);
  const markKey = MONEY_REQ + h.slice(0, 40);
  // Solo se guarda el HASH del cuerpo y la referencia del elemento (nunca importes ni notas); repetir devuelve el estado ACTUAL del elemento
  const bodyHash = await sha256(canonJson(rest));
  const prev = await kvGet(env, markKey);
  if (prev != null) {
    let v = null;
    try {
      v = JSON.parse(prev);
    } catch {
      /* marca dañada: se trata como si no existiera */
    }
    if (isObj(v) && typeof v.h === 'string' && Number.isInteger(v.status) && isObj(v.ref)) {
      if (v.h !== bodyHash) throw httpError(409, 'Ese requestId ya se usó con otros datos; usa uno nuevo');
      const body = await replayBody(env, v.ref);
      if (!body) throw httpError(409, 'Esa petición ya se aplicó y el elemento ya no existe; usa un requestId nuevo');
      return json(body, v.status, { 'Idempotent-Replay': 'true' });
    }
  }
  const r = await fn(rest, h);
  const ref = r.body.entry ? { t: 'entry', id: r.body.entry.id } : r.body.recurring ? { t: 'rec', id: r.body.recurring.id } : r.body.goal ? { t: 'goal', id: r.body.goal.id } : null;
  if (ref) await kvPut(env, markKey, JSON.stringify({ status: r.status, h: bodyHash, ref }), { expirationTtl: 2 * DAY_S });
  return json(r.body, r.status);
}
// JSON con claves ordenadas: el mismo cuerpo da siempre el mismo hash
function canonJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonJson).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonJson(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}
async function replayBody(env, ref) {
  const today = todayMadrid();
  if (ref.t === 'entry') {
    for (const p of [MONEY_ENTRY, MONEY_ARCH]) {
      const raw = await kvGet(env, p + ref.id);
      if (raw != null) {
        try {
          const v = JSON.parse(raw);
          if (looksEntry(v)) return { entry: entryRaw(v) };
        } catch {
          return null;
        }
      }
    }
    return null;
  }
  const c = ref.t === 'rec' ? COLLECTIONS.mrec : COLLECTIONS.mgoal;
  const item = ITEM_ID_RE.test(String(ref.id)) ? await readItem(env, c, ref.id) : null;
  if (!item) return null;
  return ref.t === 'rec' ? { recurring: recView(item, today) } : { goal: goalView(item, today) };
}

async function addMoneyEntry(env, user, body, h) {
  exact(body, ['amountCents', 'kind', 'category', 'date', 'note', 'recurringId', 'id']);
  const today = todayMadrid();
  const date = body.date === undefined ? today : body.date;
  const cats = await getMoneyCats(env);
  const id = body.id !== undefined ? body.id : `${String(date).slice(0, 4)}${String(date).slice(5, 7)}-${h ? h.slice(0, 22) : crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`;
  const core = checkEntryCore({ ...body, date, id }, today);
  core.category = canonCategory(cats, body.category);
  const entry = { ...core, by: user, at: nowIso() };
  if (body.id !== undefined) {
    const prev = await kvGet(env, MONEY_ENTRY + id);
    if (prev != null) {
      try {
        const v = JSON.parse(prev);
        if (looksEntry(v)) return { status: 200, body: { entry: entryRaw(v) } };
      } catch {
        throw httpError(500, MSG_BROKEN('movimientos'));
      }
    }
  }
  const count = async () => (await listPrefixAll(env, MONEY_ENTRY, 6)).length;
  const full = () => httpError(400, `Has llegado al máximo de movimientos activos (${MONEY_ENTRY_MAX}); los de más de ${MONEY_ARCHIVE_MONTHS} meses se archivan solos`);
  const before = await count();
  if (before >= MONEY_ENTRY_MAX) throw full();
  await putEntry(env, entry);
  if (before >= MONEY_ENTRY_MAX - 20 && (await count()) > MONEY_ENTRY_MAX) {
    await kvDel(env, MONEY_ENTRY + entry.id);
    throw full();
  }
  audit(user, 'money-entry+');
  return { status: 201, body: { entry: entryRaw(entry) } };
}

async function deleteMoneyEntry(env, user, id) {
  if (!MONEY_ENTRY_ID_RE.test(id)) throw httpError(404, 'Movimiento no encontrado');
  let found = false;
  for (const p of [MONEY_ENTRY, MONEY_ARCH]) {
    if ((await kvGet(env, p + id)) != null) {
      await kvDel(env, p + id);
      found = true;
    }
  }
  if (!found) throw httpError(404, 'Movimiento no encontrado');
  audit(user, 'money-entry-');
}

// El cron pasa a money:a: los movimientos de más de 24 meses (de 20 en 20: primero se escribe el archivado, luego se borra el activo)
async function archiveOldMoney(env, today) {
  const cutoff = archiveCutoff(today).replace('-', '');
  const old = (await listPrefixAll(env, MONEY_ENTRY, 6)).filter((k) => k.name.slice(MONEY_ENTRY.length, MONEY_ENTRY.length + 6) < cutoff).slice(0, MONEY_ARCHIVE_STEP);
  let moved = 0;
  for (const e of await readEntries(env, old)) {
    await putEntry(env, e, true);
    await kvDel(env, MONEY_ENTRY + e.id);
    moved++;
  }
  if (moved) audit('cron', 'money-archive', { moved });
  return moved;
}

// ---- Fijos y suscripciones ----
const REC_REPEATS = ['monthly', 'yearly', 'weekly'];
const recRaw = (r) => ({ id: r.id, name: r.name, amountCents: r.amountCents, kind: r.kind, category: r.category, repeat: r.repeat, startDate: r.startDate, active: r.active, by: r.by, at: r.at });
function checkRecCore(x, today) {
  if (!REC_REPEATS.includes(x.repeat)) throw httpError(400, 'Repetición no válida (monthly, yearly o weekly)');
  if (typeof x.active !== 'boolean') throw httpError(400, 'El estado (active) debe ser true o false');
  return { name: moneyName(x.name, 60), amountCents: cents(x.amountCents), kind: kindMoney(x.kind), category: moneyName(x.category, 30), repeat: x.repeat, startDate: moneyDate(x.startDate, addDays(today, 3650)), active: x.active };
}
const recAnnual = (r) => r.amountCents * (r.repeat === 'weekly' ? 52 : r.repeat === 'yearly' ? 1 : 12);
function nextDue(r, today) {
  if (!r.active) return null;
  const from = today < r.startDate ? r.startDate : today;
  for (let i = 0; i < 400; i++) {
    const d = addDays(from, i);
    if (occursOn({ date: r.startDate, repeat: r.repeat }, d)) return d;
  }
  return null;
}
const recView = (r, today) => ({ ...recRaw(r), nextDueDate: nextDue(r, today), monthlyEquivalentCents: Math.round(recAnnual(r) / 12) });
// Cobros de un fijo dentro de un mes (misma regla de días que las citas: día 31 -> último día; 29-feb -> 28-feb)
function occurrencesIn(r, ym) {
  const [y, m] = ym.split('-').map(Number);
  const out = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    if (occursOn({ date: r.startDate, repeat: r.repeat }, date)) out.push(date);
  }
  return out;
}
async function addRecurring(env, user, body, h) {
  exact(body, ['name', 'amountCents', 'kind', 'category', 'repeat', 'startDate', 'active', 'id']);
  const today = todayMadrid();
  const cats = await getMoneyCats(env);
  const { item, created } = await createItem(env, COLLECTIONS.mrec, (id) => {
    const core = checkRecCore({ kind: 'expense', active: true, ...body }, today);
    core.category = canonCategory(cats, body.category);
    return { id, ...core, by: user, at: nowIso() };
  }, { ...body, id: body.id ?? (h ? 'x' + h.slice(0, 31) : undefined) });
  if (created) audit(user, 'money-rec+');
  return { status: created ? 201 : 200, body: { recurring: recView(item, today) } };
}
async function patchRecurring(env, user, id, body) {
  exact(body, ['name', 'amountCents', 'kind', 'category', 'repeat', 'startDate', 'active']);
  if (!Object.keys(body).length) throw httpError(400, 'No hay nada que cambiar');
  const today = todayMadrid();
  const cats = 'category' in body ? await getMoneyCats(env) : null;
  const item = await updateItem(env, COLLECTIONS.mrec, id, (r) => {
    const core = checkRecCore({ ...r, ...body }, today);
    if (cats) core.category = canonCategory(cats, body.category);
    Object.assign(r, core);
  });
  audit(user, 'money-rec~');
  return recView(item, today);
}

// ---- Metas de ahorro ----
const goalRaw = (g) => ({ id: g.id, name: g.name, targetCents: g.targetCents, deadline: g.deadline ?? null, savedCents: g.savedCents, history: asArray(g.history), by: g.by, at: g.at });
const goalMeta = (g) => { const { history, ...rest } = goalRaw(g); return rest; };
function goalView(g, today, history = true) {
  const target = g.targetCents;
  const saved = g.savedCents;
  const reached = saved >= target;
  let monthsLeft = null;
  let monthlyNeededCents = null;
  let overdue = false;
  if (g.deadline) {
    if (reached) monthlyNeededCents = 0;
    else if (g.deadline < today) overdue = true;
    else {
      monthsLeft = Math.max(1, monthDiff(today.slice(0, 7), g.deadline.slice(0, 7)));
      monthlyNeededCents = Math.ceil((target - saved) / monthsLeft);
    }
  }
  return {
    id: g.id, name: g.name, targetCents: target, deadline: g.deadline ?? null, savedCents: saved, pct: round1((saved * 100) / target), reached, monthsLeft, monthlyNeededCents, overdue,
    ...(history ? { history: asArray(g.history).map((h) => ({ at: h.at, deltaCents: h.deltaCents, by: h.by })) } : {}), by: g.by, at: g.at,
  };
}
const cleanDeadline = (v, today) => {
  if (v === null || v === undefined) return null;
  if (!validDate(v) || v < today || v > addDays(today, 3650)) throw httpError(400, 'Fecha límite no válida (AAAA-MM-DD, desde hoy)');
  return v;
};
// Lista de metas: con `history` se lee cada valor (hasta 30 lecturas); sin él bastan los metadatos (1 operación)
async function listGoals(env, history = false) {
  const keys = await listPrefixAll(env, COLLECTIONS.mgoal.prefix, 1);
  const out = [];
  for (let i = 0; i < keys.length; i += 10) {
    out.push(...(await Promise.all(keys.slice(i, i + 10).map(async (k) => {
      if (!history && isObj(k.metadata) && typeof k.metadata.id === 'string' && Number.isInteger(k.metadata.targetCents)) return k.metadata;
      const raw = await kvGet(env, k.name);
      try {
        const v = raw == null ? null : JSON.parse(raw);
        return isObj(v) && typeof v.id === 'string' && Number.isInteger(v.targetCents) ? v : null;
      } catch {
        console.error('Meta dañada ignorada');
        return null;
      }
    }))));
  }
  return out.filter(Boolean).sort(byAt);
}
async function addGoal(env, user, body, h) {
  exact(body, ['name', 'targetCents', 'deadline', 'id']);
  const today = todayMadrid();
  const { item, created } = await createItem(env, COLLECTIONS.mgoal, (id) => ({ id, name: moneyName(body.name, 60), targetCents: cents(body.targetCents), deadline: cleanDeadline(body.deadline, today), savedCents: 0, history: [], by: user, at: nowIso() }), { ...body, id: body.id ?? (h ? 'x' + h.slice(0, 31) : undefined) });
  if (created) audit(user, 'money-goal+');
  return { status: created ? 201 : 200, body: { goal: goalView(item, today) } };
}
async function patchGoal(env, user, id, body) {
  exact(body, ['name', 'targetCents', 'deadline']);
  if (!Object.keys(body).length) throw httpError(400, 'No hay nada que cambiar');
  const today = todayMadrid();
  const item = await updateItem(env, COLLECTIONS.mgoal, id, (g) => {
    if ('name' in body) g.name = moneyName(body.name, 60);
    if ('targetCents' in body) g.targetCents = cents(body.targetCents);
    if ('deadline' in body) g.deadline = cleanDeadline(body.deadline, today);
  });
  audit(user, 'money-goal~');
  return goalView(item, today);
}
// Aportar o retirar. Sin transacciones en KV: tras escribir se vuelve a leer y, si otro cambio simultáneo pisó el apunte, se repite (hasta 3 veces)
async function contributeGoal(env, user, id, body) {
  exact(body, ['kind', 'amountCents']);
  if (body.kind !== 'contribute' && body.kind !== 'withdraw') throw httpError(400, 'Tipo no válido (contribute o withdraw)');
  const amount = cents(body.amountCents);
  const c = COLLECTIONS.mgoal;
  const today = todayMadrid();
  for (let attempt = 0; attempt < 3; attempt++) {
    const g = await readItem(env, c, id);
    if (!g) throw httpError(404, c.none);
    const delta = body.kind === 'withdraw' ? -amount : amount;
    const saved = g.savedCents + delta;
    if (saved < 0) throw httpError(400, 'No hay tanto ahorrado en esta meta');
    if (saved > MONEY_MAX_CENTS) throw httpError(400, 'El ahorro de la meta no puede pasar de 1.000.000 €');
    const token = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const next = { ...goalRaw(g), savedCents: saved, history: [...asArray(g.history), { at: nowIso(), deltaCents: delta, by: user, k: token }].slice(-50) };
    await writeItem(env, c, next);
    const check = await readItem(env, c, id);
    if (check && asArray(check.history).some((h) => h.k === token)) {
      if ((await kvGet(env, tombOf(c, id))) != null) {
        await kvDel(env, keyOf(c, id));
        throw httpError(404, c.none);
      }
      audit(user, 'money-goal-contrib');
      return { status: 200, body: { goal: goalView(check, today) } };
    }
  }
  throw httpError(503, 'Hay mucha actividad en esta meta; inténtalo de nuevo');
}

// ---- Resumen mensual ----
const sumKind = (list, kind) => list.reduce((s, e) => s + (e.kind === kind ? e.amountCents : 0), 0);
async function moneySummary(env, ym, today) {
  const prevYm = addMonths(ym, -1);
  const [cats, cur, prev, recAll, goals] = await Promise.all([getMoneyCats(env), monthEntries(env, ym, today), monthEntries(env, prevYm, today), listItems(env, COLLECTIONS.mrec), listGoals(env)]);
  const income = sumKind(cur, 'income');
  const expense = sumKind(cur, 'expense');
  const pIncome = sumKind(prev, 'income');
  const pExpense = sumKind(prev, 'expense');
  const spent = new Map();
  const before = new Map();
  const names = new Map(cats.map((c) => [kidKey(c.name), c.name]));
  for (const [map, list] of [[spent, cur], [before, prev]]) for (const e of list) if (e.kind === 'expense') map.set(kidKey(e.category), (map.get(kidKey(e.category)) ?? 0) + e.amountCents);
  const byCategory = [];
  const keys = new Set([...cats.map((c) => kidKey(c.name)), ...spent.keys(), ...before.keys()]);
  for (const k of keys) {
    const cat = cats.find((c) => kidKey(c.name) === k);
    const s = spent.get(k) ?? 0;
    const p = before.get(k) ?? 0;
    if (!s && !p && cat?.budgetCents == null) continue;
    const name = cat?.name ?? names.get(k) ?? cur.concat(prev).find((e) => kidKey(e.category) === k)?.category ?? '';
    byCategory.push({ category: name, spentCents: s, budgetCents: cat?.budgetCents ?? null, overBudget: cat?.budgetCents != null && s > cat.budgetCents, pct: expense ? round1((s * 100) / expense) : 0, previousCents: p, deltaCents: s - p, orphan: !cat });
  }
  byCategory.sort((a, b) => b.spentCents - a.spentCents || (a.category < b.category ? -1 : 1));
  const incomeBy = new Map();
  for (const e of cur) if (e.kind === 'income') incomeBy.set(e.category, (incomeBy.get(e.category) ?? 0) + e.amountCents);
  const incomeByCategory = [...incomeBy].map(([category, incomeCents]) => ({ category, incomeCents })).sort((a, b) => b.incomeCents - a.incomeCents || (a.category < b.category ? -1 : 1));
  // Fijos previstos que aún no se han apuntado: cada cobro "gasta" un solo movimiento (por recurringId o, sin él, mismo tipo+categoría+importe)
  const pending = [];
  if (ym >= today.slice(0, 7)) {
    const pool = cur.map((e) => ({ e, used: false }));
    for (const r of recAll.filter((x) => x.active === true)) {
      for (const due of occurrencesIn(r, ym)) {
        const mine = (p) => !p.used && p.e.kind === r.kind;
        const hit = pool.find((p) => mine(p) && p.e.recurringId === r.id) ?? pool.find((p) => mine(p) && !p.e.recurringId && kidKey(p.e.category) === kidKey(r.category) && p.e.amountCents === r.amountCents);
        if (hit) hit.used = true;
        else pending.push({ recurringId: r.id, name: r.name, kind: r.kind, category: r.category, amountCents: r.amountCents, dueDate: due, overdue: due < today });
      }
    }
    pending.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.recurringId < b.recurringId ? -1 : 1));
  }
  const pendE = pending.reduce((s, p) => s + (p.kind === 'expense' ? p.amountCents : 0), 0);
  const pendI = pending.reduce((s, p) => s + (p.kind === 'income' ? p.amountCents : 0), 0);
  return {
    month: ym, previousMonth: prevYm, incomeCents: income, expenseCents: expense, savingsCents: income - expense,
    byCategory, incomeByCategory,
    previous: { incomeCents: pIncome, expenseCents: pExpense, savingsCents: pIncome - pExpense },
    change: { incomeCents: income - pIncome, expenseCents: expense - pExpense, savingsCents: income - expense - (pIncome - pExpense), expensePct: pExpense ? round1(((expense - pExpense) * 100) / pExpense) : null },
    forecast: { pending, pendingExpenseCents: pendE, pendingIncomeCents: pendI, projectedSavingsCents: income - expense + pendI - pendE },
    goals: goals.map((g) => goalView(g, today, false)),
  };
}

// ---- CSV (sin inyección de fórmulas) ----
// Una celda de texto que empiece por = + - @ tabulador o retorno de carro (también tras espacios) se antepone con '
function csvCell(v) {
  let s = String(v ?? '');
  if (/^\s*[=+\-@]|^[\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function moneyCsv(entries) {
  const rows = [['fecha', 'tipo', 'categoria', 'importe_eur', 'nota', 'persona'], ...entries.map((e) => [e.date, e.kind === 'income' ? 'ingreso' : 'gasto', e.category, eurosStr(e.amountCents), e.note, e.by])];
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

// ---- Exportación / copia (sección sensible) ----
async function buildMoneyExport(env) {
  const [categories, entries, recurring, goals] = await Promise.all([getMoneyCats(env), allEntries(env), listItems(env, COLLECTIONS.mrec), listGoals(env, true)]);
  return { sensitive: true, categories, entries, recurring: recurring.map(recRaw), goals: goals.map(goalRaw) };
}

// ---- Copias de seguridad ----
// Exportación = todo lo que es de la familia, SIN pegatinas, claves, tokens de invitado ni bloqueos. La copia semanal guarda lo mismo en
// backup:<fecha> (misma cuenta de Cloudflare: NO es una copia externa; para eso GET /export y guardarlo fuera).
const BACKUP_KEEP = 4;
const BACKUP_NOTICE = 'Las copias automáticas están en la misma cuenta de Cloudflare que los datos: no sustituyen a una copia externa. Descarga una copia con «Exportar» de vez en cuando y guárdala fuera.';
const bad = () => httpError(500, 'La copia está dañada; no se ha cambiado nada');

async function buildExport(env, { money = false } = {}) {
  const moneyData = money ? await buildMoneyExport(env) : null; // sección SENSIBLE: solo para quien puede usar la economía (y para las copias internas)
  const [tasks, shopping, events, prizes, ledger, emergency, meals, mode, school, routines] = await Promise.all([
    listItems(env, COLLECTIONS.task),
    listItems(env, COLLECTIONS.shop),
    listItems(env, COLLECTIONS.event),
    listItems(env, COLLECTIONS.prize),
    readLedger(env),
    getDoc(env, EMERGENCY_KEY),
    getDoc(env, MEALS_KEY),
    getDoc(env, MODE_KEY),
    listKeyed(env, SCHOOL_PREFIX),
    listKeyed(env, ROUTINE_PREFIX),
  ]);
  return {
    app: 'lar',
    version: '2.5',
    exportedAt: new Date().toISOString(),
    data: {
      tasks, shopping, events, prizes,
      stars: { base: ledger.base, entries: ledger.entries.sort(byAt) },
      emergency, school: { kids: school }, meals, routines: { kids: routines }, mode,
      ...(moneyData ? { money: moneyData } : {}),
    },
  };
}

async function saveBackup(env, date) {
  // La economía NO va en las copias guardadas en KV (sin cifrar y 40 días): solo en la descarga de GET /export
  const exp = await buildExport(env);
  const raw = JSON.stringify(exp);
  // La copia se comprueba al guardarla: una que no se pudiera restaurar se marca (valid:false) y se avisa en GET /backups; los elementos
  // antiguos que ya no pasan la validación se omiten al restaurar y se cuentan (skipped)
  let valid = true;
  let skipped = 0;
  try {
    skipped = parseBackup(raw).skipped;
  } catch {
    valid = false;
  }
  if (!valid || skipped) audit('cron', 'backup-aviso', { date, valid, skipped });
  await kvPut(env, `backup:${date}`, raw, { metadata: { date, bytes: byteLen(raw), valid, skipped, sensitive: !!exp.data.money }, expirationTtl: 40 * DAY_S });
  // La retención cuenta solo copias válidas (una copia mala no expulsa a las buenas); de las no válidas se guarda solo la más reciente
  const all = asArray((await kvList(env, { prefix: 'backup:', limit: 100 }))?.keys)
    .filter((k) => /^backup:\d{4}-\d{2}-\d{2}$/.test(k.name))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  const good = all.filter((k) => k.metadata?.valid !== false);
  const badOnes = all.filter((k) => k.metadata?.valid === false);
  const keep = new Set([...good.slice(0, BACKUP_KEEP), ...badOnes.slice(0, 1)].map((k) => k.name));
  for (const k of all) if (!keep.has(k.name)) await kvDel(env, k.name);
  return byteLen(raw);
}

async function listBackups(env) {
  const r = await kvList(env, { prefix: 'backup:', limit: 100 });
  const backups = asArray(r?.keys)
    .filter((k) => /^backup:\d{4}-\d{2}-\d{2}$/.test(k.name))
    .map((k) => ({ date: k.name.slice(7), bytes: Number(k.metadata?.bytes) || null, valid: k.metadata?.valid !== false, skipped: Number(k.metadata?.skipped) || 0, sensitive: k.metadata?.sensitive === true }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const warnings = [];
  if (backups[0] && !backups[0].valid) warnings.push(`La copia más reciente (${backups[0].date}) no se puede restaurar; avisa al administrador.`);
  for (const b of backups) if (b.valid && b.skipped) warnings.push(`La copia ${b.date} tiene ${b.skipped} elemento(s) antiguos no válidos que no se restaurarían.`);
  const notice = backups.some((b) => b.sensitive) ? `${BACKUP_NOTICE} Las copias marcadas como sensibles incluyen datos de economía familiar: no las compartas.` : BACKUP_NOTICE;
  return { backups, notice, warnings };
}

// Validación y normalización de una copia (todo antes de escribir nada). Estructura rota -> error (500, no se toca nada). Un ELEMENTO que ya
// no pasa la validación de la API (datos antiguos: fecha imposible, hora «9:00», id corto, nombre no permitido…) se omite y se cuenta en
// `skipped`; lo que ya existe en vivo con ese id no se borra. Exactamente las mismas reglas que la API (ITEM_ID_RE, niños, saldos acotados).
function parseBackup(raw) {
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    throw bad();
  }
  if (!isObj(b) || b.app !== 'lar' || !isObj(b.data)) throw bad();
  const d = b.data;
  const no = () => {
    throw bad();
  };
  const str = (v, max, req = false) => {
    if (typeof v !== 'string') no();
    const t = [...flatten(v)].slice(0, max).join('');
    if (req && !t) no();
    return t;
  };
  const id = (v) => (typeof v === 'string' && ITEM_ID_RE.test(v) ? v : no());
  const at = (v) => {
    const t = typeof v === 'string' ? Date.parse(v) : NaN;
    if (Number.isNaN(t)) no();
    return new Date(t).toISOString();
  };
  const bool = (v) => (typeof v === 'boolean' ? v : no());
  const plan = { skipped: 0, kept: { task: new Set(), shop: new Set(), event: new Set(), prize: new Set(), ledger: new Set(), school: new Set(), routines: new Set(), mentry: new Set(), mrec: new Set(), mgoal: new Set() }, keepDocs: new Set(), docs: {} };
  const list = (name, v, max, fn, idOf = (x) => x.id) => {
    if (!Array.isArray(v)) throw bad();
    const items = [];
    const seen = new Set();
    for (const x of v) {
      let it = null;
      try {
        it = isObj(x) ? fn(x) : null;
      } catch {
        it = null;
      }
      if (!it || seen.has(idOf(it)) || items.length >= max) {
        plan.skipped++;
        const k = isObj(x) ? (name === 'school' || name === 'routines' ? (typeof x.who === 'string' ? kidKey(x.who) : null) : typeof x.id === 'string' ? x.id : null) : null;
        if (k) plan.kept[name].add(k); // el elemento vivo con ese id se deja como está
        continue;
      }
      seen.add(idOf(it));
      items.push(it);
    }
    return items;
  };
  const oneOf = (v, arr, dflt) => (v === undefined ? dflt : arr.includes(v) ? v : no());
  plan.task = list('task', d.tasks, 300, (x) => {
    const t = {
      id: id(x.id), who: str(x.who, 30, true), text: str(x.text, 140, true),
      day: x.day === null || x.day === undefined ? null : Number.isInteger(x.day) && x.day >= 0 && x.day <= 6 ? x.day : no(),
      date: x.date === null || x.date === undefined ? null : validDate(x.date) ? x.date : no(),
      stars: x.stars === undefined ? 0 : Number.isInteger(x.stars) && x.stars >= 0 && x.stars <= 5 ? x.stars : no(),
      done: bool(x.done), by: str(x.by ?? '', 30), at: at(x.at),
    };
    if (x.approvedAt !== undefined) {
      t.approvedBy = str(x.approvedBy ?? '', 30);
      t.approvedAt = at(x.approvedAt);
    }
    return t;
  });
  plan.shop = list('shop', d.shopping, 200, (x) => ({ id: id(x.id), name: str(x.name, 60, true), low: bool(x.low), once: bool(x.once), at: at(x.at) }));
  plan.event = list('event', d.events, 300, (x) => {
    const time = x.time === undefined || x.time === null || x.time === '' ? null : typeof x.time === 'string' && TIME_RE.test(x.time) ? x.time : null; // hora antigua no válida -> sin hora
    if (!validDate(x.date)) no(); // fecha imposible: se omite
    return { id: id(x.id), title: str(x.title, 100, true), date: x.date, time, repeat: oneOf(x.repeat, REPEATS, 'none'), kind: oneOf(x.kind, KINDS, 'event'), by: str(x.by ?? '', 30), at: at(x.at) };
  });
  plan.prize = list('prize', d.prizes, 30, (x) => {
    if (!Number.isInteger(x.cost) || x.cost < 1 || x.cost > 200) no();
    return { id: id(x.id), name: str(x.name, 40, true), cost: x.cost, by: str(x.by ?? '', 30), at: at(x.at) };
  });
  if (!isObj(d.stars)) throw bad();
  plan.ledger = list('ledger', d.stars.entries, LEDGER_MAX, (x) => {
    if (typeof x.id !== 'string' || !LEDGER_ID_RE.test(x.id) || (x.kind !== 'earn' && x.kind !== 'spend') || !Number.isInteger(x.n) || x.n < 1 || x.n > 1000) no();
    return { id: x.id, kind: x.kind, who: str(x.who, 30, true), n: x.n, at: at(x.at), by: str(x.by ?? '', 30), label: str(x.label ?? '', 40) };
  });
  const bs = d.stars.base;
  if (bs === null || bs === undefined) plan.base = null;
  else {
    // el saldo base decide los saldos de todos: si está mal, la copia entera no vale
    if (!isObj(bs) || typeof bs.upTo !== 'string' || !Array.isArray(bs.bal) || bs.bal.length > 200) throw bad();
    plan.base = {
      upTo: bs.upTo === '' ? '' : at(bs.upTo),
      bal: bs.bal.map((x) => {
        if (!isObj(x) || !Number.isInteger(x.n) || x.n < 0 || x.n > 1_000_000) throw bad();
        return { k: str(x.k, 90, true), who: str(x.who, 30, true), n: x.n };
      }),
    };
  }
  // v2.5: economía (sección opcional: una copia sin ella no toca la economía). MISMAS reglas que la API (checkEntryCore, checkRecCore, importes, textos).
  if (d.money != null) {
    if (!isObj(d.money)) throw bad();
    const mo = d.money;
    const today = todayMadrid();
    plan.money = true;
    plan.mentry = list('mentry', mo.entries ?? [], MONEY_ENTRY_MAX + 20000, (x) => ({ ...checkEntryCore(x, today), by: str(x.by ?? '', 30), at: at(x.at), archived: x.archived === true }));
    let act = 0;
    plan.mentry = plan.mentry.filter((e) => {
      if (e.archived || ++act <= MONEY_ENTRY_MAX) return true;
      plan.skipped++;
      plan.kept.mentry.add(e.id);
      return false;
    });
    plan.mrec = list('mrec', mo.recurring ?? [], 60, (x) => ({ id: id(x.id), ...checkRecCore(x, today), by: str(x.by ?? '', 30), at: at(x.at) }));
    plan.mgoal = list('mgoal', mo.goals ?? [], 30, (x) => {
      if (!Number.isInteger(x.savedCents) || x.savedCents < 0 || x.savedCents > MONEY_MAX_CENTS) no();
      const hist = x.history === undefined ? [] : Array.isArray(x.history) && x.history.length <= 50 ? x.history : no();
      return {
        id: id(x.id), name: moneyName(x.name, 60), targetCents: cents(x.targetCents),
        deadline: x.deadline == null ? null : validDate(x.deadline) && x.deadline >= MONEY_MIN_DATE ? x.deadline : no(),
        savedCents: x.savedCents,
        history: hist.map((h) => {
          if (!isObj(h) || !Number.isInteger(h.deltaCents) || h.deltaCents === 0 || Math.abs(h.deltaCents) > MONEY_MAX_CENTS) no();
          return { at: at(h.at), deltaCents: h.deltaCents, by: str(h.by ?? '', 30), ...(typeof h.k === 'string' && /^[0-9a-f]{12}$/.test(h.k) ? { k: h.k } : {}) };
        }),
        by: str(x.by ?? '', 30), at: at(x.at),
      };
    });
    if (mo.categories != null) {
      try {
        plan.moneyCats = cleanCategories({ categories: mo.categories });
      } catch {
        plan.skipped++; // categorías antiguas no válidas: se dejan las actuales
      }
    }
  }
  const doc = (key, sec, build) => {
    if (sec == null) return;
    try {
      if (!isObj(sec)) no();
      plan.docs[key] = build(sec);
    } catch {
      plan.skipped++;
      plan.keepDocs.add(key); // documento antiguo no válido: se deja el actual
    }
  };
  const meta = (x) => ({ updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : null, updatedBy: typeof x.updatedBy === 'string' ? x.updatedBy : null });
  doc(EMERGENCY_KEY, d.emergency, (x) => {
    const { updatedAt, updatedBy, ...rest } = x;
    return { ...cleanEmergency(rest), ...meta(x) };
  });
  doc(MEALS_KEY, d.meals, (x) => (isObj(x.meals) ? { meals: cleanMeals(x.meals), ...meta(x) } : no()));
  doc(MODE_KEY, d.mode, (x) => ('vacation' in x ? { vacation: cleanVacation(x.vacation), ...meta(x) } : no()));
  const kids = (name, sec, build) => {
    if (sec == null) return [];
    if (!isObj(sec) || !Array.isArray(sec.kids)) throw bad();
    return list(name, sec.kids.slice(0, 200), MAX_KIDS, (k) => ({ who: cleanKidName(k.who), ...build(k), at: at(k.at) }), (k) => kidKey(k.who));
  };
  plan.school = kids('school', d.school, (k) => ({ days: cleanSchoolDays(k.days) }));
  plan.routines = kids('routines', d.routines, (k) => cleanRoutine({ morning: asArray(k.morning).map((s) => s?.text), evening: asArray(k.evening).map((s) => s?.text), leaveAt: k.leaveAt }));
  return plan;
}

const itemOps = (c, item) => {
  const raw = JSON.stringify(item);
  return { key: keyOf(c, item.id), raw, opts: { ...expirationFor(c, item), ...(byteLen(JSON.stringify(c.meta ? c.meta(item) : item)) <= 900 ? { metadata: c.meta ? c.meta(item) : item } : {}) } };
};

const SNAP_RE = /^\d{8}T\d{6}Z$/;
const PRE_KEEP = 3;
const compactTs = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

// Restaura una copia (o deshace una restauración desde un prerestore:<fecha>): reemplaza colecciones y documentos por lo de la copia (lo que
// sobra se borra, salvo elementos vivos cuyo equivalente en la copia estaba dañado). No toca pegatinas, claves, invitados ni bloqueos.
// KV no tiene transacciones: (1) se valida TODA la copia, (2) al empezar una restauración nueva se guarda lo actual en
// prerestore:<AAAAMMDDThhmmssZ> (cada restauración, el suyo: nunca se pisa; se conservan los 3 últimos) y se anota restore:job (1 h),
// (3) se aplica por tandas (primero escrituras, luego borrados). Si no cabe en una llamada devuelve done:false y se repite la MISMA
// llamada: cada vuelta recalcula la diferencia y converge. Mientras haya una restauración sin terminar no se puede empezar otra distinta.
async function runRestore(env, user, sourceKey, raw, { rollback = false, withMoney = false } = {}) {
  const plan = parseBackup(raw); // si algo está mal, aquí se corta: todavía no se ha escrito nada
  let job = null;
  const jobRaw = await kvGet(env, 'restore:job');
  try {
    job = jobRaw == null ? null : JSON.parse(jobRaw);
  } catch {
    job = null;
  }
  if (job && job.source !== sourceKey) {
    if (!rollback) throw httpError(409, 'Hay otra restauración sin terminar; repítela hasta que acabe (o espera una hora)');
    job = null; // deshacer una restauración a medias es justo para lo que sirve el rollback
  }
  if (!job) {
    quota(user, 'restore', 3, 3600, 'Demasiadas restauraciones; espera un rato'); // solo cuentan las restauraciones nuevas, no las continuaciones
    const id = compactTs();
    const snap = JSON.stringify(await buildExport(env)); // sin economía: restaurar o deshacer nunca toca el dinero que hay
    await kvPut(env, `prerestore:${id}`, snap, { metadata: { bytes: byteLen(snap), source: sourceKey.startsWith('backup:') ? sourceKey.slice(7) : 'rollback' }, expirationTtl: 30 * DAY_S });
    job = { source: sourceKey, by: user, at: new Date().toISOString(), snapshot: id };
    await kvPut(env, 'restore:job', JSON.stringify(job), { expirationTtl: 3600 });
    const pre = asArray((await kvList(env, { prefix: 'prerestore:', limit: 100 }))?.keys).map((k) => k.name).filter((n) => SNAP_RE.test(n.slice(11))).sort();
    for (const old of pre.slice(0, Math.max(0, pre.length - PRE_KEEP))) await kvDel(env, old);
  } else quota(user, 'restore-step', 60, 3600, 'Demasiadas llamadas de restauración; espera un rato');
  const puts = [];
  const dels = [];
  const useMoney = withMoney && plan.money === true; // la economía solo la restaura quien puede verla (MONEY_USERS)
  for (const [name, items] of [['task', plan.task], ['shop', plan.shop], ['event', plan.event], ['prize', plan.prize], ...(useMoney ? [['mrec', plan.mrec], ['mgoal', plan.mgoal]] : [])]) {
    const c = COLLECTIONS[name];
    const now = new Map((name === 'mgoal' ? await listGoals(env, true) : await listItems(env, c)).map((x) => [x.id, x]));
    const want = new Set([...items.map((x) => x.id), ...plan.kept[name]]);
    for (const item of items) if (JSON.stringify(now.get(item.id)) !== JSON.stringify(item)) puts.push(itemOps(c, item));
    for (const id of now.keys()) if (!want.has(id)) dels.push(keyOf(c, id));
  }
  if (useMoney) {
    const liveE = new Map((await readEntries(env, await listPrefixAll(env, MONEY_ENTRY, 6))).map((e) => [e.id, e]));
    const liveA = new Map((await readEntries(env, await listPrefixAll(env, MONEY_ARCH, 25))).map((e) => [e.id, e]));
    const ids = new Set(plan.mentry.map((e) => e.id));
    for (const e of plan.mentry) {
      const [mine, other, prefix, otherPrefix] = e.archived ? [liveA, liveE, MONEY_ARCH, MONEY_ENTRY] : [liveE, liveA, MONEY_ENTRY, MONEY_ARCH];
      const want = entryRaw(e);
      if (!mine.has(e.id) || JSON.stringify(entryRaw(mine.get(e.id))) !== JSON.stringify(want)) puts.push({ key: prefix + e.id, raw: JSON.stringify(want), opts: byteLen(JSON.stringify(want)) <= 900 ? { metadata: want } : {} });
      if (other.has(e.id)) dels.push(otherPrefix + e.id);
    }
    for (const [map, prefix] of [[liveE, MONEY_ENTRY], [liveA, MONEY_ARCH]]) for (const id of map.keys()) if (!ids.has(id) && !plan.kept.mentry.has(id)) dels.push(prefix + id);
    if (plan.moneyCats) {
      let same = false;
      try {
        same = JSON.stringify(JSON.parse(await kvGet(env, MONEY_CFG))?.categories) === JSON.stringify(plan.moneyCats);
      } catch {
        same = false;
      }
      if (!same) puts.push({ key: MONEY_CFG, raw: JSON.stringify({ categories: plan.moneyCats, updatedAt: new Date().toISOString(), updatedBy: user }), opts: {} });
    }
  }
  const L = await readLedger(env);
  const nowL = new Map(L.entries.map((x) => [x.id, x]));
  const wantL = new Set([...plan.ledger.map((x) => x.id), ...plan.kept.ledger]);
  for (const e of plan.ledger) if (JSON.stringify(nowL.get(e.id)) !== JSON.stringify(e)) puts.push({ key: LEDGER_PREFIX + e.id, raw: JSON.stringify(e), opts: { metadata: e } });
  for (const id of nowL.keys()) if (!wantL.has(id)) dels.push(LEDGER_PREFIX + id);
  const docs = [[LEDGER_BASE, plan.base], ...[EMERGENCY_KEY, MEALS_KEY, MODE_KEY].filter((k) => !plan.keepDocs.has(k)).map((k) => [k, plan.docs[k] ?? null])];
  for (const [key, doc] of docs) {
    const cur = await kvGet(env, key);
    if (doc === null) {
      if (cur != null) dels.push(key);
    } else if (cur !== JSON.stringify(doc)) puts.push({ key, raw: JSON.stringify(doc), opts: {} });
  }
  for (const [name, prefix, kids] of [['school', SCHOOL_PREFIX, plan.school], ['routines', ROUTINE_PREFIX, plan.routines]]) {
    const now = new Map(asArray((await kvList(env, { prefix, limit: 100 }))?.keys).map((k) => [k.name, k]));
    const want = new Set([...plan.kept[name]].map((k) => prefix + k));
    for (const k of kids) {
      const key = prefix + kidKey(k.who);
      want.add(key);
      const cur = now.has(key) ? await kvGet(env, key) : null;
      const raw2 = JSON.stringify(prefix === SCHOOL_PREFIX ? k : { who: k.who, morning: k.morning, evening: k.evening, leaveAt: k.leaveAt, at: k.at });
      if (cur !== raw2) puts.push({ key, raw: raw2, opts: {} });
    }
    for (const n of now.keys()) if (!want.has(n)) dels.push(n);
  }
  const ops = [...puts.map((p) => ({ ...p, put: true })), ...dels.map((key) => ({ key, put: false }))];
  const batch = ops.slice(0, Math.max(1, Number(env.RESTORE_BATCH) || 30));
  await inBatches(batch, 10, (o) => (o.put ? kvPut(env, o.key, o.raw, o.opts) : kvDel(env, o.key)));
  const pending = ops.length - batch.length;
  if (pending === 0) await kvDel(env, 'restore:job');
  audit(user, rollback ? 'restore-rollback' : 'restore', { source: sourceKey.startsWith('backup:') ? sourceKey.slice(7) : sourceKey.slice(11), applied: batch.length, pending, skipped: plan.skipped });
  return { ok: true, done: pending === 0, applied: batch.length, pending, skipped: plan.skipped, snapshot: job.snapshot };
}

async function restoreBackup(env, user, body, opts = {}) {
  exact(body, ['date', 'confirm']);
  if (body.confirm !== 'RESTAURAR') throw httpError(400, 'Para restaurar escribe RESTAURAR');
  if (!validDate(body.date)) throw httpError(400, 'Fecha no válida (AAAA-MM-DD)');
  const raw = await kvGet(env, `backup:${body.date}`);
  if (raw == null) throw httpError(404, 'No existe esa copia');
  return { date: body.date, ...(await runRestore(env, user, `backup:${body.date}`, raw, opts)) };
}

// Deshacer una restauración: vuelve al estado guardado justo antes de ella (prerestore:<id>, ver GET /restore/status)
async function rollbackRestore(env, user, body, opts = {}) {
  exact(body, ['snapshot', 'confirm']);
  if (body.confirm !== 'RESTAURAR') throw httpError(400, 'Para restaurar escribe RESTAURAR');
  if (typeof body.snapshot !== 'string' || !SNAP_RE.test(body.snapshot)) throw httpError(400, 'Instantánea no válida');
  const raw = await kvGet(env, `prerestore:${body.snapshot}`);
  if (raw == null) throw httpError(404, 'No existe esa instantánea');
  return { snapshot: body.snapshot, ...(await runRestore(env, user, `prerestore:${body.snapshot}`, raw, { ...opts, rollback: true })) };
}

async function restoreStatus(env) {
  let job = null;
  const jobRaw = await kvGet(env, 'restore:job');
  try {
    job = jobRaw == null ? null : JSON.parse(jobRaw);
  } catch {
    job = null;
  }
  const r = await kvList(env, { prefix: 'prerestore:', limit: 100 });
  const snapshots = asArray(r?.keys)
    .filter((k) => SNAP_RE.test(k.name.slice(11)))
    .map((k) => ({ id: k.name.slice(11), bytes: Number(k.metadata?.bytes) || null, source: typeof k.metadata?.source === 'string' ? k.metadata.source : null }))
    .sort((a, b) => (a.id < b.id ? 1 : -1));
  return { job: job && { source: String(job.source ?? '').replace(/^backup:/, ''), by: job.by ?? null, at: job.at ?? null, snapshot: job.snapshot ?? null }, snapshots };
}

// ---- Avisos programados (Cron) ----

function madridNow(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), dow: p.weekday };
}

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DAYS_ES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const dayName = (date) => DAYS_ES[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
const fmtEvent = (e) => `• ${dayName(e.date)} ${e.date.slice(8)}/${e.date.slice(5, 7)}${TIME_RE.test(e.time ?? '') ? ` a las ${e.time}` : ''}: ${e.kind === 'birthday' ? 'Cumpleaños de ' : e.kind === 'maintenance' ? 'Revisión: ' : ''}${mailSafe(e.title)}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function shoppingMail(items) {
  const low = items.filter((x) => x.low);
  if (!low.length) return { subject: 'Compra del martes: nada pendiente', text: 'Esta semana no hay nada marcado como «se acaba».' };
  return { subject: `Compra del martes (${plural(low.length, 'producto', 'productos')})`, text: `Lista de la compra:\n\n${low.map((x) => `☐ ${mailSafe(x.name)}`).join('\n')}\n` };
}

// Líneas del cole para el correo de las 22:00: solo nombre de pila, asignaturas y material (nada de la ficha ni de estrellas)
function schoolLines(kids, names = true) {
  return asArray(kids)
    .map((k) => {
      const bits = [];
      if (k.subjects?.length) bits.push(`${k.subjects.map(mailSafe).join(', ')}.`);
      if (k.gear?.length) bits.push(`Llevar: ${k.gear.map(mailSafe).join(', ')}.`);
      return bits.length ? `Mañana${names ? ` ${mailSafe(k.who)}` : ''}: ${bits.join(' ')}` : null; // SCHOOL_MAIL_NAMES=off: sin nombre
    })
    .filter(Boolean);
}

function remindersMail(date, dow, events, tasks, items, school = [], names = true) {
  const parts = [];
  // Cada día cuenta con sus repeticiones; una fecha imposible guardada no debe salir con un día falso
  const on = (d) => events.filter((e) => occursOn(e, d)).map((e) => ({ ...e, date: d }));
  const tomorrow = on(addDays(date, 1));
  if (tomorrow.length) parts.push(`Mañana:\n${tomorrow.map(fmtEvent).join('\n')}`);
  const cole = schoolLines(school, names);
  if (cole.length) parts.push(cole.join('\n'));
  if (dow === 'Sun') {
    const week = [2, 3, 4, 5, 6, 7].flatMap((n) => on(addDays(date, n)));
    if (week.length) parts.push(`Resto de la semana:\n${week.map(fmtEvent).join('\n')}`);
    // Revisiones (mantenimiento) en los próximos 30 días: una línea por revisión, con su primera fecha
    const ahead = events
      .filter((e) => e.kind === 'maintenance')
      .map((e) => {
        for (let n = 1; n <= 30; n++) if (occursOn(e, addDays(date, n))) return { ...e, date: addDays(date, n), n };
        return null;
      })
      .filter(Boolean)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (ahead.length) parts.push(`Revisiones en los próximos 30 días:\n${ahead.map((e) => `${fmtEvent(e)} (${e.n === 1 ? 'mañana' : `en ${e.n} días`})`).join('\n')}`);
    const open = tasks.filter((t) => !t.done);
    if (open.length) {
      const line = (t) => `• ${mailSafe(t.who)}: ${mailSafe(t.text)}${validDate(t.date) ? ` (${t.date.slice(8)}/${t.date.slice(5, 7)})` : Number.isInteger(t.day) && t.day >= 0 && t.day <= 6 ? ` (${DAYS_ES[t.day]})` : ''}`;
      parts.push(`Tareas pendientes:\n${open.map(line).join('\n')}`);
    }
    const low = items.filter((x) => x.low);
    if (low.length) parts.push(`Compra marcada: ${low.map((x) => mailSafe(x.name)).join(', ')}`);
  }
  if (!parts.length) return null;
  return { subject: dow === 'Sun' ? 'Resumen de la semana' : 'Recordatorio para mañana', text: parts.join('\n\n') + '\n' };
}

async function sendMail(env, { subject, text }) {
  const to = String(env.NOTIFY_EMAILS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!to.length || !env.MAIL_API_KEY || !env.MAIL_FROM) throw httpError(500, 'Falta configurar NOTIFY_EMAILS, MAIL_API_KEY y MAIL_FROM');
  const provider = String(env.MAIL_PROVIDER || 'brevo').toLowerCase();
  const test = env.ALLOW_TEST_URLS === '1' && env.MAIL_BASE_URL;
  let req;
  if (provider === 'brevo') {
    req = [
      test || 'https://api.brevo.com/v3/smtp/email',
      {
        method: 'POST',
        headers: { 'api-key': env.MAIL_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: { email: env.MAIL_FROM, name: 'Casa' }, to: to.map((email) => ({ email })), subject, textContent: text }),
      },
    ];
  } else if (provider === 'resend') {
    req = [
      test || 'https://api.resend.com/emails',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.MAIL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM, to, subject, text }),
      },
    ];
  } else {
    throw httpError(500, 'MAIL_PROVIDER debe ser brevo o resend');
  }
  let res;
  try {
    res = await fetchT(req[0], req[1], 10_000);
  } catch (e) {
    throw httpError(502, e?.name === 'TimeoutError' ? 'El servicio de correo tarda demasiado en responder' : 'No se pudo contactar con el servicio de correo');
  }
  if (!res.ok) throw httpError(502, `El servicio de correo respondió ${res.status}`);
}

const sentHere = new Map(); // clave sent:… -> caduca (ms): por si KV no deja guardar la marca, no se reenvía desde esta instancia
const sending = new Map(); // clave sent:… -> Promise: dos ejecuciones solapadas no mandan dos correos

// El cron dispara cada 10 minutos (15 y 16 UTC los martes; 20 y 21 UTC cada día); solo actúa cuando en Madrid es la hora 17 (martes)
// o la 22. Si el envío falla no se marca nada y el siguiente disparo (10 min después, misma hora) lo reintenta.
async function runScheduled(env, now = new Date()) {
  const { date, hour, dow } = madridNow(now);
  const sent = [];
  const once = (kind, build, deliver = (mail) => sendMail(env, mail)) => {
    const key = `sent:${kind}:${date}`;
    if ((sentHere.get(key) ?? 0) > Date.now()) return Promise.resolve();
    if (sending.has(key)) return sending.get(key);
    const p = (async () => {
      if (await kvGet(env, key)) return; // si KV falla aquí sube el error: no se envía nada a ciegas
      const mail = await build(); // idem: un fallo de lectura de los datos nunca produce un correo «vacío»
      if (!mail) return;
      await deliver(mail);
      sentHere.set(key, Date.now() + 3 * DAY * 1000);
      sent.push(kind);
      audit('cron', kind);
      for (let i = 0; i < 3; i++) {
        try {
          await kvPut(env, key, '1', { expirationTtl: 3 * DAY });
          return;
        } catch (e) {
          if (i === 2) audit('cron', 'sent-sin-marcar', { kind }); // el correo salió: no se relanza el error (provocaría un reenvío)
        }
      }
    })().finally(() => sending.delete(key));
    sending.set(key, p);
    return p;
  };
  // Cada tarea se intenta aunque otra falle (un fallo del correo no debe impedir la copia, ni al revés); el primer error se relanza al final
  const errors = [];
  const attempt = async (fn) => {
    try {
      await fn();
    } catch (e) {
      errors.push(e);
    }
  };
  if (dow === 'Tue' && hour === 17) await attempt(() => once('shopping', async () => shoppingMail(await listShop(env))));
  if (hour === 22) {
    await attempt(() =>
      once('reminders', async () => {
        const events = await listEvents(env);
        const sunday = dow === 'Sun';
        const school = (await schoolTomorrow(env, now)).kids; // vacío si mañana no es lectivo o hay modo vacaciones
        return remindersMail(date, dow, events, sunday ? await listTasks(env) : [], sunday ? await listShop(env) : [], school, String(env.SCHOOL_MAIL_NAMES ?? 'on').trim().toLowerCase() !== 'off');
      }),
    );
    // Copia semanal (domingo ~22:00 Madrid) dentro del mismo disparador diario: no hace falta otro cron. Se conservan las 4 últimas.
    await attempt(() => archiveOldMoney(env, date)); // economía: archivar movimientos de más de 24 meses (de 20 en 20)
    if (dow === 'Sun') await attempt(() => once('backup', async () => ({ date }), () => saveBackup(env, date)));
  }
  if (errors.length) throw errors[0];
  return sent;
}

// ---- Rutas ----

async function readBody(request, max = 4096) {
  if (Number(request.headers.get('content-length')) > max * 4) throw httpError(413, 'Petición demasiado grande');
  const text = await request.text();
  if (text.length > max) throw httpError(413, 'Petición demasiado grande');
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    throw httpError(400, 'JSON no válido');
  }
}

// Rutas que REEMPLAZAN un documento: el cuerpo debe ser un objeto con datos (un cuerpo vacío, null, [], "x" o 5 ya no borra nada)
async function readObject(request, max = 4096) {
  if (Number(request.headers.get('content-length')) > max * 4) throw httpError(413, 'Petición demasiado grande');
  const text = await request.text();
  if (text.length > max) throw httpError(413, 'Petición demasiado grande');
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    throw httpError(400, 'JSON no válido');
  }
  if (!isObj(v) || Object.keys(v).length === 0) throw httpError(400, 'El cuerpo debe ser un objeto con datos');
  return v;
}

const OK = () => json({ ok: true });
const MAIL_PER_HOUR = 3;

// [método, patrón, función({ request, env, user, m, cfg })]. Si el patrón coincide pero el método no -> 405 con Allow.
const ROUTES = [
  ['GET', /^\/me$/, ({ user }) => json({ user })],
  ['GET', /^\/weather$/, ({ env }) => getWeather(env).then((w) => json(w))],

  ['GET', /^\/scenes$/, ({ cfg }) => listScenes(cfg()).then((scenes) => json({ scenes }))],
  [
    'POST',
    /^\/scenes\/([^/]+)\/run$/,
    async ({ cfg, user, m }) => {
      let sceneId;
      try {
        sceneId = decodeURIComponent(m[1]);
      } catch {
        throw httpError(400, 'Id de escena no válido');
      }
      await triggerScene(cfg(), sceneId);
      audit(user, 'scene', { scene: sceneId });
      return OK();
    },
  ],


  [
    'POST',
    /^\/stickers$/,
    async ({ request, cfg, env, user }) => {
      const sticker = await createSticker(cfg(), env, user, await readBody(request));
      audit(user, 'sticker+', { sticker: await codeTag(sticker.code), name: sticker.name });
      return json({ sticker }, 201);
    },
  ],
  ['GET', /^\/stickers$/, ({ env }) => listStickers(env).then((stickers) => json({ stickers }))],
  [
    'DELETE',
    /^\/stickers\/([^/]+)$/,
    async ({ env, user, m }) => {
      await readSticker(env, m[1]); // 404 genérico si el formato es malo o no existe
      await kvDel(env, STICKER_PREFIX + m[1]);
      audit(user, 'sticker-', { sticker: await codeTag(m[1]) });
      return OK();
    },
  ],
  ['POST', /^\/stickers\/([^/]+)\/run$/, ({ cfg, env, user, m }) => runSticker(cfg(), env, user, m[1])],

  ['GET', /^\/devices$/, ({ cfg, env }) => visibleDevices(cfg(), env).then((devices) => json({ devices }))],
  [
    'GET',
    /^\/devices\/([^/]+)\/state$/,
    async ({ cfg, env, m }) => {
      if (!ID_RE.test(m[1])) throw httpError(400, 'Id de dispositivo no válido');
      await assertAllowed(cfg(), env, [m[1]]);
      return json(await deviceState(cfg(), m[1]));
    },
  ],
  [
    'POST',
    /^\/devices\/([^/]+)\/set$/,
    async ({ request, cfg, env, user, m }) => {
      if (!ID_RE.test(m[1])) throw httpError(400, 'Id de dispositivo no válido');
      const body = await readBody(request);
      await setDevice(cfg(), env, m[1], body.code, body.value);
      audit(user, 'set', { device: m[1], code: body.code, value: body.value });
      return OK();
    },
  ],
  [
    'POST',
    /^\/commands$/,
    async ({ request, cfg, env, user }) => {
      const body = await readBody(request);
      const { firstStatus, ...result } = await runCommands(cfg(), env, body);
      audit(user, 'command', { action: body.action, devices: body.deviceIds, failed: result.failed.length });
      return result.ok === 0 ? json({ error: result.failed[0].error, ...result }, firstStatus) : json(result);
    },
  ],

  ['GET', /^\/tasks$/, ({ env }) => listTasks(env).then((tasks) => json({ tasks }))],
  [
    'POST',
    /^\/tasks$/,
    async ({ request, env, user }) => {
      const { item, created } = await createTask(env, user, await readBody(request));
      if (created) audit(user, 'task+', { id: item.id });
      return json({ task: item }, created ? 201 : 200);
    },
  ],
  [
    'PATCH',
    /^\/tasks\/([\w-]{8,40})$/,
    async ({ request, env, user, m }) => {
      const task = await updateTask(env, m[1], await readBody(request));
      audit(user, 'task~', { id: m[1] });
      return json({ task: Number.isInteger(task.stars) ? task : { ...task, stars: 0 } });
    },
  ],
  [
    'DELETE',
    /^\/tasks\/([\w-]{8,40})$/,
    async ({ env, user, m }) => {
      await removeItem(env, COLLECTIONS.task, m[1]);
      audit(user, 'task-', { id: m[1] });
      return OK();
    },
  ],

  ['GET', /^\/shopping$/, ({ env }) => listShop(env).then((items) => json({ items }))],
  [
    'POST',
    /^\/shopping\/items$/,
    async ({ request, env, user }) => {
      const { item, created } = await addShopItem(env, await readBody(request));
      if (created) audit(user, 'shop+', { id: item.id });
      return json({ item }, created ? 201 : 200);
    },
  ],
  [
    'POST',
    /^\/shopping\/bought$/,
    async ({ env, user }) => {
      await shopBought(env);
      audit(user, 'shop-bought');
      return OK();
    },
  ],
  ['PATCH', /^\/shopping\/items\/([\w-]{8,40})$/, async ({ request, env, m }) => json({ item: await patchShopItem(env, m[1], await readBody(request)) })],
  [
    'DELETE',
    /^\/shopping\/items\/([\w-]{8,40})$/,
    async ({ env, m }) => {
      await removeItem(env, COLLECTIONS.shop, m[1]);
      return OK();
    },
  ],

  ['GET', /^\/events$/, ({ env }) => listEvents(env).then((events) => json({ events }))],
  [
    'POST',
    /^\/events$/,
    async ({ request, env, user }) => {
      const { item, created } = await addEvent(env, user, await readBody(request));
      if (created) audit(user, 'event+', { id: item.id });
      return json({ event: item }, created ? 201 : 200);
    },
  ],
  [
    'DELETE',
    /^\/events\/([\w-]{8,40})$/,
    async ({ env, user, m }) => {
      await deleteEvent(env, m[1]);
      audit(user, 'event-', { id: m[1] });
      return OK();
    },
  ],

  // ---- v2.4: estrellas y premios ----
  [
    'POST',
    /^\/tasks\/([\w-]{8,40})\/approve$/,
    async ({ request, env, user, m }) => {
      exact(await readBody(request), []);
      const r = await approveTask(env, user, m[1]);
      if (r.awarded) audit(user, 'task-approve', { id: m[1], stars: r.stars });
      return json(r);
    },
  ],
  ['GET', /^\/stars$/, ({ env }) => starsView(env).then((v) => json(v))],
  ['GET', /^\/prizes$/, ({ env }) => listItems(env, COLLECTIONS.prize).then((prizes) => json({ prizes }))],
  [
    'POST',
    /^\/prizes$/,
    async ({ request, env, user }) => {
      const { item, created } = await createPrize(env, user, await readBody(request));
      if (created) audit(user, 'prize+', { id: item.id });
      return json({ prize: item }, created ? 201 : 200);
    },
  ],
  [
    'DELETE',
    /^\/prizes\/([\w-]{8,40})$/,
    async ({ env, user, m }) => {
      await removeItem(env, COLLECTIONS.prize, m[1]);
      audit(user, 'prize-', { id: m[1] });
      return OK();
    },
  ],
  [
    'POST',
    /^\/prizes\/([\w-]{8,40})\/redeem$/,
    async ({ request, env, user, m }) => {
      quota(user, 'redeem', 10, 60, 'Demasiados canjes; espera un minuto');
      const r = await redeemPrize(env, user, m[1], await readBody(request));
      audit(user, 'prize-redeem', { prize: m[1], cost: r.prize.cost });
      return json(r);
    },
  ],

  // ---- v2.4: ficha de emergencia y enlace de invitado ----
  [
    'GET',
    /^\/emergency$/,
    async ({ env }) => json({ emergency: (await getDoc(env, EMERGENCY_KEY)) ?? emptyEmergency(), guestEnabled: guestOn(env) }),
  ],
  [
    'PUT',
    /^\/emergency$/,
    async ({ request, env, user }) => {
      quota(user, 'emergency-put', 10, 3600, 'Demasiados cambios en la ficha; espera un rato');
      const doc = { ...cleanEmergency(await readObject(request, 16384)), updatedAt: new Date().toISOString(), updatedBy: user };
      const prev = await kvGet(env, EMERGENCY_KEY); // red de seguridad: la ficha anterior se guarda 30 días (emergency:prev)
      if (prev != null) await kvPut(env, 'emergency:prev', prev, { expirationTtl: 30 * DAY_S });
      await putDoc(env, EMERGENCY_KEY, doc);
      audit(user, 'emergency~');
      return json({ emergency: doc });
    },
  ],
  [
    'POST',
    /^\/emergency\/share$/,
    async ({ request, env, user }) => {
      quota(user, 'share', 6, 3600, 'Demasiados enlaces creados; espera un rato');
      const link = await createGuestLink(env, user, request, await readBody(request));
      audit(user, 'emergency-share+', { link: link.id, hours: link.hours });
      return json({ link }, 201);
    },
  ],
  [
    'GET',
    /^\/emergency\/share$/,
    async ({ env }) => json({ enabled: guestOn(env), links: (await activeGuests(env)).map(guestView).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)) }),
  ],
  [
    'DELETE',
    /^\/emergency\/share\/([^/]+)$/,
    async ({ env, user, m }) => {
      const id = await revokeGuestLink(env, m[1]);
      audit(user, 'emergency-share-', { link: id });
      return OK();
    },
  ],

  // ---- v2.4: bloqueo de claves ----
  [
    'POST',
    /^\/me\/block$/,
    async ({ request, env, user, keys, keyHash }) => {
      quota(user, 'block', 10, 3600, 'Demasiados bloqueos; espera un rato');
      const body = await readBody(request);
      exact(body, ['user']);
      await setBlocked(env, keys, user, keyHash, body.user, true);
      audit(user, 'block', { target: body.user });
      return json({ ok: true, user: body.user });
    },
  ],
  [
    'DELETE',
    /^\/me\/block\/([^/]+)$/,
    async ({ env, user, keys, keyHash, m }) => {
      quota(user, 'block', 10, 3600, 'Demasiados bloqueos; espera un rato');
      let target;
      try {
        target = decodeURIComponent(m[1]);
      } catch {
        throw httpError(400, 'Nombre no válido');
      }
      await setBlocked(env, keys, user, keyHash, target, false);
      audit(user, 'unblock', { target });
      return OK();
    },
  ],
  ['GET', /^\/me\/blocked$/, async ({ env, keys }) => json({ blocked: await listBlocked(env, keys) })],

  // ---- v2.4: copias de seguridad ----
  [
    'GET',
    /^\/export$/,
    async ({ env, user }) => {
      quota(user, 'export', 6, 3600, 'Demasiadas copias pedidas; espera un rato');
      const exp = await buildExport(env, { money: moneyAllowed(env, user) });
      audit(user, 'export');
      return json(exp, 200, { 'Content-Disposition': `attachment; filename="lar-copia-${exp.exportedAt.slice(0, 10)}.json"` });
    },
  ],
  ['GET', /^\/backups$/, ({ env }) => listBackups(env).then((v) => json(v))],
  [
    'POST',
    /^\/restore$/,
    async ({ request, env, user }) => {
      return json(await restoreBackup(env, user, await readBody(request), { withMoney: moneyAllowed(env, user) }));
    },
  ],
  ['GET', /^\/restore\/status$/, ({ env }) => restoreStatus(env).then((v) => json(v))],
  ['POST', /^\/restore\/rollback$/, async ({ request, env, user }) => json(await rollbackRestore(env, user, await readBody(request), { withMoney: moneyAllowed(env, user) }))],

  // ---- v2.4: horario del cole ----
  [
    'GET',
    /^\/school$/,
    async ({ env }) => json({ kids: (await listKeyed(env, SCHOOL_PREFIX)).map(kidSchool) }),
  ],
  ['GET', /^\/school\/tomorrow$/, ({ env }) => schoolTomorrow(env).then((v) => json(v))],
  [
    'PUT',
    /^\/school\/([^/]+)$/,
    async ({ request, env, user, m }) => {
      const who = pathKid(m[1]);
      const kid = await putSchoolKid(env, who, await readObject(request, 16384));
      audit(user, 'school~');
      return json({ kid: kidSchool(kid) });
    },
  ],
  [
    'DELETE',
    /^\/school\/([^/]+)$/,
    async ({ env, user, m }) => {
      await delKid(env, SCHOOL_PREFIX, pathKid(m[1]));
      audit(user, 'school-');
      return OK();
    },
  ],

  // ---- v2.4: rutinas ----
  ['GET', /^\/routines$/, async ({ env }) => json({ kids: (await listKeyed(env, ROUTINE_PREFIX)).map(kidRoutine) })],
  ['GET', /^\/routines\/today$/, ({ env }) => routinesToday(env).then((v) => json(v))],
  [
    'PUT',
    /^\/routines\/([^/]+)$/,
    async ({ request, env, user, m }) => {
      const who = pathKid(m[1]);
      const kid = await putKid(env, ROUTINE_PREFIX, who, await readObject(request, 16384), cleanRoutine, 'las rutinas');
      audit(user, 'routine~');
      return json({ kid: kidRoutine(kid) });
    },
  ],
  [
    'DELETE',
    /^\/routines\/([^/]+)$/,
    async ({ env, user, m }) => {
      await delKid(env, ROUTINE_PREFIX, pathKid(m[1]));
      audit(user, 'routine-');
      return OK();
    },
  ],
  [
    'POST',
    /^\/routines\/([^/]+)\/check$/,
    async ({ request, env, m }) => {
      await checkRoutine(env, pathKid(m[1]), await readBody(request));
      return OK();
    },
  ],

  // ---- v2.4: comidas ----
  ['GET', /^\/meals$/, async ({ env }) => json({ meals: await getMeals(env) })],
  [
    'PUT',
    /^\/meals$/,
    async ({ request, env, user }) => {
      const doc = { meals: cleanMeals(await readObject(request, 16384)), updatedAt: new Date().toISOString(), updatedBy: user };
      await putDoc(env, MEALS_KEY, doc);
      audit(user, 'meals~');
      return json({ meals: doc.meals });
    },
  ],
  [
    'POST',
    /^\/meals\/to-shopping$/,
    async ({ request, env, user }) => {
      const r = await mealsToShopping(env, await readBody(request));
      audit(user, 'meals-to-shopping', { added: r.added.length, marked: r.marked.length });
      return json(r);
    },
  ],

  // ---- v2.4: modo vacaciones ----
  ['GET', /^\/mode$/, async ({ env }) => json({ vacation: (await getMode(env)).vacation })],
  [
    'PUT',
    /^\/mode$/,
    async ({ request, env, user }) => {
      const body = await readBody(request);
      exact(body, ['vacation']);
      if (!('vacation' in body)) throw httpError(400, 'Falta indicar las vacaciones (o null para quitarlas)');
      const doc = { vacation: cleanVacation(body.vacation), updatedAt: new Date().toISOString(), updatedBy: user };
      await putDoc(env, MODE_KEY, doc);
      audit(user, 'mode~');
      return json({ vacation: doc.vacation });
    },
  ],

  // ---- v2.5: economía familiar (ver API-v2.5-money.md) ----
  [
    'GET',
    /^\/money\/entries$/,
    async ({ request, env, user }) => {
      const q = queryOk(request, ['month']);
      const today = todayMadrid();
      const ym = moneyMonth(q.has('month') ? q.get('month') : undefined, today);
      const entries = (await monthEntries(env, ym, today)).map(entryRaw);
      audit(user, 'money-read', { route: 'entries' });
      return json({ month: ym, entries, count: entries.length });
    },
  ],
  ['POST', /^\/money\/entries$/, async ({ request, env, user }) => idempotent(env, user, request, await readBody(request), 'entry', (b, h) => addMoneyEntry(env, user, b, h))],
  [
    'DELETE',
    /^\/money\/entries\/([^/]+)$/,
    async ({ env, user, m }) => {
      await deleteMoneyEntry(env, user, m[1]);
      return OK();
    },
  ],
  ['GET', /^\/money\/categories$/, async ({ env, user }) => { audit(user, 'money-read', { route: 'categories' }); return json({ categories: await getMoneyCats(env), max: MONEY_CAT_MAX }); }],
  [
    'PUT',
    /^\/money\/categories$/,
    async ({ request, env, user }) => {
      const categories = cleanCategories(await readObject(request, 8192));
      await putDoc(env, MONEY_CFG, { categories, updatedAt: new Date().toISOString(), updatedBy: user });
      audit(user, 'money-cat~');
      return json({ categories, max: MONEY_CAT_MAX });
    },
  ],
  [
    'GET',
    /^\/money\/recurring$/,
    async ({ env, user }) => {
      audit(user, 'money-read', { route: 'recurring' });
      const today = todayMadrid();
      const list = await listItems(env, COLLECTIONS.mrec);
      const yearly = list.filter((r) => r.active === true && r.kind === 'expense').reduce((s, r) => s + recAnnual(r), 0);
      return json({ recurring: list.map((r) => recView(r, today)), totals: { monthlyCents: Math.round(yearly / 12), yearlyCents: yearly }, max: COLLECTIONS.mrec.max });
    },
  ],
  ['POST', /^\/money\/recurring$/, async ({ request, env, user }) => idempotent(env, user, request, await readBody(request), 'rec', (b, h) => addRecurring(env, user, b, h))],
  [
    'PATCH',
    /^\/money\/recurring\/([^/]+)$/,
    async ({ request, env, user, m }) => {
      if (!ITEM_ID_RE.test(m[1])) throw httpError(404, COLLECTIONS.mrec.none);
      return json({ recurring: await patchRecurring(env, user, m[1], await readBody(request)) });
    },
  ],
  [
    'DELETE',
    /^\/money\/recurring\/([^/]+)$/,
    async ({ env, user, m }) => {
      if (!ITEM_ID_RE.test(m[1])) throw httpError(404, COLLECTIONS.mrec.none);
      await removeItem(env, COLLECTIONS.mrec, m[1]);
      audit(user, 'money-rec-');
      return OK();
    },
  ],
  [
    'GET',
    /^\/money\/goals$/,
    async ({ env, user }) => {
      audit(user, 'money-read', { route: 'goals' });
      const today = todayMadrid();
      return json({ goals: (await listGoals(env, true)).map((g) => goalView(g, today)), max: COLLECTIONS.mgoal.max });
    },
  ],
  ['POST', /^\/money\/goals$/, async ({ request, env, user }) => idempotent(env, user, request, await readBody(request), 'goal', (b, h) => addGoal(env, user, b, h))],
  [
    'PATCH',
    /^\/money\/goals\/([^/]+)$/,
    async ({ request, env, user, m }) => {
      if (!ITEM_ID_RE.test(m[1])) throw httpError(404, COLLECTIONS.mgoal.none);
      return json({ goal: await patchGoal(env, user, m[1], await readBody(request)) });
    },
  ],
  [
    'DELETE',
    /^\/money\/goals\/([^/]+)$/,
    async ({ env, user, m }) => {
      if (!ITEM_ID_RE.test(m[1])) throw httpError(404, COLLECTIONS.mgoal.none);
      await removeItem(env, COLLECTIONS.mgoal, m[1]);
      audit(user, 'money-goal-');
      return OK();
    },
  ],
  [
    'POST',
    /^\/money\/goals\/([^/]+)\/contribute$/,
    async ({ request, env, user, m }) => {
      if (!ITEM_ID_RE.test(m[1])) throw httpError(404, COLLECTIONS.mgoal.none);
      return idempotent(env, user, request, await readBody(request), `contribute:${m[1]}`, (b) => contributeGoal(env, user, m[1], b));
    },
  ],
  [
    'GET',
    /^\/money\/summary$/,
    async ({ request, env, user }) => {
      const q = queryOk(request, ['month']);
      const today = todayMadrid();
      audit(user, 'money-read', { route: 'summary' });
      return json(await moneySummary(env, moneyMonth(q.has('month') ? q.get('month') : undefined, today), today));
    },
  ],
  [
    'GET',
    /^\/money\/export\.csv$/,
    async ({ request, env, user }) => {
      const q = queryOk(request, ['month']);
      quota(user, 'money-csv', 6, 3600, 'Demasiadas exportaciones; espera un rato');
      const today = todayMadrid();
      const ym = q.has('month') ? moneyMonth(q.get('month'), today) : null;
      const entries = ym ? await monthEntries(env, ym, today) : await allEntries(env);
      audit(user, 'money-export');
      return new Response(moneyCsv(entries), { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="lar-economia-${ym ?? 'completo'}.csv"` } });
    },
  ],

  [
    'POST',
    /^\/notify\/test$/,
    async ({ env, user }) => {
      const id = `${user}:mail`;
      if (peek(hits, id) >= MAIL_PER_HOUR) return tooMany(`Máximo ${MAIL_PER_HOUR} correos de prueba por hora`, 3600);
      bump(hits, id, 3600 * 1000); // se reserva el cupo y se devuelve si el envío falla (un correo sin configurar no gasta cupo)
      try {
        await sendMail(env, { subject: 'Prueba del panel de casa', text: 'Si lees esto, los correos funcionan.' });
      } catch (e) {
        unbump(hits, id);
        throw e;
      }
      audit(user, 'mail-test');
      return OK();
    },
  ],
];

const TUYA_PATH = /^\/(devices|commands|scenes|stickers\/[^/]+\/run)(\/|$)/;

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (path === '/health' && (method === 'GET' || method === 'HEAD')) return method === 'HEAD' ? secure(new Response(null, { status: 200 })) : json({ ok: true });

  // Página pública de invitado (opcional, EMERGENCY_GUEST=on): no usa la clave de la app; su propio límite por IP y mismo 404 para todo
  const g = path.match(/^\/g\/([^/]*)$/);
  if (g) return guestPage(request, env, g[1]);

  const keys = parseKeys(env); // configuración inválida: 503 genérico (sin decir qué falta a quien aún no se ha identificado)
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  // El intento se cuenta ANTES de comprobar la clave (una ráfaga simultánea no se cuela) y se devuelve si la clave es buena
  if (bump(failures, ip, 10 * 60 * 1000) > 10) return tooMany('Demasiados intentos; espera unos minutos', 600);
  if (env.RL_AUTH) {
    const ok = await env.RL_AUTH.limit({ key: ip }).then((r) => r.success, () => true);
    if (!ok) return tooMany('Demasiados intentos; espera un minuto', 60);
  }
  const found = await identify(request, keys);
  let blocked = false;
  if (found) {
    try {
      blocked = await isRevoked(env, found.hash);
    } catch (e) {
      unbump(failures, ip); // KV caído: no es culpa de quien llama
      throw e;
    }
  }
  if (!found || blocked) {
    // Una clave bloqueada recibe EXACTAMENTE la misma respuesta que una clave mala, y cuenta como fallo
    audit('auth', 'fail', { ip: (await sha256(ip + (env.LOG_SALT ?? ''))).slice(0, 10), ...(blocked ? { blocked: found.user } : {}) });
    if (blocked) {
      // El límite de una clave bloqueada es POR CLAVE, no por IP: un móvil bloqueado que insiste no deja sin servicio a los demás de la misma IP
      unbump(failures, ip);
      if (bump(hits, `blocked:${found.hash.slice(0, 16)}`, 60_000) > 20) return tooMany('Demasiadas peticiones; espera un minuto', 60);
    }
    return json({ error: 'Clave de acceso incorrecta' }, 401);
  }
  const user = found.user;
  unbump(failures, ip);
  if (bump(hits, user, 60 * 1000) > 120) return tooMany('Demasiadas peticiones; espera un minuto', 60);
  if (TUYA_PATH.test(path) && bump(hits, `${user}:tuya`, 60 * 1000) > (Number(env.TUYA_MAX_PER_MIN) || 30)) {
    return tooMany('Demasiadas órdenes; espera un minuto', 60);
  }

  // Economía: solo MONEY_USERS (403 genérico en cualquier ruta /money/*, exista o no) y límite de tasa más estricto
  if (/^\/money(\/|$)/.test(path)) {
    if (!moneyAllowed(env, user)) return json({ error: MSG_MONEY_403 }, 403);
    if (bump(hits, `${user}:money`, 60 * 1000) > 40) return tooMany('Demasiadas peticiones de economía; espera un minuto', 60);
    if (method !== 'GET' && bump(hits, `${user}:money-w`, 60 * 1000) > 20) return tooMany('Demasiados cambios de economía; espera un minuto', 60);
  }

  let cfgCache;
  const cfg = () => (cfgCache ??= tuyaConfig(env));
  const allowed = [];
  for (const [verb, re, fn] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    if (verb === method) return fn({ request, env, user, m, cfg, keys, keyHash: found.hash });
    allowed.push(verb);
  }
  if (allowed.length) return json({ error: 'Método no permitido' }, 405, { Allow: [...new Set(allowed)].join(', ') });
  return json({ error: 'No encontrado' }, 404);
}

// ---- CORS para la versión web (opcional: WEB_ORIGINS) ----
// Lista de orígenes EXACTOS (esquema + host + puerto, sin ruta). «*», rutas y esquemas que no sean http(s) se ignoran. Sin lista = sin CORS.
function webOrigins(env) {
  return String(env.WEB_ORIGINS ?? '').split(',').map((o) => o.trim()).filter((o) => /^https?:\/\/[^/*\s?#]+$/i.test(o));
}
const corsOrigin = (request, env) => {
  const o = request.headers.get('origin');
  return o && webOrigins(env).includes(o) ? o : null; // comparación exacta (sin distinguir nada más): «null» o un subdominio parecido NO valen
};
// Solo respuestas con origen permitido; nunca en /g/* (página de invitado)
function withCors(res, origin) {
  if (!origin) return res;
  res.headers.set('Access-Control-Allow-Origin', origin);
  res.headers.set('Vary', 'Origin');
  res.headers.set('Access-Control-Allow-Headers', 'x-api-key, content-type, idempotency-key');
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.headers.set('Access-Control-Max-Age', '86400');
  res.headers.set('Access-Control-Expose-Headers', 'retry-after, content-disposition');
  res.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return res;
}
// Preflight: no exige clave; solo si hay lista y el origen está en ella (si no, 403 sin cabeceras CORS). Límite de tasa propio por IP.
function preflight(request, env) {
  const origin = corsOrigin(request, env);
  if (!origin) return secure(json({ error: 'Origen no permitido' }, 403));
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  if (bump(hits, `options:${ip}`, 60 * 1000) > 60) return withCors(tooMany('Demasiadas peticiones; espera un minuto', 60), origin);
  return withCors(secure(new Response(null, { status: 204 })), origin);
}

export default {
  async fetch(request, env) {
    const isGuest = /^\/g\//.test(new URL(request.url).pathname);
    const origin = isGuest ? null : corsOrigin(request, env);
    if (request.method === 'OPTIONS' && !isGuest && webOrigins(env).length) return preflight(request, env);
    try {
      return withCors(secure(await handle(request, env)), origin);
    } catch (e) {
      // Solo se enseñan los mensajes propios (en español); un fallo interno de JS o de una librería nunca llega al cliente
      if (e?.status) return withCors(secure(json({ error: e.message }, e.status, e.status === 503 ? { 'Retry-After': '5' } : e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {})), origin);
      console.error('Error interno: ' + (e?.stack ?? e));
      return withCors(secure(json({ error: 'Error del servidor' }, 500)), origin);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runScheduled(env).catch((e) => audit('cron', 'error', { message: e?.message })));
  },
  runScheduled, // para pruebas
};
