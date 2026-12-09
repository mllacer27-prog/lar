# API del Worker v2.4 (contrato para la app)

Autor: HEFESTO. Todas las rutas son JSON y exigen la cabecera `x-api-key: <clave de la persona>`, **salvo** `GET /health` y la página pública de invitado `GET /g/:token` (opcional, apagada por defecto). Los errores son siempre `{"error":"mensaje en español"}`. Las rutas nuevas rechazan campos desconocidos (400 «Hay campos que no se admiten»). Cuerpo máximo 4 KB (16 KB en `PUT /emergency`, `/school/:who`, `/routines/:who`, `/meals`).

Códigos comunes: `400` validación · `401` clave mala **o bloqueada** (mismo mensaje) · `403` función desactivada / dispositivo no permitido · `404` no existe · `405` método no permitido · `409` conflicto · `413` cuerpo grande · `429` límite (cabecera `Retry-After`) · `503` almacén KV caído (cabecera `Retry-After: 5`).

Nombres de niños: `who` es un **nombre de pila o apodo** (1-30 letras, espacios, guion o apóstrofo; sin números, enlaces ni arrobas). Los días se escriben sin tilde: `lunes martes miercoles jueves viernes sabado domingo`. Fechas `AAAA-MM-DD`, horas `HH:MM`, todo en hora de Madrid.

---

## 1. Estrellas y premios

### Tareas (cambios)
- `POST /tasks` acepta además `stars` (entero 0-5, por defecto 0). `PATCH /tasks/:id` también.
- Toda tarea devuelta lleva `stars` (0 si es antigua). Una tarea aprobada lleva `approvedBy` y `approvedAt`.
- Una tarea **ya aprobada** no admite cambiar `stars`, `who` ni `done`: `409 «La tarea ya está aprobada; no se pueden cambiar sus estrellas, la persona ni si está hecha»`.

### `POST /tasks/:id/approve` (cuerpo vacío o `{}`)
Aprueba una tarea hecha con estrellas. **Idempotente**: solo se concede UNA vez por tarea.
- 200 `{"task":{...},"awarded":true|false,"who":"Mauro","stars":3,"balance":7}` (`awarded:false` si ya estaba aprobada; el saldo no cambia).
- Los puntos van a `task.who`, no a quien aprueba.
- 404 tarea inexistente · 409 `«La tarea aún no está hecha»` · 400 `«Esta tarea no da estrellas»`.

### `GET /stars`
`{"balances":{"Mauro":7,"Lucía":0},"prizes":[{"id","name","cost","by","at"}],"recent":[{"at","who","n":3,"label":"Recoger la mesa"}]}` — `n` positivo = gana, negativo = canjea; `recent` = últimos 20, el más nuevo primero. El saldo nunca es negativo. Solo salen personas con algún movimiento.

### Premios
- `GET /prizes` → `{"prizes":[...]}`
- `POST /prizes` `{name (1-40), cost (entero 1-200), id? }` → 201 `{"prize"}` (200 si el `id` ya existía). Máximo 30 premios (`400 «Hay demasiados premios; borra alguno»`).
- `DELETE /prizes/:id` → `{ok:true}` · 404.
- `POST /prizes/:id/redeem` `{who}` → 200 `{"ok":true,"who","prize":{"id","name","cost"},"balance":n}`. `400 «No hay estrellas suficientes (tiene 3, cuesta 10)»` si no alcanza. 10 canjes/minuto por persona.

## 2. Ficha de emergencia

Un campo es siempre `{"value":"texto","share":true|false}` (`share` por defecto `false`; `value` puede ser `""`).

```json
{
  "people":   [ {"name":F,"allergies":F,"medication":F,"blood":F} ],      // máx 8; name = nombre de pila (≤30); allergies/medication ≤120; blood ∈ "", A+ A- B+ B- AB+ AB- O+ O-
  "contacts": [ {"name":F,"phone":F} ],                                     // máx 6; name ≤40; phone 3-15 dígitos (+ espacios . - ( ))
  "doctors":  [ {"name":F,"phone":F} ],                                     // pediatra / centro de salud, máx 4
  "insurance": {"company":F,"paperLocation":F},                             // company ≤60, paperLocation ≤80. NUNCA número de póliza
  "notes": F                                                                 // ≤300
}
```
Reglas: sin HTML aceptado como marcado (se guarda tal cual y se escapa al mostrarlo), sin enlaces ni correos, y **en los campos que no son teléfono se rechaza cualquier número de 6 o más cifras** (`«No escribas números de póliza, documentos ni teléfonos en este campo»`).

