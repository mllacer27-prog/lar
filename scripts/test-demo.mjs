#!/usr/bin/env node
// Prueba del servidor simulado de la versión de prueba (src/demo/mockServer.ts). Sin dependencias; necesita Node 22.18 o superior
// (carga el .ts directamente quitando los tipos). No usa la red: se instala una trampa en fetch y se comprueba que no se llama.
//   node scripts/test-demo.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.removeAllListeners('warning');
const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');

// ---- Trampa de red: cualquier petición hace fallar la prueba ----
let fetchCalls = 0;
globalThis.fetch = () => {
  fetchCalls += 1;
  throw new Error('fetch no permitido en modo demo');
};

let mock, pin;
try {
  mock = await import(pathToFileURL(join(src, 'demo', 'mockServer.ts')).href);
  pin = await import(pathToFileURL(join(src, 'money', 'pin.ts')).href);
} catch (e) {
  console.error('No se pudo cargar el simulador. Hace falta Node 22.18 o superior.\n', e?.message ?? e);
  process.exit(2);
}
const { demoRequest, demoReset, DEMO_PIN, DEMO_PIN_RECORD, DEMO_MARKER } = mock;

let passed = 0;
const failures = [];
function check(cond, name) {
  if (cond) passed += 1;
  else failures.push(name);
}
const req = (method, path, body) => demoRequest(method, path, body);
const get = (path) => req('GET', path);
const isArr = Array.isArray;
const isStr = (x) => typeof x === 'string';
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isBool = (x) => typeof x === 'boolean';
const isIso = (x) => isStr(x) && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isHM = (x) => isStr(x) && /^\d{2}:\d{2}$/.test(x);
const ok = (r, name, status = 200) => {
  check(r.status === status, `${name}: esperaba ${status} y llegó ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
  return r.body;
};
const err = (r, name, status) => {
  check(r.status === status && isStr(r.body?.error) && r.body.error.length > 0, `${name}: esperaba error ${status} y llegó ${r.status} ${JSON.stringify(r.body).slice(0, 100)}`);
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const addDays = (s, n) => {
  const d = new Date(`${s}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function runAll(today) {
  const T = (s) => `[${today}] ${s}`;
  demoReset({ today });

  // ---- Panel: usuario, tiempo, aire ----
  const me = ok(get('/me'), T('/me'));
  check(isStr(me.user) && me.user.length > 0, T('/me.user'));
  const w = ok(get('/weather'), T('/weather'));
  check(isStr(w.place) && isNum(w.current.temp) && isNum(w.current.feels) && isNum(w.current.humidity) && isNum(w.current.wind) && isNum(w.current.code) && isBool(w.current.isDay), T('weather.current'));
  check(isArr(w.daily) && w.daily.length === 7 && w.daily[0].date === today && w.daily.every((d) => isIso(d.date) && isNum(d.min) && isNum(d.max) && isNum(d.code) && (d.rain === null || isNum(d.rain)) && isHM(d.sunrise) && isHM(d.sunset)), T('weather.daily'));
  check(w.air && isNum(w.air.aqi) && isStr(w.air.level) && isHM(w.sunrise) && isHM(w.sunset), T('weather.air'));
  err(req('POST', '/weather', {}), T('POST /weather'), 405);

  // ---- Escenas, dispositivos, órdenes ----
  const scenes = ok(get('/scenes'), T('/scenes')).scenes;
  check(isArr(scenes) && scenes.length >= 3 && scenes.every((s) => isStr(s.id) && isStr(s.name)), T('scenes forma'));
  const devices = ok(get('/devices'), T('/devices')).devices;
  check(isArr(devices) && devices.length >= 5 && devices.every((d) => isStr(d.id) && isStr(d.name) && isBool(d.online)), T('devices forma'));
  let thermoSeen = false;
  let lightsSeen = 0;
  for (const d of devices) {
    const st = ok(get(`/devices/${encodeURIComponent(d.id)}/state`), T(`state ${d.id}`));
    check(st.id === d.id && st.status && typeof st.status === 'object' && isArr(st.controls), T(`state forma ${d.id}`));
    if (isNum(st.status.temp_set)) {
      thermoSeen = true;
      const c = st.controls.find((x) => x.code === 'temp_set');
      check(c && isNum(c.min) && isNum(c.max) && isNum(c.step) && isNum(c.scale) && st.status.temp_set >= c.min && st.status.temp_set <= c.max, T('termostato controles'));
      check(isBool(st.status.switch) && isStr(st.status.mode), T('termostato switch/mode'));
    } else if (isBool(st.status.switch_led)) lightsSeen += 1;
  }
  check(thermoSeen && lightsSeen >= 4, T('hay termostato y luces'));
  err(get('/devices/no-existe/state'), T('state 404'), 404);
  const light = devices.find((d) => d.online && d.id.startsWith('demo-luz-'));
  const stateOf = (id) => get(`/devices/${id}/state`).body.status;
  const before = stateOf(light.id).switch_led;
  let r = ok(req('POST', '/commands', { provider: 'tuya', action: 'toggle', deviceIds: [light.id] }), T('commands toggle'));
  check(r.ok === 1 && isArr(r.failed) && r.failed.length === 0 && stateOf(light.id).switch_led === !before, T('toggle cambia el estado'));
  r = ok(req('POST', '/commands', { provider: 'tuya', action: 'on', deviceIds: [light.id] }), T('commands on'));
  check(stateOf(light.id).switch_led === true, T('on enciende'));
  ok(req('POST', '/commands', { provider: 'tuya', action: 'off', deviceIds: devices.map((d) => d.id).filter((id) => id !== 'demo-termostato') }), T('commands off todos'));
  const offline = devices.find((d) => !d.online);
  r = ok(req('POST', '/commands', { provider: 'tuya', action: 'on', deviceIds: [offline.id, 'no-existe'] }), T('commands fallos'));
  check(r.ok === 0 && r.failed.length === 2 && r.failed.every((f) => isStr(f.id) && isStr(f.error)), T('commands failed forma'));
  err(req('POST', '/commands', { provider: 'otro', action: 'on', deviceIds: ['x'] }), T('commands provider'), 400);
  err(req('POST', '/commands', { provider: 'tuya', action: 'on', deviceIds: [] }), T('commands vacío'), 400);
  err(req('POST', '/commands', undefined), T('commands sin cuerpo'), 400);
  const thermo = devices.find((d) => d.id === 'demo-termostato');
  ok(req('POST', `/devices/${thermo.id}/set`, { code: 'temp_set', value: 220 }), T('set temp'));
  check(stateOf(thermo.id).temp_set === 220, T('set temp aplica'));
  ok(req('POST', `/devices/${thermo.id}/set`, { code: 'mode', value: 'manual' }), T('set mode'));
  ok(req('POST', `/devices/${thermo.id}/set`, { code: 'switch', value: false }), T('set switch'));
  err(req('POST', `/devices/${thermo.id}/set`, { code: 'temp_set', value: 9999 }), T('set fuera de rango'), 400);
  err(req('POST', `/devices/${thermo.id}/set`, { code: 'brillo', value: 5 }), T('set código no permitido'), 400);
  err(req('POST', '/devices/no-existe/set', { code: 'switch', value: true }), T('set 404'), 404);
  ok(req('POST', `/scenes/${encodeURIComponent(scenes[0].id)}/run`), T('scene run'));
  err(req('POST', '/scenes/no-existe/run'), T('scene run 404'), 404);
  const night = scenes.find((s) => /noches/i.test(s.name));
  ok(req('POST', `/scenes/${night.id}/run`), T('escena noches'));
  check(devices.filter((d) => d.online && d.id.startsWith('demo-luz-')).every((d) => stateOf(d.id).switch_led === false), T('buenas noches apaga las luces'));

  // ---- Tareas y estrellas ----
  let tasks = ok(get('/tasks'), T('/tasks')).tasks;
  check(isArr(tasks) && tasks.length >= 6 && tasks.every((t) => isStr(t.id) && isStr(t.who) && isStr(t.text) && (t.day === null || isNum(t.day)) && isBool(t.done) && isStr(t.by) && isStr(t.at)), T('tasks forma'));
  const created = ok(req('POST', '/tasks', { who: 'Lucas', text: 'Regar las plantas', day: 2, date: null, stars: 3 }), T('tasks POST'), 201).task;
  check(created.stars === 3 && created.done === false && isStr(created.by), T('task creada'));
  err(req('POST', '/tasks', { who: 'Lucas', text: '', day: 1 }), T('tasks texto vacío'), 400);
  err(req('POST', '/tasks', { who: 'Lucas', text: 'x', day: 9 }), T('tasks día fuera'), 400);
  err(req('POST', '/tasks', { who: 'Lucas', text: 'x', extra: 1 }), T('tasks campo desconocido'), 400);
  err(req('POST', '/tasks', { who: 'Lucas', text: 'mira http://malo.example' }), T('tasks enlace'), 400);
  err(req('POST', `/tasks/${created.id}/approve`, {}), T('approve sin hacer'), 409);
  const noStars = ok(req('POST', '/tasks', { who: 'Papá', text: 'Sin estrellas', day: null, date: addDays(today, 3), stars: 0 }), T('tasks sin estrellas'), 201).task;
  ok(req('PATCH', `/tasks/${noStars.id}`, { done: true }), T('patch done'));
  err(req('POST', `/tasks/${noStars.id}/approve`, {}), T('approve sin estrellas'), 400);
  const patched = ok(req('PATCH', `/tasks/${created.id}`, { done: true }), T('patch tarea')).task;
  check(patched.done === true, T('patch aplica'));
  const balBefore = ok(get('/stars'), T('stars antes')).balances[created.who] ?? 0;
  let ap = ok(req('POST', `/tasks/${created.id}/approve`, {}), T('approve'));
  check(ap.awarded === true && ap.who === 'Lucas' && ap.stars === 3 && ap.balance === balBefore + 3 && ap.task.approvedBy && ap.task.approvedAt, T('approve forma'));
  ap = ok(req('POST', `/tasks/${created.id}/approve`, {}), T('approve repetido'));
  check(ap.awarded === false && ap.balance === balBefore + 3, T('approve idempotente'));
  err(req('PATCH', `/tasks/${created.id}`, { done: false }), T('patch aprobada'), 409);
  err(req('PATCH', '/tasks/no-existe', { done: true }), T('patch 404'), 404);
  ok(req('DELETE', `/tasks/${noStars.id}`), T('delete tarea'));
  err(req('DELETE', `/tasks/${noStars.id}`), T('delete tarea 404'), 404);

  const stars = ok(get('/stars'), T('/stars'));
  check(stars.balances && Object.values(stars.balances).every((n) => isNum(n) && n >= 0) && isArr(stars.prizes) && isArr(stars.recent) && stars.recent.length <= 20, T('stars forma'));
  check(stars.recent.every((m) => isStr(m.at) && isStr(m.who) && isNum(m.n) && isStr(m.label)), T('stars.recent forma'));
  check(stars.prizes.every((p) => isStr(p.id) && isStr(p.name) && isNum(p.cost)), T('prizes forma'));
  const prize = ok(req('POST', '/prizes', { name: 'Elegir el postre', cost: 4 }), T('prize POST'), 201).prize;
  check(isStr(prize.id) && prize.cost === 4, T('prize creado'));
  const again = ok(req('POST', '/prizes', { name: 'Elegir el postre', cost: 4, id: prize.id }), T('prize POST mismo id'));
  check(again.prize.id === prize.id, T('prize mismo id devuelve el existente'));
  err(req('POST', '/prizes', { name: 'Caro', cost: 500 }), T('prize coste'), 400);
  const rd = ok(req('POST', `/prizes/${prize.id}/redeem`, { who: 'Lucas' }), T('redeem'));
  check(rd.ok === true && rd.who === 'Lucas' && rd.prize.id === prize.id && isNum(rd.balance), T('redeem forma'));
  const big = ok(req('POST', '/prizes', { name: 'Enorme', cost: 200 }), T('prize enorme'), 201).prize;
  err(req('POST', `/prizes/${big.id}/redeem`, { who: 'Mauro' }), T('redeem sin saldo'), 400);
  err(req('POST', '/prizes/no-existe/redeem', { who: 'Mauro' }), T('redeem 404'), 404);
  ok(req('DELETE', `/prizes/${big.id}`), T('prize delete'));
  err(req('DELETE', `/prizes/${big.id}`), T('prize delete 404'), 404);
  check(ok(get('/prizes'), T('/prizes')).prizes.length >= 4, T('/prizes lista'));

  // ---- Compra ----
  let shop = ok(get('/shopping'), T('/shopping')).items;
  check(isArr(shop) && shop.length >= 5 && shop.every((i) => isStr(i.id) && isStr(i.name) && isBool(i.low) && isBool(i.once)), T('shopping forma'));
  const it = ok(req('POST', '/shopping/items', { name: 'Yogures', low: true, once: false }), T('shop POST'), 201).item;
  check(it.name === 'Yogures' && it.low === true && it.once === false, T('shop item'));
  const it2 = ok(req('POST', '/shopping/items', { name: 'Bombillas', low: true, once: true }), T('shop POST puntual'), 201).item;
  err(req('POST', '/shopping/items', { name: '', low: true, once: false }), T('shop nombre vacío'), 400);
  const pt = ok(req('PATCH', `/shopping/items/${it.id}`, { low: false }), T('shop PATCH')).item;
  check(pt.low === false, T('shop low'));
  err(req('PATCH', '/shopping/items/no-existe', { low: false }), T('shop PATCH 404'), 404);
  ok(req('POST', '/shopping/bought'), T('shop bought'));
  shop = get('/shopping').body.items;
  check(!shop.some((i) => i.id === it2.id) && shop.every((i) => !(i.low && i.once)), T('bought borra puntuales'));
  check(shop.filter((i) => i.low).length === 0, T('bought desmarca fijos'));
  ok(req('DELETE', `/shopping/items/${it.id}`), T('shop delete'));
  err(req('DELETE', `/shopping/items/${it.id}`), T('shop delete 404'), 404);

  // ---- Agenda ----
  let events = ok(get('/events'), T('/events')).events;
  check(isArr(events) && events.length >= 4 && events.every((e) => isStr(e.id) && isStr(e.title) && isIso(e.date) && (e.time === null || isHM(e.time)) && isStr(e.by)), T('events forma'));
  check(events.some((e) => e.kind === 'birthday' && e.repeat === 'yearly') && events.some((e) => e.kind === 'maintenance'), T('events tipos'));
  check(events.some((e) => e.date >= today && e.date <= addDays(today, 7)), T('hay citas próximas (fechas relativas)'));
  const ev = ok(req('POST', '/events', { title: 'Visita al museo', date: addDays(today, 5), time: '11:00', repeat: 'none', kind: 'event' }), T('event POST'), 201).event;
  check(ev.title === 'Visita al museo' && ev.time === '11:00', T('event creado'));
  err(req('POST', '/events', { title: 'x', date: '2026-02-31', time: null }), T('event fecha irreal'), 400);
  err(req('POST', '/events', { title: 'x', date: today, time: '25:00' }), T('event hora'), 400);
  ok(req('DELETE', `/events/${ev.id}`), T('event delete'));
  err(req('DELETE', `/events/${ev.id}`), T('event delete 404'), 404);

  // ---- Ficha de emergencia ----
  const em = ok(get('/emergency'), T('/emergency'));
  check(em.guestEnabled === false && isArr(em.emergency.people) && isArr(em.emergency.contacts) && isArr(em.emergency.doctors) && em.emergency.insurance && em.emergency.notes, T('emergency forma'));
  const fieldOk = (f) => f && isStr(f.value) && isBool(f.share);
  check(em.emergency.people.every((p) => fieldOk(p.name) && fieldOk(p.allergies) && fieldOk(p.medication) && fieldOk(p.blood)), T('emergency campos'));
  const newEm = { people: [{ name: { value: 'Lucas', share: true }, allergies: { value: 'Ninguna', share: true }, medication: { value: '', share: false }, blood: { value: 'A+', share: true } }], contacts: [{ name: { value: 'Abuela', share: true }, phone: { value: '600 000 009', share: true } }], doctors: [], insurance: { company: { value: 'Seguro de ejemplo', share: false }, paperLocation: { value: 'Cajón', share: false } }, notes: { value: 'Nota', share: false } };
  const saved = ok(req('PUT', '/emergency', newEm), T('emergency PUT')).emergency;
  check(saved.people.length === 1 && saved.people[0].name.value === 'Lucas' && isStr(saved.updatedAt) && isStr(saved.updatedBy), T('emergency guardada'));
  check(ok(get('/emergency'), T('emergency GET tras PUT')).emergency.people.length === 1, T('emergency persiste'));
  err(req('PUT', '/emergency', {}), T('emergency vacío'), 400);
  err(req('PUT', '/emergency', { ...newEm, notes: { value: 'Póliza 12345678', share: false } }), T('emergency cifras'), 400);
  err(req('PUT', '/emergency', { ...newEm, people: [{ ...newEm.people[0], blood: { value: 'Z+', share: false } }] }), T('emergency sangre'), 400);
  err(req('PUT', '/emergency', { ...newEm, extra: 1 }), T('emergency campo extra'), 400);
  const sh = ok(get('/emergency/share'), T('share GET'));
  check(sh.enabled === false && isArr(sh.links) && sh.links.length === 0, T('share forma'));
  err(req('POST', '/emergency/share', { hours: 2 }), T('share POST desactivado'), 403);
  err(req('DELETE', '/emergency/share/abc'), T('share DELETE'), 404);

  // ---- Seguridad: bloqueo, exportación y copias ----
  check(ok(get('/me/blocked'), T('blocked')).blocked.length === 0, T('blocked vacío'));
  err(req('POST', '/me/block', { user: me.user }), T('bloquearme'), 400);
  err(req('POST', '/me/block', { user: 'nadie' }), T('bloquear desconocido'), 404);
  ok(req('POST', '/me/block', { user: 'Lucas' }), T('bloquear'));
  const bl = get('/me/blocked').body.blocked;
  check(bl.length === 1 && bl[0].user === 'lucas' && isStr(bl[0].by) && isStr(bl[0].at), T('blocked forma'));
  ok(req('DELETE', '/me/block/lucas'), T('desbloquear'));
  check(get('/me/blocked').body.blocked.length === 0, T('desbloqueado'));
  const exp = ok(get('/export'), T('/export'));
  check(exp.app === 'lar' && isStr(exp.version) && isStr(exp.exportedAt) && exp.data && isArr(exp.data.tasks) && exp.data.money && isArr(exp.data.money.entries), T('export forma'));
  const bk = ok(get('/backups'), T('/backups')).backups;
  check(isArr(bk) && bk.length === 4 && bk.every((b) => isIso(b.date) && isNum(b.bytes)) && bk.every((b) => new Date(`${b.date}T12:00:00`).getDay() === 0 && b.date <= today), T('backups forma (domingos pasados)'));
  err(req('POST', '/restore', { date: bk[0].date, confirm: 'si' }), T('restore sin palabra'), 400);
  err(req('POST', '/restore', { date: '2020-01-05', confirm: 'RESTAURAR' }), T('restore fecha inexistente'), 404);
  const rs = ok(req('POST', '/restore', { date: bk[0].date, confirm: 'RESTAURAR' }), T('restore'));
  check(rs.ok === true && rs.date === bk[0].date && rs.done === true && isNum(rs.applied) && isNum(rs.pending), T('restore forma'));

  // ---- Cole, rutinas, vacaciones, comidas ----
  const sc = ok(get('/school'), T('/school')).kids;
  check(isArr(sc) && sc.length >= 2 && sc.every((k) => isStr(k.who) && k.days && Object.values(k.days).every((d) => isArr(d.subjects) && isArr(d.gear))), T('school forma'));
  const kid = ok(req('PUT', '/school/Lucas', { days: { lunes: { subjects: ['Mates'], gear: ['Chándal'] } } }), T('school PUT')).kid;
  check(kid.who === 'Lucas' && kid.days.lunes.subjects[0] === 'Mates', T('school kid'));
  err(req('PUT', '/school/Lucas', { days: { domingo: { subjects: [], gear: [] } } }), T('school día inválido'), 400);
  err(req('PUT', '/school/Lucas', {}), T('school vacío'), 400);
  ok(req('PUT', '/school/Ana', { days: { martes: { subjects: ['Inglés'], gear: [] } } }), T('school nueva'));
  ok(req('DELETE', '/school/Ana'), T('school delete'));
  err(req('DELETE', '/school/Ana'), T('school delete 404'), 404);
  const tm = ok(get('/school/tomorrow'), T('/school/tomorrow'));
  check(tm.date === addDays(today, 1) && isBool(tm.schoolDay) && isBool(tm.vacation) && isArr(tm.kids) && isStr(tm.weekday), T('tomorrow forma'));
  const tmDow = new Date(`${tm.date}T12:00:00`).getDay();
  check(tm.schoolDay === (tmDow >= 1 && tmDow <= 5), T('tomorrow lectivo según el día'));
  if (tm.schoolDay) check(tm.kids.length >= 1 && tm.kids.every((k) => isStr(k.who) && isArr(k.subjects) && isArr(k.gear)), T('tomorrow niños'));
  // vacaciones
  ok(req('PUT', '/mode', { vacation: { from: addDays(today, 0), to: addDays(today, 10) } }), T('mode PUT'));
  check(get('/mode').body.vacation.to === addDays(today, 10), T('mode GET'));
  const tm2 = get('/school/tomorrow').body;
  check(tm2.schoolDay === false && tm2.vacation === true && tm2.kids.length === 0, T('vacaciones apagan el cole'));
  err(req('PUT', '/mode', { vacation: { from: addDays(today, 5), to: addDays(today, 1) } }), T('mode from>to'), 400);
  err(req('PUT', '/mode', { vacation: { from: today, to: addDays(today, 200) } }), T('mode >120 días'), 400);
  ok(req('PUT', '/mode', { vacation: null }), T('mode null'));
  check(get('/mode').body.vacation === null, T('mode vacío'));

  const rt = ok(get('/routines'), T('/routines')).kids;
  check(isArr(rt) && rt.every((k) => isStr(k.who) && isArr(k.morning) && isArr(k.evening) && (k.leaveAt === null || isHM(k.leaveAt)) && k.morning.every((s) => isStr(s.id) && isStr(s.text))), T('routines forma'));
  const rk = ok(req('PUT', '/routines/Lucas', { morning: ['Vestirse', 'Desayunar'], evening: ['Ducha'], leaveAt: '08:30' }), T('routines PUT')).kid;
  check(rk.morning[1].id === 'm2' && rk.evening[0].id === 'e1' && rk.leaveAt === '08:30', T('routines ids por posición'));
  err(req('PUT', '/routines/Lucas', { morning: ['x'], evening: [], leaveAt: '8:30' }), T('routines hora'), 400);
  ok(req('POST', '/routines/Lucas/check', { id: 'm2', done: true }), T('routine check'));
  err(req('POST', '/routines/Lucas/check', { id: 'm99', done: true }), T('routine check paso 404'), 404);
  err(req('POST', '/routines/Nadie/check', { id: 'm1', done: true }), T('routine check niño 404'), 404);
  const rtd = ok(get('/routines/today'), T('/routines/today'));
  check(rtd.date === today && isArr(rtd.kids) && rtd.kids.every((k) => isStr(k.who) && k.morning.every((s) => isBool(s.done) && isStr(s.id))), T('routines/today forma'));
  check(rtd.kids.find((k) => k.who === 'Lucas').morning.find((s) => s.id === 'm2').done === true, T('check aplica'));
  ok(req('POST', '/routines/Lucas/check', { id: 'm2', done: false }), T('routine uncheck'));
  check(rtd.kids.length >= 1 && get('/routines/today').body.kids.find((k) => k.who === 'Lucas').morning.find((s) => s.id === 'm2').done === false, T('uncheck aplica'));
  ok(req('PUT', '/routines/Ana', { morning: ['a'], evening: [], leaveAt: null }), T('routines nueva'));
  ok(req('DELETE', '/routines/Ana'), T('routines delete'));
  err(req('DELETE', '/routines/Ana'), T('routines delete 404'), 404);

  const meals = ok(get('/meals'), T('/meals')).meals;
  const days = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
  check(days.every((d) => isStr(meals[d]?.comida) && isStr(meals[d]?.cena)), T('meals 7 días'));
  const body = Object.fromEntries(days.map((d) => [d, { comida: meals[d].comida, cena: meals[d].cena }]));
  body.lunes = { comida: 'Macarrones', cena: '' };
  const mp = ok(req('PUT', '/meals', body), T('meals PUT')).meals;
  check(mp.lunes.comida === 'Macarrones' && mp.lunes.cena === '', T('meals guardadas'));
  err(req('PUT', '/meals', { festivo: { comida: 'x', cena: 'y' } }), T('meals día inválido'), 400);
  err(req('PUT', '/meals', {}), T('meals vacío'), 400);
  const ts = ok(req('POST', '/meals/to-shopping', { items: ['Macarrones', 'Leche', 'macarrones', 'Tomate frito'] }), T('meals to-shopping'));
  check(isArr(ts.added) && isArr(ts.marked) && isArr(ts.skipped) && ts.added.includes('Macarrones') && ts.added.includes('Tomate frito'), T('to-shopping añade'));
  check(ts.skipped.includes('macarrones'), T('to-shopping salta lo ya marcado'));
  const ts2 = ok(req('POST', '/meals/to-shopping', { items: ['Macarrones', 'Tomate frito'] }), T('to-shopping repetido'));
  check(ts2.added.length === 0 && ts2.skipped.length === 2, T('to-shopping idempotente'));
  err(req('POST', '/meals/to-shopping', { items: [] }), T('to-shopping vacío'), 400);

  // ---- Pegatinas ----
  const st = ok(get('/stickers'), T('/stickers')).stickers;
  check(isArr(st) && st.length >= 2 && st.every((s) => isStr(s.code) && /^[A-Za-z0-9_-]{24}$/.test(s.code) && isStr(s.name) && (s.kind === 'devices' || s.kind === 'scene') && isStr(s.by) && isStr(s.at)), T('stickers forma'));
  check(st.filter((s) => s.kind === 'devices').every((s) => isNum(s.devices) && ['on', 'off', 'toggle'].includes(s.action)), T('stickers dispositivos'));
  const ns = ok(req('POST', '/stickers', { name: 'Todo apagado', action: 'off', deviceIds: ['demo-luz-salon'] }), T('sticker POST'), 201).sticker;
  check(/^[A-Za-z0-9_-]{24}$/.test(ns.code) && ns.kind === 'devices' && ns.devices === 1, T('sticker creado'));
  const nsc = ok(req('POST', '/stickers', { name: 'Escena', scene: scenes[0].id }), T('sticker escena'), 201).sticker;
  check(nsc.kind === 'scene', T('sticker escena kind'));
  err(req('POST', '/stickers', { name: 'Mal', action: 'off', deviceIds: ['no-existe'] }), T('sticker dispositivo desconocido'), 400);
  const run = ok(req('POST', `/stickers/${ns.code}/run`), T('sticker run'));
  check(run.ok === 1 && isArr(run.failed), T('sticker run forma'));
  ok(req('POST', `/stickers/${nsc.code}/run`), T('sticker run escena'));
  err(req('POST', '/stickers/noexiste/run'), T('sticker run 404'), 404);
  ok(req('DELETE', `/stickers/${ns.code}`), T('sticker delete'));
  err(req('DELETE', `/stickers/${ns.code}`), T('sticker delete 404'), 404);

  // ---- Economía ----
  demoReset({ today });
  const cats = ok(get('/money/categories'), T('/money/categories'));
  check(isArr(cats.categories) && cats.max === 40 && cats.categories.length >= 13 && cats.categories.every((c) => isStr(c.name) && (c.budgetCents === null || isNum(c.budgetCents)) && (c.icon === null || isStr(c.icon)) && (c.color === null || isStr(c.color))), T('categories forma'));
  const names = cats.categories.map((c) => c.name);
  check(names.includes('Alimentación') && names.includes('Otros'), T('categorías por defecto'));
  const month = today.slice(0, 7);
  const en = ok(get(`/money/entries?month=${month}`), T('money entries'));
  check(en.month === month && isArr(en.entries) && en.count === en.entries.length && en.count >= 1, T('entries forma'));
  check(en.entries.every((e) => isStr(e.id) && e.id.startsWith(month.replace('-', '')) && isIso(e.date) && e.date.startsWith(month) && e.date <= today && Number.isInteger(e.amountCents) && e.amountCents > 0 && (e.kind === 'expense' || e.kind === 'income') && isStr(e.category) && isStr(e.note) && (e.recurringId === null || isStr(e.recurringId)) && isStr(e.by) && isStr(e.at)), T('entries campos'));
  check(en.entries.every((e, i, a) => i === 0 || a[i - 1].date >= e.date), T('entries orden por fecha descendente'));
  check(get('/money/entries').body.month === month, T('entries sin month = actual'));
  err(get('/money/entries?month=2026-13'), T('entries mes inválido'), 400);
  const rid = 'req-abc-12345';
  const e1 = ok(req('POST', '/money/entries', { amountCents: 1250, kind: 'expense', category: 'alimentación', date: today, note: 'Pan', requestId: rid }), T('entry POST'), 201).entry;
  check(e1.category === 'Alimentación' && e1.amountCents === 1250 && e1.recurringId === null && e1.by === me.user, T('entry creada (categoría normalizada)'));
  const e1b = ok(req('POST', '/money/entries', { amountCents: 1250, kind: 'expense', category: 'alimentación', date: today, note: 'Pan', requestId: rid }), T('entry replay'));
  check(e1b.entry.id === e1.id && get(`/money/entries?month=${month}`).body.entries.filter((e) => e.id === e1.id).length === 1, T('replay no duplica'));
  err(req('POST', '/money/entries', { amountCents: 999, kind: 'expense', category: 'Alimentación', date: today, note: 'Otro', requestId: rid }), T('entry requestId con otros datos'), 409);
  err(req('POST', '/money/entries', { amountCents: 0, kind: 'expense', category: 'Alimentación', date: today, note: '', requestId: 'req-cero-12345' }), T('entry importe 0'), 400);
  err(req('POST', '/money/entries', { amountCents: 100.5, kind: 'expense', category: 'Alimentación', date: today, note: '', requestId: 'req-dec-123456' }), T('entry importe decimal'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Inventada', date: today, note: '', requestId: 'req-cat-123456' }), T('entry categoría desconocida'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Ocio', date: today, note: 'ES91 2100 0418 4502 0005 1332', requestId: 'req-iban-12345' }), T('entry IBAN'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Ocio', date: addDays(today, 800), note: '', requestId: 'req-fecha-1234' }), T('entry fecha lejana'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'gasto', category: 'Ocio', date: today, note: '', requestId: 'req-kind-12345' }), T('entry tipo'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Ocio', date: today, note: '', requestId: 'x' }), T('entry requestId corto'), 400);
  err(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Ocio', date: today, note: '', requestId: 'req-extra-1234', extra: 1 }), T('entry campo extra'), 400);
  // deshacer un borrado: mismo id
  ok(req('DELETE', `/money/entries/${encodeURIComponent(e1.id)}`), T('entry delete'));
  err(req('DELETE', `/money/entries/${encodeURIComponent(e1.id)}`), T('entry delete 404'), 404);
  err(req('POST', '/money/entries', { amountCents: 1250, kind: 'expense', category: 'Alimentación', date: today, note: 'Pan', requestId: rid }), T('replay de un borrado'), 409);
  const undo = ok(req('POST', '/money/entries', { id: e1.id, amountCents: 1250, kind: 'expense', category: 'Alimentación', date: today, note: 'Pan', requestId: 'req-undo-12345' }), T('entry deshacer con id'), 201).entry;
  check(undo.id === e1.id, T('deshacer conserva el id'));
  // categorías PUT
  const catsNew = [...cats.categories.filter((c) => c.name !== 'Regalos'), { name: 'Mascotas', budgetCents: 2000, icon: null, color: '#112233' }];
  const cput = ok(req('PUT', '/money/categories', { categories: catsNew }), T('categories PUT'));
  check(cput.categories.some((c) => c.name === 'Mascotas') && !cput.categories.some((c) => c.name === 'Regalos'), T('categories guardadas'));
  err(req('PUT', '/money/categories', { categories: [] }), T('categories vacío'), 400);
  err(req('PUT', '/money/categories', { categories: [{ name: 'A', budgetCents: null, icon: null, color: null }, { name: 'a', budgetCents: null, icon: null, color: null }] }), T('categories repetidas'), 400);
  err(req('PUT', '/money/categories', { categories: [{ name: 'A', budgetCents: -5, icon: null, color: null }] }), T('categories presupuesto'), 400);
  err(req('PUT', '/money/categories', { categories: [{ name: 'A', budgetCents: null, icon: null, color: 'rojo' }] }), T('categories color'), 400);
  // restaurar categorías originales
  ok(req('PUT', '/money/categories', { categories: cats.categories }), T('categories restauradas'));

  // fijos
  const rc = ok(get('/money/recurring'), T('/money/recurring'));
  check(isArr(rc.recurring) && rc.max === 60 && rc.recurring.length >= 5 && isNum(rc.totals.monthlyCents) && isNum(rc.totals.yearlyCents), T('recurring forma'));
  check(rc.recurring.every((r) => isStr(r.id) && isStr(r.name) && Number.isInteger(r.amountCents) && (r.kind === 'expense' || r.kind === 'income') && ['monthly', 'yearly', 'weekly'].includes(r.repeat) && isIso(r.startDate) && isBool(r.active) && (r.nextDueDate === null || (isIso(r.nextDueDate) && r.nextDueDate >= today)) && Number.isInteger(r.monthlyEquivalentCents)), T('recurring campos'));
  const expMonthly = rc.recurring.filter((r) => r.active && r.kind === 'expense').reduce((a, r) => a + r.monthlyEquivalentCents, 0);
  check(Math.abs(expMonthly - rc.totals.monthlyCents) <= 1, T('recurring totales mensuales'));
  const nr = ok(req('POST', '/money/recurring', { name: 'Clase de música', amountCents: 2500, category: 'Ocio', repeat: 'weekly', startDate: addDays(today, -10), requestId: 'rec-nueva-123' }), T('recurring POST'), 201).recurring;
  check(nr.kind === 'expense' && nr.active === true && nr.monthlyEquivalentCents === Math.round((2500 * 52) / 12) && isIso(nr.nextDueDate) && daysBetween(today, nr.nextDueDate) < 7 && daysBetween(today, nr.nextDueDate) >= 0, T('recurring semanal: próximo cobro'));
  const nr2 = ok(req('POST', '/money/recurring', { name: 'Clase de música', amountCents: 2500, category: 'Ocio', repeat: 'weekly', startDate: addDays(today, -10), requestId: 'rec-nueva-123' }), T('recurring replay'));
  check(nr2.recurring.id === nr.id && get('/money/recurring').body.recurring.filter((r) => r.name === 'Clase de música').length === 1, T('recurring replay no duplica'));
  const pr = ok(req('PATCH', `/money/recurring/${nr.id}`, { active: false }), T('recurring PATCH')).recurring;
  check(pr.active === false && pr.nextDueDate === null, T('recurring inactivo sin próximo cobro'));
  err(req('PATCH', '/money/recurring/no-existe', { active: false }), T('recurring PATCH 404'), 404);
  err(req('POST', '/money/recurring', { name: 'X', amountCents: 100, category: 'Ocio', repeat: 'daily', startDate: today, requestId: 'rec-malo-1234' }), T('recurring repeat'), 400);
  ok(req('DELETE', `/money/recurring/${nr.id}`), T('recurring delete'));
  err(req('DELETE', `/money/recurring/${nr.id}`), T('recurring delete 404'), 404);
  // fijo mensual día 31 en mes corto
  const m31 = ok(req('POST', '/money/recurring', { name: 'Día 31', amountCents: 100, category: 'Ocio', repeat: 'monthly', startDate: `${today.slice(0, 4)}-01-31`, requestId: 'rec-31-123456' }), T('recurring día 31'), 201).recurring;
  check(isIso(m31.nextDueDate) && m31.nextDueDate >= today, T('día 31 tiene próximo cobro'));
  ok(req('DELETE', `/money/recurring/${m31.id}`), T('día 31 delete'));

  // metas
  const gl = ok(get('/money/goals'), T('/money/goals'));
  check(isArr(gl.goals) && gl.max === 30 && gl.goals.length >= 3, T('goals forma'));
  const goalOk = (g) => isStr(g.id) && isStr(g.name) && Number.isInteger(g.targetCents) && (g.deadline === null || isIso(g.deadline)) && Number.isInteger(g.savedCents) && isNum(g.pct) && isBool(g.reached) && (g.monthsLeft === null || Number.isInteger(g.monthsLeft)) && (g.monthlyNeededCents === null || Number.isInteger(g.monthlyNeededCents)) && isBool(g.overdue) && isArr(g.history) && g.history.every((h) => isStr(h.at) && Number.isInteger(h.deltaCents) && isStr(h.by));
  check(gl.goals.every(goalOk), T('goals campos'));
  const withDl = gl.goals.find((g) => g.deadline && !g.reached);
  check(withDl && withDl.monthsLeft >= 1 && withDl.monthlyNeededCents === Math.ceil((withDl.targetCents - withDl.savedCents) / withDl.monthsLeft) && withDl.overdue === false, T('goal ritmo mensual'));
  check(gl.goals.some((g) => g.reached && g.pct >= 100), T('hay una meta alcanzada'));
  const ng = ok(req('POST', '/money/goals', { name: 'Patinete', targetCents: 10000, deadline: addDays(today, 90), requestId: 'goal-nueva-12' }), T('goal POST'), 201).goal;
  check(goalOk(ng) && ng.savedCents === 0 && ng.pct === 0 && ng.history.length === 0, T('goal creada'));
  err(req('POST', '/money/goals', { name: 'Pasada', targetCents: 100, deadline: addDays(today, -3), requestId: 'goal-pasada-12' }), T('goal fecha pasada'), 400);
  let cg = ok(req('POST', `/money/goals/${ng.id}/contribute`, { kind: 'contribute', amountCents: 3000, requestId: 'contrib-1-1234' }), T('contribute')).goal;
  check(cg.savedCents === 3000 && cg.pct === 30 && cg.history.length === 1 && cg.history[0].deltaCents === 3000, T('contribute aplica'));
  cg = ok(req('POST', `/money/goals/${ng.id}/contribute`, { kind: 'contribute', amountCents: 3000, requestId: 'contrib-1-1234' }), T('contribute replay')).goal;
  check(cg.savedCents === 3000, T('contribute replay no se aplica dos veces'));
  err(req('POST', `/money/goals/${ng.id}/contribute`, { kind: 'withdraw', amountCents: 9000, requestId: 'contrib-2-1234' }), T('withdraw de más'), 400);
  cg = ok(req('POST', `/money/goals/${ng.id}/contribute`, { kind: 'withdraw', amountCents: 1000, requestId: 'contrib-3-1234' }), T('withdraw')).goal;
  check(cg.savedCents === 2000 && cg.history[cg.history.length - 1].deltaCents === -1000, T('withdraw aplica'));
  err(req('POST', '/money/goals/no-existe/contribute', { kind: 'contribute', amountCents: 100, requestId: 'contrib-4-1234' }), T('contribute 404'), 404);
  ok(req('PATCH', `/money/goals/${ng.id}`, { name: 'Patinete eléctrico' }), T('goal PATCH'));
  ok(req('DELETE', `/money/goals/${ng.id}`), T('goal delete'));
  err(req('DELETE', `/money/goals/${ng.id}`), T('goal delete 404'), 404);

  // resumen
  const sm = ok(get(`/money/summary?month=${month}`), T('/money/summary'));
  check(sm.month === month && sm.previousMonth === addMonthsStr(month, -1), T('summary meses'));
  check([sm.incomeCents, sm.expenseCents, sm.savingsCents].every(Number.isInteger) && sm.savingsCents === sm.incomeCents - sm.expenseCents, T('summary ahorro = ingresos - gastos'));
  check(sm.byCategory.reduce((a, c) => a + c.spentCents, 0) === sm.expenseCents, T('summary byCategory suma el gasto'));
  check(sm.byCategory.every((c, i, a) => (i === 0 || a[i - 1].spentCents >= c.spentCents) && isStr(c.category) && isNum(c.pct) && isBool(c.overBudget) && isBool(c.orphan) && Number.isInteger(c.previousCents) && c.deltaCents === c.spentCents - c.previousCents && (c.budgetCents === null || Number.isInteger(c.budgetCents))), T('summary byCategory forma'));
  check(sm.incomeByCategory.reduce((a, c) => a + c.incomeCents, 0) === sm.incomeCents, T('summary incomeByCategory'));
  check(sm.change.savingsCents === sm.savingsCents - sm.previous.savingsCents && (sm.change.expensePct === null || isNum(sm.change.expensePct)), T('summary change'));
  check(isArr(sm.forecast.pending) && sm.forecast.projectedSavingsCents === sm.savingsCents + sm.forecast.pendingIncomeCents - sm.forecast.pendingExpenseCents, T('summary forecast'));
  check(sm.forecast.pending.every((p) => isStr(p.recurringId) && isStr(p.name) && isStr(p.category) && Number.isInteger(p.amountCents) && isIso(p.dueDate) && isBool(p.overdue) && p.overdue === (p.dueDate < today)), T('summary pending forma'));
  check(sm.goals.length >= 3 && sm.goals.every(goalOk), T('summary goals'));
  const prevSm = ok(get(`/money/summary?month=${sm.previousMonth}`), T('summary mes anterior'));
  check(prevSm.forecast.pending.length === 0 && prevSm.incomeCents === sm.previous.incomeCents && prevSm.expenseCents === sm.previous.expenseCents, T('mes cerrado sin previstos y coherente'));
  check(prevSm.incomeCents > 0 && prevSm.expenseCents > 0, T('hay datos de meses anteriores'));
  // un fijo ya apuntado no sale como previsto
  const pend = sm.forecast.pending[0];
  if (pend) {
    ok(req('POST', '/money/entries', { amountCents: pend.amountCents, kind: pend.kind, category: pend.category, date: today, note: pend.name, recurringId: pend.recurringId, requestId: 'req-pend-12345' }), T('apuntar fijo previsto'), 201);
    const sm2 = get(`/money/summary?month=${month}`).body;
    check(!sm2.forecast.pending.some((p) => p.recurringId === pend.recurringId && p.dueDate === pend.dueDate), T('fijo apuntado deja de estar previsto'));
  }
  err(get('/money/summary?month=2026-1'), T('summary mes inválido'), 400);

  // CSV
  const csv = get('/money/export.csv');
  check(csv.status === 200 && isStr(csv.text) && csv.text.startsWith('﻿fecha;tipo;categoria;importe_eur;nota;persona'), T('csv cabecera con BOM'));
  const lines = csv.text.replace(/^﻿/, '').trim().split('\r\n');
  check(lines.length > 20 && lines.slice(1).every((l) => l.split(';').length >= 6 && /^\d{4}-\d{2}-\d{2};(gasto|ingreso);/.test(l) && /;\d+,\d{2};/.test(l)), T('csv filas'));
  const csvM = get(`/money/export.csv?month=${month}`);
  check(csvM.text.trim().split('\r\n').slice(1).every((l) => l.startsWith(month)), T('csv de un mes'));
  err(get('/money/export.csv?month=mal'), T('csv mes inválido'), 400);
  ok(req('POST', '/money/entries', { amountCents: 100, kind: 'expense', category: 'Otros', date: today, note: '=SUMA(A1)', requestId: 'req-csv-123456' }), T('nota con fórmula'), 201);
  check(get(`/money/export.csv?month=${month}`).text.includes("'=SUMA(A1)"), T('csv anti inyección de fórmulas'));

  // 403: usuario sin acceso a Economía
  demoReset({ today, user: 'lucas' });
  for (const [m, p] of [['GET', '/money/categories'], ['GET', '/money/entries'], ['GET', '/money/summary'], ['GET', '/money/export.csv'], ['POST', '/money/goals'], ['GET', '/money/ruta-inexistente']]) {
    err(req(m, p, m === 'POST' ? {} : undefined), T(`403 ${m} ${p}`), 403);
  }
  check(get('/me').body.user === 'lucas' && get('/export').body.data.money === undefined, T('export sin economía para quien no tiene acceso'));
  demoReset({ today });

  // ---- Errores generales ----
  err(get('/no-existe'), T('ruta desconocida'), 404);
  err(get('/money/no-existe'), T('ruta money desconocida'), 404);
  err(req('DELETE', '/weather'), T('método no permitido'), 405);
  err(req('PUT', '/tasks', {}), T('PUT /tasks'), 405);
  err(req('PUT', '/money/entries', {}), T('PUT /money/entries'), 405);

  // ---- Las respuestas son copias: tocar el resultado no cambia el estado ----
  const t1 = get('/tasks').body.tasks;
  t1[0].text = 'MODIFICADO';
  check(get('/tasks').body.tasks[0].text !== 'MODIFICADO', T('las respuestas son copias'));
}

function addMonthsStr(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

// Varias fechas «de hoy»: fin de mes, mes corto, año bisiesto, principio de mes y la fecha real
const real = new Date();
const realIso = `${real.getFullYear()}-${String(real.getMonth() + 1).padStart(2, '0')}-${String(real.getDate()).padStart(2, '0')}`;
for (const day of ['2026-10-28', '2027-03-01', '2028-02-29', '2026-12-31', '2026-02-28', realIso]) runAll(day);

// ---- PIN de la demo ----
check(DEMO_PIN === '1234', 'PIN de la demo es 1234');
check(pin.isPinRecord(DEMO_PIN_RECORD), 'registro del PIN con la forma esperada');
check(pin.checkPin(DEMO_PIN, DEMO_PIN_RECORD) === true, 'el PIN 1234 abre la huella de la demo');
check(pin.checkPin('4321', DEMO_PIN_RECORD) === false && pin.checkPin('12345', DEMO_PIN_RECORD) === false, 'otros PIN no abren');

// ---- Sin red, sin almacenamiento, sin datos personales ----
check(fetchCalls === 0, `no se llamó a fetch (${fetchCalls} llamadas)`);
const mockSrc = readFileSync(join(src, 'demo', 'mockServer.ts'), 'utf8');
check(DEMO_MARKER === '__LAR_DEMO_MOCK_SERVER__' && mockSrc.includes(DEMO_MARKER), 'marca del simulador presente');
for (const bad of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'navigator.']) {
  check(!mockSrc.includes(bad), `el simulador no usa ${bad}`);
}
const nonTypeImports = mockSrc.split('\n').filter((l) => /^import\s/.test(l) && !/^import type\b/.test(l));
check(nonTypeImports.length === 0, 'el simulador solo tiene import type');
check(!/https?:\/\/(?!\S*example)/i.test(mockSrc.replace(/\/\/.*$/gm, '')), 'el simulador no contiene direcciones web');
check(!/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}/.test(mockSrc), 'el simulador no contiene correos');
check(!/\b[6-9]\d{2}[ .]?\d{3}[ .]?\d{3}\b/.test(mockSrc.replace(/600 000 00\d/g, '')), 'los únicos teléfonos son 600 000 00x (inventados)');

