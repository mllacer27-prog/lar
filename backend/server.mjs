// Servidor mínimo que firma las peticiones a la API de Tuya (SmartLife) y expone
// solo lo que la app necesita: listar escenas y ejecutarlas. Sin dependencias.
// Requiere Node 18 o superior.
import http from 'node:http';
import crypto from 'node:crypto';

const {
  TUYA_CLIENT_ID,
  TUYA_CLIENT_SECRET,
  TUYA_UID,
  TUYA_REGION = 'eu',
  APP_API_KEY,
  PORT = '8787',
} = process.env;

const REGIONS = {
  eu: 'https://openapi.tuyaeu.com', // Europa Central
  'eu-w': 'https://openapi-weaz.tuyaeu.com', // Europa Occidental
  'us-w': 'https://openapi-ueaz.tuyaus.com', // EE. UU. Oeste
  us: 'https://openapi.tuyaus.com',
  cn: 'https://openapi.tuyacn.com',
  in: 'https://openapi.tuyain.com',
};

const base = process.env.TUYA_BASE_URL ?? REGIONS[TUYA_REGION]; // TUYA_BASE_URL solo para pruebas
const missing = ['TUYA_CLIENT_ID', 'TUYA_CLIENT_SECRET', 'TUYA_UID', 'APP_API_KEY'].filter((k) => !process.env[k]);
if (!base || missing.length) {
  console.error(
    !base
      ? `TUYA_REGION no válida: usa una de ${Object.keys(REGIONS).join(', ')}`
      : `Faltan variables de entorno: ${missing.join(', ')}`,
  );
  process.exit(1);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function signedHeaders(method, path, body, token) {
  const t = Date.now().toString();
  const nonce = crypto.randomUUID();
  const stringToSign = [method, sha256(body), '', path].join('\n');
  const toHash = TUYA_CLIENT_ID + (token ?? '') + t + nonce + stringToSign;
  const sign = crypto.createHmac('sha256', TUYA_CLIENT_SECRET).update(toHash).digest('hex').toUpperCase();
  return {
    client_id: TUYA_CLIENT_ID,
    sign,
    t,
    nonce,
    sign_method: 'HMAC-SHA256',
    'Content-Type': 'application/json',
    ...(token ? { access_token: token } : {}),
  };
}

async function tuyaRaw(method, path, bodyObj, token) {
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const res = await fetch(base + path, {
    method,
    headers: signedHeaders(method, path, body, token),
    body: body || undefined,
  });
  return res.json();
}

let tokenCache = { value: null, exp: 0 };

async function getToken(force = false) {
  if (!force && tokenCache.value && Date.now() < tokenCache.exp) return tokenCache.value;
  const r = await tuyaRaw('GET', '/v1.0/token?grant_type=1', null, null);
  if (!r.success) throw new Error(`Tuya token: ${r.msg ?? 'error'} (${r.code})`);
  tokenCache = {
    value: r.result.access_token,
    exp: Date.now() + Math.max(r.result.expire_time - 120, 60) * 1000,
  };
  return tokenCache.value;
}

async function tuya(method, path, bodyObj) {
  let r = await tuyaRaw(method, path, bodyObj, await getToken());
  if (!r.success && r.code === 1010) {
    r = await tuyaRaw(method, path, bodyObj, await getToken(true)); // token caducado
  }
  if (!r.success) throw new Error(`Tuya: ${r.msg ?? 'error'} (${r.code})`);
  return r.result;
}

// Id de escena para la app: "<homeId>-<sceneId>"
async function listScenes() {
  const homes = await tuya('GET', `/v1.0/users/${encodeURIComponent(TUYA_UID)}/homes`);
  const out = [];
  for (const h of homes ?? []) {
    let scenes;
    try {
      scenes = await tuya('GET', `/v1.1/homes/${h.home_id}/scenes`);
    } catch {
      scenes = await tuya('GET', `/v1.0/homes/${h.home_id}/scenes`);
    }
    for (const sc of scenes ?? []) {
      out.push({ id: `${h.home_id}-${sc.scene_id}`, name: sc.name });
    }
  }
  return out;
}

async function triggerScene(compositeId) {
  const i = compositeId.indexOf('-');
  const home = compositeId.slice(0, i);
  const scene = compositeId.slice(i + 1);
  if (i < 1 || !/^\d+$/.test(home) || !/^[\w]+$/.test(scene)) {
    const err = new Error('Id de escena no válido');
    err.status = 400;
    throw err;
  }
  await tuya('POST', `/v1.0/homes/${home}/scenes/${scene}/trigger`);
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function listDevices() {
  const devices = await tuya('GET', `/v1.0/users/${encodeURIComponent(TUYA_UID)}/devices`);
  return (devices ?? [])
    .map((d) => ({ id: d.id, name: d.name, online: Boolean(d.online) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

// Código del interruptor de cada dispositivo (switch_led en bombillas, switch_1 en enchufes…)
const switchCodes = new Map();
const SWITCH_PREFERENCE = ['switch_led', 'switch_1', 'switch'];

async function switchCodeFor(id) {
  if (switchCodes.has(id)) return switchCodes.get(id);
  const r = await tuya('GET', `/v1.0/devices/${id}/functions`);
  const codes = (r?.functions ?? [])
    .filter((f) => /^switch/.test(f.code) && String(f.type).toLowerCase() === 'boolean')
    .map((f) => f.code);
  const pick = SWITCH_PREFERENCE.find((c) => codes.includes(c)) ?? codes[0];
  if (!pick) throw httpError(400, 'Este dispositivo no tiene un interruptor controlable');
  switchCodes.set(id, pick);
  return pick;
}

async function commandDevice(id, action) {
  const code = await switchCodeFor(id);
  let value = action === 'on';
  if (action === 'toggle') {
    const status = await tuya('GET', `/v1.0/devices/${id}/status`);
    value = !(status ?? []).find((s) => s.code === code)?.value;
  }
  await tuya('POST', `/v1.0/devices/${id}/commands`, { commands: [{ code, value }] });
}

// provider existe para poder añadir más plataformas (google, alexa) sin cambiar los enlaces de las pegatinas
async function runCommands({ provider, action, deviceIds }) {
  if (provider !== 'tuya') throw httpError(400, `Plataforma no soportada todavía: ${provider}`);
  if (!['on', 'off', 'toggle'].includes(action)) throw httpError(400, 'Acción no válida');
  if (!Array.isArray(deviceIds) || deviceIds.length === 0 || deviceIds.length > 20) {
    throw httpError(400, 'Lista de dispositivos no válida');
  }
  if (!deviceIds.every((id) => typeof id === 'string' && /^\w{10,40}$/.test(id))) {
    throw httpError(400, 'Id de dispositivo no válido');
  }
  const results = await Promise.allSettled(deviceIds.map((id) => commandDevice(id, action)));
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? { id: deviceIds[i], error: r.reason?.message ?? 'Error' } : null))
    .filter(Boolean);
  return { ok: deviceIds.length - failed.length, failed };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10_000) {
        reject(httpError(413, 'Petición demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(httpError(400, 'JSON no válido'));
      }
    });
    req.on('error', reject);
  });
}

function authorized(req) {
  const given = Buffer.from(String(req.headers['x-api-key'] ?? ''));
  const wanted = Buffer.from(APP_API_KEY);
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });
      if (!authorized(req)) return send(res, 401, { error: 'Clave de acceso incorrecta' });

      if (req.method === 'GET' && url.pathname === '/scenes') {
        return send(res, 200, { scenes: await listScenes() });
      }
      const m = url.pathname.match(/^\/scenes\/([^/]+)\/run$/);
      if (req.method === 'POST' && m) {
        await triggerScene(decodeURIComponent(m[1]));
        return send(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/devices') {
        return send(res, 200, { devices: await listDevices() });
      }
      if (req.method === 'POST' && url.pathname === '/commands') {
        const result = await runCommands(await readJson(req));
        return send(res, result.ok === 0 ? 502 : 200, result.ok === 0 ? { error: result.failed[0].error, ...result } : result);
      }
      send(res, 404, { error: 'No encontrado' });
    } catch (e) {
      console.error(e);
      send(res, e.status ?? 502, { error: e.message ?? 'Error' });
    }
  })
  .listen(Number(PORT), () => console.log(`Servidor listo en el puerto ${PORT}`));
