// PIN de Economía: huella con sal (PBKDF2-HMAC-SHA256 en JavaScript puro), comparación en tiempo constante y espera creciente.
// Sin dependencias: ni expo-crypto ni librerías de terceros están en el proyecto, así que SHA-256 y PBKDF2 se implementan aquí
// (módulo sin imports de React Native para poder probarlo con Node: scripts/ y NOTAS-GAUDI.md).
// El PIN NUNCA se guarda ni se escribe en logs: solo su huella. El PIN protege el acceso EN ESTE DISPOSITIVO; los datos están en el servidor.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
  0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Uint32Array(64);

const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

/** Una ronda de compresión de SHA-256: actualiza h con el bloque w (16 palabras). */
function compress(h: Uint32Array, w: Uint32Array): void {
  for (let i = 0; i < 16; i++) W[i] = w[i];
  for (let i = 16; i < 64; i++) {
    const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
    const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
    const ch = (e & f) ^ (~e & g);
    const t1 = (hh + S1 + ch + K[i] + W[i]) | 0;
    const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
}

/** Termina un hash que ya procesó `prefixBytes` bytes (múltiplo de 64) con un mensaje corto (< 56 bytes) en un solo bloque. */
function finish(state: Uint32Array, msg: Uint8Array, prefixBytes: number): Uint32Array {
  const block = new Uint32Array(16);
  for (let i = 0; i < msg.length; i++) block[i >> 2] |= msg[i] << (24 - 8 * (i & 3));
  block[msg.length >> 2] |= 0x80 << (24 - 8 * (msg.length & 3));
  block[15] = (prefixBytes + msg.length) * 8;
  const h = new Uint32Array(state);
  compress(h, block);
  return h;
}

function wordsToBytes(h: Uint32Array): Uint8Array {
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    out[i * 4] = h[i] >>> 24;
    out[i * 4 + 1] = (h[i] >>> 16) & 255;
    out[i * 4 + 2] = (h[i] >>> 8) & 255;
    out[i * 4 + 3] = h[i] & 255;
  }
  return out;
}

/** PBKDF2-HMAC-SHA256, un solo bloque (32 bytes). La clave (el PIN) tiene como máximo 64 bytes. */
export function pbkdf2(password: Uint8Array, salt: Uint8Array, iterations: number): Uint8Array {
  if (password.length > 64) throw new Error('clave demasiado larga');
  if (salt.length > 48) throw new Error('sal demasiado larga');
  const ipad = new Uint32Array(16);
  const opad = new Uint32Array(16);
  for (let i = 0; i < 64; i++) {
    const kb = i < password.length ? password[i] : 0;
    ipad[i >> 2] |= (kb ^ 0x36) << (24 - 8 * (i & 3));
    opad[i >> 2] |= (kb ^ 0x5c) << (24 - 8 * (i & 3));
  }
  const inner = new Uint32Array(IV);
  const outer = new Uint32Array(IV);
  compress(inner, ipad);
  compress(outer, opad);
  const hmac = (msg: Uint8Array): Uint32Array => finish(outer, wordsToBytes(finish(inner, msg, 64)), 64);
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  let u = hmac(first);
  const t = new Uint32Array(u);
  for (let i = 1; i < iterations; i++) {
    u = hmac(wordsToBytes(u));
    for (let j = 0; j < 8; j++) t[j] ^= u[j];
  }
  return wordsToBytes(t);
}

export const PIN_ITERATIONS = 60000;
export const PIN_MIN = 4;
export const PIN_MAX = 6;