- `GET /emergency` → `{"emergency":{people,contacts,doctors,insurance,notes,"updatedAt","updatedBy"},"guestEnabled":false}` (ficha vacía si no existe).
- `PUT /emergency` (cuerpo = la ficha, reemplaza todo) → `{"emergency":{...}}`. 10 guardados/hora por persona.

### Enlace de invitado (opcional)
Solo existe si el Worker tiene `EMERGENCY_GUEST=on`; si no, `POST` da `403 «El enlace de invitado de emergencia está desactivado»`.
- `POST /emergency/share` `{"hours":1-48}` → 201 `{"link":{"id","token","path":"/g/<token>","url":"https://…/g/<token>","createdAt","expiresAt","hours"}}`. **El token solo se ve aquí** (144 bits; en el servidor solo queda su huella). Máximo 3 activos: `409 «Ya hay 3 enlaces activos; revoca alguno»`. 6 altas/hora.
- `GET /emergency/share` → `{"enabled":bool,"links":[{"id","createdAt","expiresAt","by"}]}` (solo activos; sin tokens).
- `DELETE /emergency/share/:x` — `x` = el token o el `id` de la lista → `{ok:true}` · 404 `«Enlace no encontrado»`. Funciona aunque la función esté apagada.
- **Pública** `GET /g/:token` → página HTML mínima de solo lectura con los campos `share:true`. Token malformado, desconocido, caducado, revocado **o función apagada**: la misma página 404 «Enlace no válido o caducado» (idéntica byte a byte). Cabeceras: CSP `default-src 'none'; style-src 'sha256-…'`, `X-Robots-Tag: noindex`, `no-store`, `no-referrer`. Límite por IP: 12 visitas y 5 fallos cada 10 min (429 con página genérica).

## 3. Bloqueo de clave (móvil perdido)
- `POST /me/block` `{"user":"nombre"}` → `{ok:true,"user"}`. Solo otro usuario: `400 «No puedes bloquear tu propia clave»`; `404 «Esa persona no existe»`. Idempotente.
- `DELETE /me/block/:user` → `{ok:true}` (mismas reglas).
- `GET /me/blocked` → `{"blocked":[{"user","by","at"}]}`.
- Una clave bloqueada recibe `401 «Clave de acceso incorrecta»` (idéntico a una clave mala y cuenta como fallo). Efecto en ≤ 30 s en la instancia que la sirve y hasta ~60 s en otras (caché + KV eventual). Si se cambia la clave en Cloudflare, la nueva no está bloqueada. 10 acciones/hora.

## 4. Copia de seguridad
- `GET /export` → `{"app":"lar","version":"2.4","exportedAt","data":{"tasks":[],"shopping":[],"events":[],"prizes":[],"stars":{"base":{…}|null,"entries":[]},"emergency":{…}|null,"school":{…}|null,"meals":{…}|null,"routines":{…}|null,"mode":{…}|null}}`. **No** incluye pegatinas, claves, tokens de invitado ni bloqueos. 6/hora por persona. Lleva datos sensibles (ficha): guárdalo con cuidado.
- `GET /backups` → `{"backups":[{"date":"2026-11-01","bytes":n}],"notice":"…"}`. Copias automáticas: domingo ~22:00 Madrid, se conservan las 4 últimas. **Están en la misma cuenta de Cloudflare: no son una copia externa**; usa `GET /export` para guardar una fuera.
- `POST /restore` `{"date":"AAAA-MM-DD","confirm":"RESTAURAR"}` → 200 `{"ok":true,"date","done":bool,"applied":n,"pending":n}`. Reemplaza tareas, compra, citas, premios, estrellas y documentos por los de la copia (lo que no está en la copia se borra); no toca pegatinas ni claves. Valida toda la copia antes de escribir. Si `done:false` (límite de operaciones por petición), **repetir la misma llamada** hasta `done:true`. Antes de empezar se guarda lo actual en `prerestore:v1`. Errores: `400 «Para restaurar escribe RESTAURAR»`, `404 «No existe esa copia»`, `500 «La copia está dañada; no se ha cambiado nada»` (sin escribir nada). 10 llamadas/hora por persona (cuentan las repeticiones).