// Todos los datos que puede devolver el simulador: sin correos, enlaces ni teléfonos reales
demoReset({ today: realIso });
const dump = JSON.stringify([get('/export').body, get('/devices').body, get('/stickers').body]);
check(!/@/.test(dump) && !/https?:/i.test(dump), 'la exportación de ejemplo no tiene correos ni enlaces');

// Ningún otro fichero de la app hace fetch fuera de api.ts, y api.ts decide la demo ANTES de cualquier fetch
function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}
const offenders = walk(src).filter((p) => !p.endsWith(join('src', 'api.ts')) && !p.endsWith(join('src', 'demo', 'mockServer.ts')) && /\bfetch\s*\(/.test(readFileSync(p, 'utf8')));
check(offenders.length === 0, `fetch( solo en src/api.ts (fuera: ${offenders.join(', ')})`);
const apiSrc = readFileSync(join(src, 'api.ts'), 'utf8');
for (const fn of ['export async function call<', 'export async function callText(']) {
  const start = apiSrc.indexOf(fn);
  const body = apiSrc.slice(start, apiSrc.indexOf('\nexport ', start + 10));
  const d = body.indexOf("process.env.EXPO_PUBLIC_DEMO === '1'");
  const f = body.indexOf('await fetch(');
  check(d !== -1 && f !== -1 && d < f, `${fn.trim()} decide la demo antes del fetch`);
}
const cfgSrc = readFileSync(join(src, 'config.ts'), 'utf8');
check((cfgSrc.match(/process\.env\.EXPO_PUBLIC_DEMO === '1'/g) ?? []).length >= 3, 'config.ts: loadConfig, saveConfig e isConfigured contemplan la demo');

// i18n: las claves de la demo existen en es, en y fr
const keys = ['demo.banner', 'demo.feedback', 'demo.settingsTitle', 'demo.settingsNote', 'demo.settingsBody', 'demo.pin', 'demo.pinHint'];
for (const l of ['es', 'en', 'fr']) {
  const txt = readFileSync(join(src, 'i18n', `${l}.ts`), 'utf8');
  for (const k of keys) check(txt.includes(`'${k}':`), `${l}.ts tiene ${k}`);
}

if (failures.length > 0) {
  console.error(`FALLOS (${failures.length}):`);
  for (const f of failures.slice(0, 60)) console.error('  -', f);
  if (failures.length > 60) console.error(`  ... y ${failures.length - 60} más`);
  console.error(`\n${passed} comprobaciones correctas, ${failures.length} fallidas.`);
  process.exit(1);
}
console.log(`OK: ${passed} comprobaciones correctas; fetch llamado ${fetchCalls} veces.`);