export function isValidPin(pin: string): boolean {
  return new RegExp(`^[0-9]{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}

const HEX = '0123456789abcdef';
export function toHex(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += HEX[b[i] >> 4] + HEX[b[i] & 15];
  return s;
}
export function fromHex(s: string): Uint8Array {
  const out = new Uint8Array(s.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Comparación en tiempo constante (recorre siempre todos los bytes). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** 16 bytes de sal. Usa el generador seguro del sistema si existe; si no, mezcla fuentes variables (la sal no es secreta: solo debe ser única). */
export function randomSalt(): Uint8Array {
  const out = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(out);
    return out;
  }
  let seed = (Date.now() ^ ((typeof performance !== 'undefined' ? performance.now() : 0) * 1000)) >>> 0;
  for (let i = 0; i < out.length; i++) {
    seed = (Math.imul(seed ^ ((Math.random() * 4294967296) >>> 0), 1664525) + 1013904223) >>> 0;
    out[i] = (seed >>> 24) ^ ((Math.random() * 256) & 255);
  }
  return out;
}

export type PinRecord = { v: 1; it: number; salt: string; hash: string };

const enc = (s: string): Uint8Array => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; // solo cifras
  return b;
};

export function makePinRecord(pin: string): PinRecord {
  const salt = randomSalt();
  return { v: 1, it: PIN_ITERATIONS, salt: toHex(salt), hash: toHex(pbkdf2(enc(pin), salt, PIN_ITERATIONS)) };
}

export function checkPin(pin: string, rec: PinRecord): boolean {
  if (!isValidPin(pin)) return false;
  return timingSafeEqual(pbkdf2(enc(pin), fromHex(rec.salt), rec.it), fromHex(rec.hash));
}

export function isPinRecord(x: unknown): x is PinRecord {
  const r = x as PinRecord | null;
  return !!r && r.v === 1 && Number.isInteger(r.it) && r.it >= 1000 && r.it <= 1000000 && /^[0-9a-f]{32}$/.test(r.salt) && /^[0-9a-f]{64}$/.test(r.hash);
}

// ---- Espera creciente tras fallos seguidos ----

export type LockState = { fails: number; until: number; at?: number; rem?: number };
/** Segundos de espera tras el fallo número n (n >= 5): 30 s, 1 min, 5 min, 15 min, 1 h y 4 h como tope. */
const WAITS = [30, 60, 300, 900, 3600, 14400];

export function waitAfter(fails: number): number {
  if (fails < 5) return 0;
  return WAITS[Math.min(fails - 5, WAITS.length - 1)];
}

/** Registra un fallo y devuelve el estado nuevo. Guarda también el instante (`at`) y la espera total (`rem`) para ser robusto ante cambios de reloj. */
export function registerFail(prev: LockState, now: number): LockState {
  const fails = prev.fails + 1;
  const w = waitAfter(fails);
  return { fails, until: w > 0 ? now + w * 1000 : 0, at: now, rem: w * 1000 };
}

/**
 * Segundos que faltan para poder volver a probar (0 = se puede). Se calcula con lo transcurrido desde `at`; si el reloj ha ido hacia atrás
 * (now < at) no se reduce la espera (se cuenta entera), y nunca supera el tope de 4 h. El contador de fallos no se reinicia al acabar la
 * espera, así que adelantar el reloj solo da un intento por salto antes de una espera mayor.
 */
export function secondsLeft(state: LockState, now: number): number {
  const max = WAITS[WAITS.length - 1] * 1000;
  if (state.rem === undefined || state.at === undefined) {
    if (state.until <= now) return 0;
    return Math.ceil(Math.min(state.until - now, max) / 1000);
  }
  if (state.rem <= 0) return 0;
  const elapsed = Math.max(0, now - state.at);
  return Math.ceil(Math.min(Math.max(0, state.rem - elapsed), max) / 1000);
}

/** Reloj monótono dentro de la sesión: Date.now() al crearlo + tiempo medido con performance.now() (no le afectan los cambios del reloj del sistema). */
export function makeClock(): () => number {
  const w0 = Date.now();
  const p0 = typeof performance !== 'undefined' ? performance.now() : null;
  return () => (p0 === null ? Date.now() : w0 + (performance.now() - p0));
}

export function isLockState(x: unknown): x is LockState {
  const r = x as LockState | null;
  return (
    !!r &&
    Number.isInteger(r.fails) && r.fails >= 0 && r.fails < 1000 &&
    Number.isFinite(r.until) && r.until >= 0 &&
    (r.at === undefined || Number.isFinite(r.at)) &&
    (r.rem === undefined || (Number.isFinite(r.rem) && r.rem >= 0 && r.rem <= 14400000))
  );
}