## 5. Horario del cole
- `GET /school` → `{"kids":[{"who","days":{"lunes":{"subjects":[],"gear":[]},…,"viernes":{…}}}]}`
- `PUT /school/:who` `{"days":{"lunes":{"subjects":["Mates"],"gear":["Chándal"]}, …}}` (días omitidos = vacíos; asignaturas ≤10 de ≤30; material ≤10 de ≤40) → `{"kid":{…}}`. Máximo 8 niños.
- `DELETE /school/:who` → `{ok:true}`.
- `GET /school/tomorrow` → `{"date","weekday","schoolDay":bool,"vacation":bool,"kids":[{"who","subjects":[],"gear":[]}]}`. `schoolDay` es falso en fin de semana o en vacaciones (y `kids` va vacío).
- Correo de las 22:00: añade `Mañana <nombre>: <asignaturas>. Llevar: <material>.` solo si mañana es lectivo y no hay vacaciones.

## 6. Rutinas
- `GET /routines` → `{"kids":[{"who","morning":[{"id":"m1","text"}],"evening":[{"id":"e1","text"}],"leaveAt":"08:15"|null}]}`
- `PUT /routines/:who` `{"morning":["Vestirse",…],"evening":[…],"leaveAt":"HH:MM"|null}` (≤12 pasos de ≤40; ids por posición `m1…m12`, `e1…e12`; reordenar cambia qué paso es cuál) → `{"kid":{…}}`. Máximo 8 niños. `DELETE /routines/:who`.
- `POST /routines/:who/check` `{"id":"m2","done":true}` → `{ok:true}` (idempotente; se guarda por día de Madrid con caducidad de 2 días). 404 si el paso no existe.
- `GET /routines/today` → `{"date","kids":[{"who","leaveAt","morning":[{"id","text","done"}],"evening":[…]}]}`.

## 7. Comidas
- `GET /meals` → `{"meals":{"lunes":{"comida":"","cena":""},…,"domingo":{…}}}` (siempre los 7 días).
- `PUT /meals` `{"lunes":{"comida":"Lentejas","cena":"Tortilla"},…}` (comida/cena ≤60, pueden ir vacías; días omitidos = vacíos) → `{"meals":{…}}`.
- `POST /meals/to-shopping` `{"items":["Lentejas",…]}` (1-20 nombres ≤60) → `{"added":["…"],"marked":["…"],"skipped":["…"]}`: crea productos puntuales marcados (`once:true`, `low:true`); si ya existe uno con ese nombre sin marcar lo marca; si ya estaba marcado lo salta. Comparación sin mayúsculas. Repetir la llamada no duplica. `400` si no cabe (200 productos).

## 8. Mantenimiento
- Las citas aceptan `kind:"maintenance"` (con cualquier `repeat`). Correo del día anterior: `Revisión: caldera`. El resumen del domingo añade «Revisiones en los próximos 30 días» (una línea por revisión, con su primera fecha).

## 9. Modo vacaciones
- `GET /mode` → `{"vacation":{"from","to"}|null}`
- `PUT /mode` `{"vacation":{"from":"2026-12-22","to":"2027-01-07"}|null}` → igual. `from ≤ to`, fechas reales, rango ≤ 120 días (`400`). En el rango no se avisa del horario escolar ni `schoolDay` es verdadero.

## Límites de elementos
Tareas 300 · compra 200 · citas 300 · premios 30 · movimientos de estrellas 500 vivos (se compactan los de más de 24 h) · invitados 3 · niños 8 (horario) y 8 (rutinas) · personas 8, contactos 6, médicos 4 en la ficha · pegatinas 100.

## Cron
Sin cambios: `*/10 15,16 * * 2` y `*/10 20,21 * * *`. La copia semanal se hace dentro del segundo (domingo, 22:xx Madrid).

---

## Cambios tras auditoría (solo aditivos o de endurecimiento; lo de aquí PREVALECE sobre el texto anterior si se contradicen)

Ninguna ruta, campo ni código de éxito anterior desaparece. Cambios de comportamiento a tener en cuenta:

1. **Reemplazos con cuerpo vacío (H-1).** `PUT /emergency`, `PUT /meals`, `PUT /school/:who` y `PUT /routines/:who` exigen un **objeto JSON con al menos una clave**: cuerpo vacío, `null`, `[]`, `"x"`, un número o `{}` → `400 «El cuerpo debe ser un objeto con datos»` y no se cambia nada. Para vaciar a propósito envía el objeto explícito (`{"people":[]}`, `{"days":{}}`, `{"lunes":{"comida":"","cena":""}}`, `{"morning":[]}`). Al reemplazar la ficha se guarda la anterior 30 días (interno, `emergency:prev`).
2. **Copias (H-2, H-13).** `GET /backups` → cada copia lleva además `valid` (bool) y `skipped` (nº de elementos antiguos no válidos que no se restaurarían) y la respuesta lleva `warnings: []` (frases en español para mostrar). `POST /restore` y `POST /restore/rollback` devuelven además `skipped` y `snapshot`. Un elemento antiguo que ya no cumple las reglas de la API (fecha imposible, id de menos de 8 caracteres, nombre de niño no permitido, saldo fuera de rango…) se **omite y se cuenta** en vez de dar 500; lo que ya existe en vivo con ese id no se borra. Una copia con la estructura rota sigue dando `500 «La copia está dañada; no se ha cambiado nada»` sin escribir nada y se marca `valid:false`.
3. **Restauración (H-3).** Nuevo: `GET /restore/status` → `{"job":{"source":"2026-11-01","by","at","snapshot"}|null,"snapshots":[{"id":"20261102T100000Z","bytes","source"}]}` y `POST /restore/rollback` `{"snapshot":"<id>","confirm":"RESTAURAR"}` (mismo cuerpo de respuesta que `/restore`; repetir hasta `done:true`; funciona también con una restauración a medias). Cada restauración nueva guarda su propia instantánea (`prerestore:<id>`, 30 días, se conservan 3; **ya no existe `prerestore:v1`**, que era interno). Cupo: **3 restauraciones nuevas por hora** y 60 continuaciones/hora (antes 10 llamadas/hora en total). Mientras haya una restauración sin terminar, empezar otra distinta → `409 «Hay otra restauración sin terminar…»` (el rollback sí puede sustituirla).
4. **Bloqueo de claves (H-4, H-5, H-9).** `POST /me/block`: quien ya está bloqueado (aunque su caché no lo sepa) recibe `401`; si el bloqueo dejaría a toda la casa sin una clave utilizable → `409 «No se puede bloquear: se quedaría sin acceso toda la casa»` (y se deshace). Una clave bloqueada **ya no cuenta en el límite de fallos por IP** (los demás de la misma IP siguen entrando): tiene su propio límite de 20 intentos/minuto por clave (`429`). Bloquear a alguien revoca además los enlaces de invitado que creó. Recuperación si todos quedan fuera: ver NOTAS-HEFESTO §9.
5. **Estrellas (H-7, H-8).** `POST /prizes/:id/redeem` tarda ~0,5 s más (segunda comprobación) y puede dar `400 «No hay estrellas suficientes (…)»` también a un canje simultáneo que pierda la carrera. `POST /tasks/:id/approve`: nuevos `400 «Se ha llegado al máximo de estrellas por persona y día (40)…»` (STARS_DAILY_MAX) y `429` tras 60 aprobaciones nuevas por persona y día. Repetir una aprobación ya hecha sigue siendo gratuito (200, `awarded:false`).
6. **Texto (H-11).** Se rechazan además (400) enlaces ofuscados (`hxxp`, `[.]`, `(arroba)`, caracteres de ancho completo, acortadores como bit.ly) en cualquier texto, y en los campos de texto de la ficha 8 o más cifras en total (cualquier dígito Unicode) o 6 seguidas con separadores. Las fechas con barras cuentan como cifras: escribirlas con letras.
7. **Correo del cole (H-12).** Variable opcional `SCHOOL_MAIL_NAMES=off`: la línea pasa a `Mañana: <asignaturas>. Llevar: <material>.` sin nombre. Por defecto sigue con nombre de pila.
8. **Invitado (H-10).** Además del límite por IP: tope global de 150 lecturas/minuto por instancia y soporte del binding opcional `RL_GUEST`; superado → `429` con la página genérica y `Retry-After: 60`.
