# NOTAS-HEFESTO: Worker v2.2 (v2.1 + pegatinas opacas + amanecer/atardecer) · **actualizado a v2.4: ver §8**

Autor: HEFESTO (servidor). Entregable: `worker/index.mjs` (v2.2, un solo archivo, sin dependencias, compatible con Cloudflare Workers). Respaldos: `worker/index.v2_1.mjs` (v2.1, antes de las pegatinas) y, de la versión original, `worker/index.v2.mjs` (idéntica byte a byte a la que auditaron Holmes y Argos, md5 `40ed013b…`). No se ha publicado nada ni se ha usado red. No se ha tocado ningún otro archivo del proyecto (ni `/home/claude/luces-v2`).

Pruebas: `bash RUTA-LOCAL` (salida guardada en `.../hefesto/out/resultado-run-all.txt`). Resultado: **todo pasa** (ver §4).

## 1. Qué cambia (por punto del encargo)

1. **Lectura de KV.** Todo acceso a KV pasa por `kvOp()`: cualquier excepción (lectura, escritura, `list`, límite 429, red) sube como **503** «El almacén de datos no responde; inténtalo de nuevo en un momento» (con `Retry-After: 5`) y el detalle va a `console.error`. Ya no existe ningún `catch { return [] }`. Un elemento o una lista antigua con JSON dañado da **500** «Los datos guardados (clave) están dañados; avisa al administrador» y **no se escribe nada encima**. El cron tampoco envía nada si no puede leer (antes mandaba «nada pendiente» y lo marcaba como enviado).
2. **Claves.** Mínimo **24 caracteres** (cada clave, tras recortar espacios). `parseKeys` falla cerrado (**503 «Servidor sin configurar»**, el motivo solo en el log, nunca la clave) ante: entrada sin `:`, usuario vacío, clave vacía o solo espacios, usuario repetido, clave repetida, `APP_API_KEY` corta o igual a otra, o ninguna clave. Comas sobrantes y espacios alrededor se toleran; `APP_API_KEY` se recorta como `APP_API_KEYS`. Una cabecera `x-api-key` ausente o vacía nunca coincide con nada.
3. **Concurrencia / almacén.** Una clave KV por elemento: `item:task:<id>`, `item:shop:<id>`, `item:event:<id>` (valor = JSON del elemento; además una copia en los **metadatos** si cabe en ~1 KB, así listar es **una sola operación `list()`**; si no cabe se lee por clave). `list()` con `limit` y paginación (hasta 5 páginas de 1000). Dos personas que tocan elementos distintos ya nunca se pisan. Detalles:
   - Tope por colección (300 tareas, 200 productos, 300 citas): se cuenta con `list`, y cerca del tope se vuelve a contar tras escribir y quien sobra se retira (nunca se supera el máximo aunque lleguen altas simultáneas).
   - **Idempotencia**: `PATCH` escribe valores absolutos y no escribe si no cambia nada; el alta acepta un `id` opcional elegido por el cliente (si ya existe devuelve el mismo elemento con 200 en vez de duplicar; si se acaba de borrar, 409); «Ya la he hecho» (`/shopping/bought`) es repetible y por elemento; la migración y el cron son idempotentes.
   - **Borrado sin «resurrecciones»**: `DELETE` escribe una lápida `del:<tipo>:<id>` (TTL 2 min) antes de borrar y `PATCH` la comprueba después de escribir; así editar y borrar a la vez (que en v2 resucitaba la tarea en la mitad de los intentos) ya no deja el elemento vivo.
   - **Migración con compatibilidad**: la primera vez que se toca cada colección, si no existe `migrated:<colección>`, se lee la lista antigua (`tasks:v1`, `shop:v1`, `events:v1`), se convierte cada elemento (sin pisar los que ya existan) y se escribe la marca. La lista antigua **se deja intacta** (copia de seguridad). Se trocea de 40 en 40 (límite de operaciones por invocación del plan gratuito): si hay más, responde 503 «se están pasando los datos…, vuelve a intentarlo» y continúa en la siguiente petición. Los productos y citas antiguos (sin `at`) conservan su orden.
   - **Caducidad automática** (nueva, sin código de purga): las tareas hechas caducan a los 30 días de marcarlas; las citas, 30 días después de su fecha. Esto evita que los topes bloqueen las altas. Si no la quieres, quita `expirationFor`.
   - **Límites de KV (documentados en la cabecera del archivo)**: sin transacciones ni compare-and-set; **consistencia eventual** (hasta ~60 s entre centros de datos: un `GET` desde otra ubicación puede tardar en ver un alta/baja, y `list()` también); 1 escritura/segundo por clave; metadatos ≤ 1 KB; 1000 claves por `list()`; 50 operaciones por invocación en el plan gratuito (1000 en el de pago); editar a la vez el *mismo* elemento sigue siendo «gana el último».
4. **Dispositivos.**
   - `DEVICE_ALLOWLIST` (opcional, ids separados por comas): si existe, `/devices` solo lista esos, y `/commands`, `/devices/:id/state` y `/devices/:id/set` devuelven **403** «Ese dispositivo no está permitido» para el resto **sin llamar a Tuya**. Mal formada (id con forma rara, `;`, solo comas) = **503** en las rutas de dispositivos (fallo cerrado: jamás «todo permitido» por un error de tecleo). Vacía/en blanco = sin restricción. Las **escenas** no se filtran (una escena la define SmartLife y puede tocar cualquier cosa).
   - **Pertenencia al usuario Tuya**: antes de actuar sobre un id se comprueba que sale en el listado de ese `TUYA_UID` (cierra el hallazgo C-1 de Argos: ids de otras cuentas del proyecto). El listado se guarda 60 s (lo rellena también `GET /devices`), así que lo normal es **0 llamadas extra**; un id desconocido solo fuerza una relectura si la caché tiene más de 15 s (un dispositivo recién añadido funciona enseguida y una ráfaga de ids falsos no gasta cuota). Ajeno = **403** «Ese dispositivo no es de esta casa».
   - **Termostato**: sin `min`/`max` válidos en la especificación → 400 (no se envía nada; antes aceptaba 99999); entero obligatorio (`21.5` y `"23"` ya no dicen «fuera de rango»); `step` respetado (desde `min`); **escala**: el mensaje de rango se da en unidades reales («Valor fuera de rango: de 5 a 35. Con escala 1 el valor se envía multiplicado por 10 (por ejemplo 5 se envía como 50)»). La API sigue siendo la misma: la app envía el valor bruto (215 para 21,5 °C).
   - Además: `code`/`type` del control ya no se pueden pisar desde `values`; entradas `null` en `status`/`functions` ya no tumban el estado; ids duplicados en `/commands` se eliminan; `TUYA_REGION` se valida con `Object.hasOwn` (`constructor` ya no vale) y se acepta en mayúsculas.
5. **Cron de correo.** Mismo código (la hora de Madrid se sigue comprobando con `Intl`), pero ahora el cron dispara cada 10 minutos dentro de la ventana, así un fallo del proveedor se **reintenta**. `sent:<tipo>:<fecha>` (TTL 3 días) solo se escribe si el envío tuvo éxito. Si el correo salió y falla guardar la marca: se reintenta 3 veces y, si sigue fallando, se registra `sent-sin-marcar` **sin relanzar el error** y se recuerda en memoria de la instancia para no reenviar. Dos ejecuciones solapadas comparten el envío (un solo correo). Pluralización («1 producto»/«2 productos»), tareas sin `day` sin «(undefined)», fechas imposibles guardadas se omiten, y los textos antiguos se aplanan y se desactivan sus enlaces al montar el correo. Proveedor `MAIL_PROVIDER` en cualquier capitalización. Los domingos se leen tareas y compra solo ese día (menos operaciones KV).
6. **`/weather`.** Si falla solo la calidad del aire (HTML, red, tiempo agotado, `{error:true}`) devuelve el tiempo con `air:null`; si falla el tiempo, 502 «No se pudo obtener el tiempo». `WEATHER_LAT`/`WEATHER_LON` vacías, con espacios o sin definir (o con formato raro: `0x10`, `1e3`, coma decimal) = error de configuración 500 (antes caían en 0,0). Caché de 10 min que guarda la **promesa** (10 peticiones simultáneas en frío = 1 sola consulta), por coordenadas, y los fallos no se cachean. `daily` incompleto ya no da 502. Coordenadas redondeadas a 2 decimales (~1 km) al enviarlas a Open-Meteo (privacidad, Argos M-6). **Todos** los `fetch` externos (Tuya, Open-Meteo, correo) llevan `AbortSignal.timeout` (8 s; 10 s el correo) con mensajes en español («Tuya tarda demasiado en responder»).
7. **Citas y textos.** La fecha debe existir de verdad (`2026-02-31`, `2100-02-29` → 400); `time` solo `HH:MM` en texto, y `""`/`null` = sin hora (un formulario vacío ya no da error). Longitudes en **caracteres Unicode reales** (un emoji = 1). Todo texto que acaba en el correo (tarea, persona, producto, título) se aplana a **una línea**: saltos de línea, tabuladores, controles y marcas bidi (U+202A-E, U+2066-9) → espacio; invisibles (U+200B, U+2060-4, U+FEFF, U+00AD, U+2800, U+3164, U+FFA0…) se eliminan; un texto que solo contiene invisibles = 400. Los emoji compuestos (ZWJ) se conservan. **Se rechazan (400) los enlaces y direcciones**: `http(s):`, `ftp:`, `www.`, `a@b` y dominios sueltos con TLD frecuentes (`.com .net .org .es .eu .io .app .dev .xyz .top .ru .cn .me .co .cat`), que los clientes de correo convierten en enlace; el correo además desactiva cualquier resto en datos antiguos. Límite conocido: un TLD raro (`pan.xyzz`) no se detecta.
8. **Errores y cabeceras.** Todas las respuestas (incluidas 4xx/5xx, 405, 429, 503 y errores no previstos) pasan por `secure()`: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`. Solo se muestran mensajes propios en español (`httpError`); un fallo interno inesperado da 500 «Error del servidor» y la traza solo va al log. Tuya: respuesta no-JSON, red caída, tiempo agotado, `success:false` sin mensaje → mensajes genéricos en español; los textos en inglés de Tuya nunca llegan a la app (se muestra el código numérico y, para 1106/2008/2009, una traducción: sin permiso / comando no admitido / sin conexión). `failed[].error` de `/commands` no filtra excepciones de JS. `%` mal formado → 400. `/devices` acepta dispositivos sin nombre («Sin nombre»). Ruta existente con método incorrecto → **405 con `Allow`**. `HEAD /health` → 200. Id de dispositivo de forma incorrecta en `/state` y `/set` → 400 (antes 404). `/commands` sin dispositivos con interruptor → 400 (antes 502). Si falta `provider`, «Falta indicar la plataforma» (ya no «undefined»/«[object Object]», y no se refleja lo que mande el cliente). Sin configuración de claves, quien no se ha identificado solo ve «Servidor sin configurar»/«Clave de acceso incorrecta» (no se dice qué secretos faltan); quien ya está identificado sí ve qué variable de Tuya falta. Las rutas de tareas/compra/citas/tiempo ya no exigen las variables de Tuya.
9. **Límites de uso.** Mejora de Argos A-4 sin servicios de pago: el intento fallido se **cuenta antes** de comprobar la clave (una ráfaga simultánea de 200 peticiones con clave mala = 10×401 y 190×429, antes 200×401), el acierto lo devuelve (60 aciertos seguidos no bloquean), `Retry-After` en todos los 429 (600/60/3600 s), fallos de autenticación **auditados** con la IP troceada (`LOG_SALT` opcional), tope duro del mapa de contadores (5000), cupo propio para las rutas que llaman a Tuya (**30/min por usuario**, configurable con `TUYA_MAX_PER_MIN`; protege la cuota de Tuya, Argos M-2), `/notify/test` solo gasta cupo (3/hora) si el correo realmente se envía, y soporte **opcional** del binding de límites de Cloudflare `RL_AUTH` (`[[ratelimits]]` en wrangler; si falla el binding no se bloquea a nadie).
   **Limitación que se documenta, no se puede resolver dentro de un Worker gratuito:** los contadores viven en la memoria de cada instancia (isolate); Cloudflare puede tener varias y reciclarlas, así que el límite real es «10 × nº de instancias» y se reinicia al desplegar. Lo que de verdad frena la fuerza bruta es la longitud de la clave (≥ 24 caracteres ≈ 144 bits con base64). Refuerzo gratuito recomendado, **sin código**: regla de límite de tasa del WAF de Cloudflare sobre el Worker (p. ej. 20 peticiones/min por IP, excepto `/health`). Un límite exacto y global necesita un Durable Object contador.

## 2. Variables y bindings

| Nombre | Estado | Notas |
|---|---|---|
| `APP_API_KEYS` / `APP_API_KEY` | **cambia** | Cada clave ≥ 24 caracteres; sin duplicados ni entradas vacías o mal formadas o el Worker devuelve 503. **Hay que regenerar las claves cortas actuales** y actualizar los Ajustes de la app: `openssl rand -base64 24 \| tr '+/' '-_'` (32 caracteres). |
| `DEVICE_ALLOWLIST` | **nueva**, opcional | `id1,id2,…` (ids de Tuya de 10-40 caracteres `\w`). |
| `TUYA_MAX_PER_MIN` | **nueva**, opcional | Por defecto 30 (rutas `/devices`, `/commands`, `/scenes` y `POST /stickers/:código/run`). |
| `WEATHER_TZ` | **nueva**, opcional | Zona horaria de `/weather` (amanecer/atardecer y días). Por defecto `Europe/Madrid`. |
| `LOG_SALT` | **nueva**, opcional (secret) | Sal para trocear las IP en los logs de autenticación fallida. |
| `RL_AUTH` | **nuevo**, opcional (binding) | `[[ratelimits]] name = "RL_AUTH"` (límite por IP antes de comprobar la clave). |
| `ALLOW_TEST_URLS` | **nueva**, solo pruebas | Sin `=1` se **ignoran** `TUYA_BASE_URL`, `WEATHER_BASE_URL`, `AIR_BASE_URL` y `MAIL_BASE_URL` (Argos B-3: evita mandar la clave del proveedor a un host ajeno). **No definirla en producción.** Las pruebas la ponen. |
| `TASKS` (KV) | igual | Mismo binding. Claves nuevas: `item:task:*`, `item:shop:*`, `item:event:*`, `del:*` (lápidas, 2 min), `migrated:*`, `sent:*` (3 días). Las antiguas `tasks:v1`, `shop:v1`, `events:v1` quedan como copia. |
| **Cron (Triggers)** | **cambia** | Sustituir `0 15,16 * * 2` por **`*/10 15,16 * * 2`** (compra: martes 17:00-17:50 Madrid) y `0 20,21 * * *` por **`*/10 20,21 * * *`** (avisos: 22:00-22:50 Madrid). Siguen siendo 2 triggers. Fuera de la hora de Madrid correspondiente el Worker no hace nada (y no toca KV). Comentario del encabezado actualizado. |
| Resto (`TUYA_*`, `WEATHER_*`, `NOTIFY_EMAILS`, `MAIL_*`) | igual | `MAIL_PROVIDER` ya no distingue mayúsculas; `TUYA_REGION` tampoco. |

Pasos de despliegue (cuando decidas publicar): 1) generar claves nuevas y guardarlas como secreto; 2) cambiar los dos cron; 3) pegar `index.mjs`; 4) abrir la app (o `GET /tasks`, `/shopping`, `/events`) una vez: se migran las listas antiguas; 5) `POST /notify/test` como prueba de humo de la hora de Madrid y el correo; 6) opcional: `DEVICE_ALLOWLIST`, regla de WAF. Vuelta atrás: volver a pegar `index.v2.mjs` y los cron antiguos; lo creado/cambiado *después* de migrar vive solo en las claves nuevas (v2 no lo ve), la lista antigua conserva lo que había en el momento de migrar.

## 3. Cambios visibles para la app (revisar el cliente)

- Claves nuevas ≥ 24 caracteres (Ajustes de la app).
- Códigos nuevos: **503** (KV no responde, config rota; hay `Retry-After`), **405**, **403** (dispositivo ajeno/no permitido), **409** (alta con `id` recién borrado); `/devices/:id/state|set` con id corto → 400; `/commands` sin interruptor → 400.
- Productos y citas incluyen ahora `at` (marca de alta); `POST` de tarea/producto/cita acepta un `id` opcional (reintentos seguros) y devuelve 200 si ya existía.
- **Textos con enlaces o direcciones se rechazan con 400**: la app debe enseñar el mensaje del servidor.
- `time: ""` ahora es válido (sin hora).
- «Ya la he hecho» ya **no borra los productos puntuales que no estaban marcados** «se acaba» (antes sí; Holmes V17); los marcados se borran y los fijos marcados se desmarcan.
- Mensajes de error distintos (todos en español, sin detalles de Tuya). El de rango del termostato explica la escala.
- Las tareas hechas desaparecen a los 30 días y las citas 30 días después de su fecha.
- Cupo de Tuya 30 peticiones/min/usuario: si la app refresca el estado del termostato en bucle, subir `TUYA_MAX_PER_MIN` o espaciar.
- El tiempo usa coordenadas redondeadas (~1 km).

## 4. Pruebas

Directorio `RUTA-LOCAL` (temporal de la sesión: **copia lo que quieras conservar** al repo, p. ej. `tests/`). `bash hefesto/run-all.sh` ejecuta todo y devuelve 0 si pasa:

| Suite | Resultado |
|---|---|
| `worker-test.mjs`, `worker-v2-test.mjs`, `worker-v3-test.mjs` (HTTP simulado con firma Tuya) | 15/15, 24/24, 16/16 comprobaciones (se les añadieron aserciones; antes solo imprimían JSON) |
| `holmes/t1`…`t6` (copias adaptadas) | 37/37, 55/55, 18/18, 35/35, 39/39, 3/3 (187 pruebas; t5 también con `TZ`=Auckland, Los Ángeles y UTC) |
| `argos/verify-patches.mjs` (ahora contra v2.2) | 20 OK; «política por persona» sigue DIFERIDO (§5); pegatinas opacas: implementadas (§6) |
| `hefesto-tests.mjs` (nuevas, 61 casos) | 61/61. Sobre `index.v2.mjs` fallan 56 de 61 |
| `hefesto-stickers.mjs` (pegatinas ST1-ST20 y amanecer/atardecer SUN1-SUN4) | 24/24 |

- **Los 74 fallos confirmados de Holmes** (informe: 112/186 pasaban sobre v2; salida en `holmes/salida-completa.txt`) están cubiertos: las pruebas originales siguen en `scratchpad/holmes/` como evidencia del «antes» y sus copias adaptadas pasan todas con v2.1 («después»). Correspondencia fallo → pruebas: F-01 `t4:D1-D5`, `t5:M8`, `H1a-d`, `S4`; F-02 `t1:A5,A5b,A9`, `K-a…K-e`; F-03 `t4:R1-R7,R10`, `S6,S8,S10,S13`; F-04 `t5:M4,M4b,I3,M7`, `C1-C4`; F-05 `t2:T3,T6-T9`, `P5`; F-06 `t3:W3,W3b,W4,W10,W11`, `W-a,W-b,W-c`; F-07 `t4:V1,V2`, `t5:F5`, `T-a`; F-08 `t1:M4`, `E-a,E-b`; F-09 `t2:C8b,C8c,U1-U3,U12,T16,T16b`, `t5:M15`, `E-c,E-d`; F-10 `t6:X1`, `E-f`; F-11 `t1:M6`, `E-e`; F-12 `t3:W5`, `W-d`; F-13 `t4:V4,V4b,V5`, `T-f`; F-14 `t4:V6,V8,V9`, `t5:M14`, `T-b…T-e`; F-15 `t1:A2,A11,E1,E3,M2,L6,L9`, `t2:C3,C6,C9,C10,U6,U8,T19,K2`, `t3:W11`, `t5:F7,M12`, `C6`, `E-g`; V17 (productos puntuales) `t4:V17`, `S12`.
- **Cambios deliberados en las pruebas anteriores** (el resto se mantiene tal cual; los cambios están marcados `CAMBIO DELIBERADO` o son de adaptación):
  - Entorno: claves de ≥ 24 caracteres (`KEYS` en `holmes/lib.mjs`), `ALLOW_TEST_URLS=1`, lista de dispositivos del simulador dinámica (incluye los ids que cada prueba define), KV con `list/delete/metadatos/expiración` (`kv-sim.mjs`), siembra y lectura con el formato nuevo (`seedItems`/`stored`).
  - `t1:A5,A5b`: antes esperaban 401 con clave vacía en la configuración; ahora config rota = **503** (fallo cerrado). `A8,A9,A10` usan claves largas.
  - `t4:D2` (`tasks:v1` = `null`, `{}`, `5`): antes pedía «lista vacía y sin 5xx» (incompatible con no destruir datos); ahora **500 «dañados»** y el dato queda intacto. `D4,D5`: el fallo transitorio de KV ahora da **503** sin perder nada y el reintento funciona. `R10`: el simulador limita 1 escritura/seg **por clave** (como KV real); antes limitaba globalmente. `R9`: el orden de las citas se comprueba en `GET /events` (se ordena al leer). `R8`: siembra con 299 elementos nuevos.
  - `t5:M4`: el reintento ocurre a las 16:10Z (misma hora de Madrid, cron cada 10 min); `M4b` (nueva) comprueba que los disparos `*/10` de 15-16 UTC (martes) y 20-21 UTC (diario) cubren 17:00-17:50 y 22:00-22:50 de Madrid en invierno y verano con exactamente un envío. `M8,I1`: adaptadas al formato (fallo de `list`, TTL en `kv.ttl`).
  - `worker-test`: «todos fallan por falta de interruptor» ahora 400; mensaje de plataforma sin eco. `worker-v2-test`: id corto → 400, mensaje del 21,5/rango, 503 sin claves. `worker-v3-test`: asunto «(2 productos)», marcas en claves KV nuevas.
  - `argos/verify-patches`: apunta a v2.1; H4 (antes «no cubierto») ahora prueba 20 altas simultáneas = 20 guardadas; H7 comprueba que no se revela qué falta; H5 (política) y TAG (pegatinas) marcados DIFERIDO.
- No cubierto por las pruebas (honestidad): corren en Node 22, no en `workerd`; KV, Tuya, Brevo/Resend y Open-Meteo son simulados; la consistencia eventual real de KV, los límites de operaciones/escrituras por día y el límite de CPU de Workers no se miden; el `Intl`/ICU de `workerd` para la hora de Madrid no se ha probado (probar con `/notify/test` y el primer domingo tras publicar).

## 5. Limitaciones y pendientes

- **Pegatinas opacas**: implementadas en v2.2 (ver §6). Pendiente solo la parte de la app y regrabar las pegatinas antiguas `lucesnfc://cmd/...` (siguen funcionando mientras la app las acepte, pero llevan los ids en claro).
- **Autorización por persona (Argos A-1, `APP_POLICY`)**: no se ha aplicado (no estaba en el encargo): hoy toda clave puede todo; `DEVICE_ALLOWLIST` es global, no por persona. Tampoco `noRemoteOn` (nunca encender planchas por internet).
- Argos A-3 (app), M-4 (proteger pegatinas), M-5 (clave en el móvil), M-7 (despliegue con git/`wrangler`, README desfasado) y B-6 (cadena de suministro): fuera del Worker.
- Privacidad (M-6): solo se redondean las coordenadas; sigue habiendo nombres de menores y citas en claro en KV/logs/correo.
- **Cuotas de KV del plan gratuito** (verifica los números vigentes en la documentación de Cloudflare; a fecha de escribir esto: ~100 000 lecturas, 1 000 escrituras, 1 000 borrados y **1 000 `list()` al día**). El diseño por elemento usa un `list()` por cada listado y por cada alta; una familia normal no llega, pero si la app refresca tareas/compra/citas con mucha frecuencia, el cupo de `list()` es el primero que se agota. Mitigación disponible: caché corta de listados en el Worker o plan de pago de Workers (5 USD/mes), o pasar a Durable Object (SQLite) si se vende la app.
- Contadores de límites por instancia (ver punto 9): refuerzo con WAF.
- La lista de permitidos no se aplica a las **escenas** (ni la comprobación de pertenencia): una escena puede afectar a cualquier dispositivo de su casa en SmartLife.
- La caché de pertenencia puede tardar hasta 15 s en ver un dispositivo nuevo (y hasta 60 s en olvidar uno quitado).
- La detección de enlaces en textos es heurística (TLD frecuentes); no sustituye al filtrado del proveedor de correo.
- Tras migrar, la migración deja `tasks:v1`, `shop:v1`, `events:v1` sin borrar; se pueden borrar a mano pasado un tiempo prudencial.
- Un borrado en un centro de datos y una edición en otro dentro de ~60 s pueden seguir «resucitando» el elemento (la lápida también está sujeta a consistencia eventual).
- `scheduled()` sigue sin avisar a nadie si el proveedor de correo falla durante toda la hora (solo log `cron error`); el reintento cada 10 min lo mitiga. Opcional futuro: marcar `cronfail:<fecha>` y mostrarlo en la app.
- Sugerencias no aplicadas de Holmes: confirmación de «borrar puntuales» al dueño, duplicados de productos (`Leche`/`leche `), `readBody` revisa `Content-Length` solo por encima de 16 KB.

## 6. Pegatinas NFC con identificador opaco (v2.2)

La pegatina lleva solo un código aleatorio; la orden vive en el servidor (KV) y se puede revocar.

**Formato del código**: 24 caracteres base64url (`A-Za-z0-9_-`), 18 bytes de `crypto.getRandomValues` = 144 bits. Validación estricta `^[A-Za-z0-9_-]{24}$` antes de tocar KV. Enlace grabado: `lar://s/<código>` (32 bytes) o `lucesnfc://s/<código>` (37 bytes); entra de sobra en una NTAG213 (~137 bytes útiles).

**Almacén**: una clave KV por pegatina, `sticker:<código>`, con `{name, by, at, action + deviceIds}` o `{name, by, at, scene}`. Máximo 100 pegatinas.

**Rutas** (todas exigen clave de la app; 401 si falta o es mala):

| Ruta | Cuerpo / respuesta |
|---|---|
| `POST /stickers` | `{name, action:"on"\|"off"\|"toggle", deviceIds:[1..20]}` o `{name, scene:"<home>-<id>"}` (no ambos). 201 `{sticker:{code,name,kind,action,devices,by,at}}`. Comprueba `DEVICE_ALLOWLIST` y pertenencia al crear (403). |
| `GET /stickers` | `{stickers:[{code,name,kind:"devices"\|"scene",action,devices:<n>,by,at}]}`. No expone ids de dispositivo ni de escena. |
| `DELETE /stickers/:código` | Revoca. 200; luego 404. |
| `POST /stickers/:código/run` | Ejecuta con la misma respuesta que `/commands` (`{ok, failed}`) o `/scenes/:id/run`. Cuenta en el límite de Tuya (`TUYA_MAX_PER_MIN`, 429 con `Retry-After`). Vuelve a comprobar `DEVICE_ALLOWLIST` y pertenencia al ejecutar. |

Código mal formado, inexistente o revocado: el mismo 404 «Pegatina no encontrada» (los mal formados ni consultan KV). KV caído: 503, nunca 404. Registro de auditoría (`sticker+`, `sticker-run`, `sticker-`) con usuario y huella sha256 de 8 hex del código; el código completo nunca se escribe en logs. `/commands` y `/scenes/:id/run` no cambian.

**Cómo debe usarlo la app**
1. Aceptar los esquemas `lar://s/<código>` y también `lucesnfc://s/<código>`; validar `^[A-Za-z0-9_-]{24}$` en el cliente.
2. Al tocar la pegatina: `POST /stickers/<código>/run` con la clave del usuario que toca (la clave NO va en la pegatina; clonarla sin clave no sirve).
3. 404 = pegatina revocada o desconocida (mostrar «Pegatina no válida»); 403 = dispositivo no permitido; 429 = esperar `Retry-After`; 503 = reintentar luego.
4. Pantalla de gestión: `POST /stickers` para crear y grabar el enlace, `GET /stickers` para listar, `DELETE` para revocar. Consumir la URL de arranque una sola vez (no dejarla en el historial).
5. Las pegatinas antiguas `lucesnfc://cmd/...` siguen siendo válidas para la app si no se retira ese esquema, pero conviene regrabarlas.

Limitaciones: KV es eventualmente consistente, así que una revocación puede tardar hasta ~60 s en verse en otros centros de datos; `GET /stickers` usa un `list()` de KV (cuota diaria del plan gratuito, ver §5).

## 7. `/weather`: salida y puesta del sol

Open-Meteo `daily=sunrise,sunset` con `timezone=Europe/Madrid` (o `WEATHER_TZ`). El JSON añade `sunrise` y `sunset` en la raíz (hoy, `"HH:MM"`) y en cada elemento de `daily`. Si el dato falta o es raro, vale `null` y el resto del tiempo no se ve afectado. Entran en la caché de 10 minutos. La calidad del aire sigue pidiendo `timezone=auto`.

## 8. Worker v2.4 (estrellas, ficha de emergencia, bloqueo de claves, copias, cole, rutinas, comidas, mantenimiento, vacaciones)

Contrato de rutas para la app: `worker/API-v2.4.md`. Respaldo de la versión anterior: `worker/index.v2_3_final.mjs`. Pruebas: `hefesto/hefesto-v24.mjs` (73 casos, incluidas en `run-all.sh`; salida final «TODO PASA»). Comprobado además por mutación: se rompieron a propósito 16 reglas (escape de HTML, bloqueo de la propia clave, confirmación del restore, retirada del canje sobrante, interruptor del invitado, rechazo de clave bloqueada, idempotencia de la aprobación, duplicados de compra, vacaciones, campos desconocidos, caducidad del invitado, listas blancas share, saldo no negativo, tope de invitados, números largos en la ficha, formato del token) y cada una la detecta alguna prueba (las dos que no, `tope de invitados` y `formato del token`, tienen una segunda capa equivalente: la de recuento posterior y el 404 por KV; el formato del token ahora se comprueba además sin tocar KV).

### 8.1 Variables, bindings y cron
| Nombre | Estado | Notas |
|---|---|---|
| `EMERGENCY_GUEST` | **nueva**, opcional | Solo `on` activa `POST /emergency/share` y la página pública `/g/:token`. Sin ella (o con cualquier otro valor) no hay enlaces posibles y `/g/*` da el mismo 404 que un token falso. |
| `RESTORE_BATCH` | **nueva**, opcional | Escrituras por llamada de `POST /restore` (30 por defecto, pensado para el límite de 50 operaciones del plan gratuito; en el plan de pago se puede subir a ~800). |
| `LOG_SALT`, `RL_AUTH`, etc. | igual | `LOG_SALT` también trocea la IP en la auditoría de `/g/`. |
| **Cron (Triggers)** | **SIN CAMBIOS** | Siguen siendo `*/10 15,16 * * 2` y `*/10 20,21 * * *`. La copia semanal se hace dentro del segundo (domingo, hora 22 de Madrid, una vez, con marca `sent:backup:<fecha>`); **no hay que tocar los triggers**. Un fallo del correo no impide la copia ni al revés (cada una se intenta; el primer error se relanza al final como antes). |
| KV `TASKS` | igual | Claves nuevas: `item:prize:*`, `led:*` y `ledger-base:v1` (libro de estrellas), `emergency:v1`, `eg:<huella>` (invitados), `revoked:<huella de clave>`, `school:kid:*`, `routine:kid:*`, `rc:<fecha>:<niño>:<paso>` (TTL 2 días), `meals:v1`, `mode:v1`, `backup:<fecha>` (TTL 40 días), `prerestore:v1`, `restore:job`. |

### 8.2 Decisiones por función
1. **Estrellas.** Libro de movimientos (una clave KV por movimiento). Ganar usa la clave determinista `led:e-<idTarea>`: aprobar dos veces, o 12 a la vez, escribe siempre la misma clave, así que **una tarea puntúa una sola vez** aunque KV no tenga transacciones. El saldo no se guarda: se recalcula repitiendo los movimientos por (fecha, id) y un canje que dejaría el saldo por debajo de 0 **se ignora de forma determinista**; quien canjea escribe, vuelve a leer y, si su canje ha quedado ignorado, lo retira y recibe 400. Resultado probado: 8 canjes simultáneos con saldo para uno = 1 correcto y saldo 0. **Límite de KV**: entre centros de datos distintos (consistencia eventual, ~60 s) dos canjes podrían no verse; el saldo sigue sin ser negativo (uno de los dos se ignora) pero a esa persona se le habría dicho «ok». Limpieza: desde 200 movimientos, los de más de 24 h (cortado a la hora en punto) se pliegan en `ledger-base:v1` y se borran en trozos de 40; tope duro de 500. Carrera teórica conocida: dos limpiezas simultáneas en horas distintas podrían perder un movimiento de justo esa franja de 24 h atrás (probabilidad despreciable en una casa). Una tarea aprobada no deja cambiar `stars`, `who` ni `done` (409). Los puntos van a `task.who`.
2. **Ficha de emergencia.** Documento único `emergency:v1`, lista blanca estricta por campo `{value, share}`; no existe campo de póliza y, en los campos de texto, se rechazan secuencias de 6+ cifras (póliza, DNI, teléfonos) para que nadie la escriba «por error» en `paperLocation` o en notas. Se guarda sin HTML permitido como marcado: el texto se guarda tal cual y **se escapa al generar la página** (`& < > " ' \``). La ficha no entra nunca en los correos (hay prueba) ni en los logs. Enlace de invitado: token de 144 bits (`newStickerCode`), en KV solo la huella sha256 (`eg:<hash>`), TTL real de KV **y** caducidad dentro del registro (se respeta aunque KV tarde en borrar), máximo 3 (recuento antes y después de escribir para altas simultáneas), revocable por token o por id de 12 hex. Página: HTML generado en servidor, solo `share:true`, CSP `default-src 'none'; style-src 'sha256-…'` (el único `<style>` inline está justificado por su hash; no hay scripts, formularios, imágenes ni enlaces salvo `tel:` con solo dígitos), `X-Robots-Tag` y meta `noindex`, `no-store`, `no-referrer`. Mismo 404 byte a byte para malformado, desconocido, caducado, revocado o función apagada; los malformados ni tocan KV. Límite por IP (en memoria de la instancia): 12 visitas y 5 fallos cada 10 min, luego 429 con página genérica. Auditoría `guest/emergency-view|miss|limit` con IP troceada (10 hex con `LOG_SALT`) y huella del enlace, nunca el token. **Recomendado**: regla WAF de Cloudflare para `/g/*` (p. ej. 20 peticiones/min por IP), porque el límite en memoria es por instancia.
3. **Bloqueo de claves.** `revoked:<sha256 de la clave>` (TTL 1 año). Una clave bloqueada recibe el mismo 401 que una mala, cuenta como fallo en el límite de intentos y se audita (`auth/fail` con `blocked:<usuario>`, nunca la clave). Caché en memoria de 30 s por instancia (+ hasta ~60 s de consistencia eventual de KV): en la instancia que bloquea es inmediato; en otra puede tardar hasta ~90 s en notarse. Si KV falla: se usa el último valor conocido; sin ninguno, 503 (fallo cerrado, sin contar como fallo del usuario). Sin binding KV no hay bloqueo posible (las pruebas antiguas sin KV siguen funcionando). Solo se puede bloquear/desbloquear a **otro** usuario. `GET /me/blocked` solo enseña las claves que siguen vigentes en la configuración. **Cupo extra de lecturas**: una lectura KV por clave y 30 s por instancia (en uso normal, pocas al día).
   - **Procedimiento si se pierden las dos claves o dos personas se bloquean a la vez** (puede pasar si se bloquean mutuamente en el mismo instante): (a) Cloudflare > Workers > el Worker > Settings > Variables and Secrets > editar `APP_API_KEYS` con claves nuevas (≥ 24 caracteres: `openssl rand -base64 24 | tr '+/' '-_'`) > Deploy: el hash nuevo no está bloqueado; (b) opcional: borrar a mano en KV las claves `revoked:*` (Storage & Databases > KV > el espacio de nombres > buscar prefijo `revoked:`); (c) poner las claves nuevas en Ajustes de cada móvil. Para un móvil perdido, lo normal es: otra persona llama a `POST /me/block {user}` y, más tarde, se cambia esa clave en Cloudflare (el bloqueo entonces ya no hace falta).
4. **Copias.** `GET /export` (6/hora) no incluye pegatinas, claves, tokens ni bloqueos (hay prueba que busca esas cadenas). Copia semanal `backup:<fecha>` (domingo ~22:00 Madrid, 4 últimas, TTL 40 días): **misma cuenta de Cloudflare, no es copia externa** (aviso en `GET /backups` y aquí; contiene la ficha de emergencia, igual que el KV vivo). `POST /restore` exige `confirm:'RESTAURAR'` exacto; valida toda la copia (tipos, ids, fechas, topes, ficha, vacaciones, niños) antes de escribir y, si algo falla, responde 500 sin tocar el almacén (probado byte a byte con 11 variantes dañadas). KV no tiene transacciones: se guarda antes lo actual en `prerestore:v1` (30 días) y se aplica por tandas (`RESTORE_BATCH`); si no cabe en una llamada devuelve `done:false` y **hay que repetir la misma llamada** (cada vuelta recalcula la diferencia y converge; el estado intermedio no es «medio roto» sino «parcialmente restaurado»; `restore:job` dura 1 h). No toca pegatinas, invitados, bloqueos ni claves. Reemplaza (lo que no está en la copia se borra).
5. **Cole.** Una clave por niño (`school:kid:<nombre>`), sin carreras entre niños, máximo 8. «Lectivo» = lunes a viernes y fuera del modo vacaciones; no hay calendario de festivos (usar vacaciones). Correo: `Mañana <nombre>: <asignaturas>. Llevar: <material>.`
   - **Tensión con la norma «nada de datos de menores en los correos»**: el encargo pide expresamente el nombre de pila en esa línea del correo. Se ha implementado así (solo nombre de pila/apodo + asignaturas + material, nunca ficha, estrellas ni rutinas). Si se quiere el correo sin nombres, basta cambiar `schoolLines`.
6. **Rutinas.** Pasos con id por posición (`m1…`, `e1…`): reordenar cambia a qué paso corresponde una marca de hoy. Una clave KV por (día, niño, paso) con TTL 2 días: marcar a la vez no se pisa. Fecha de Madrid.
7. **Comidas.** `to-shopping` lee la compra una vez y escribe directo (cabe en el límite de operaciones), comprueba el tope de 200 antes y después (retira lo añadido si hubo altas simultáneas). Un producto existente sin marcar se marca; uno ya marcado se salta; los nuevos son `once:true, low:true`.
8. **Mantenimiento.** `kind:'maintenance'` («Revisión: …» en el aviso del día anterior). El resumen del domingo añade «Revisiones en los próximos 30 días» (primera fecha de cada una, con «en N días»).
9. **Vacaciones.** `mode:v1`; rango ≤ 120 días inclusivo. Solo afecta al aviso del cole (correo y `/school/tomorrow`); citas y demás avisos siguen.
10. **Topes y límites de tasa nuevos** (por persona, en memoria de la instancia): canjes 10/min, ficha 10/h, invitados creados 6/h, bloqueos 10/h, export 6/h, restore 10/h; `/g/` por IP 12 visitas y 5 fallos / 10 min. Todos con `Retry-After`. Los 400 de campos desconocidos no reflejan lo enviado.

### 8.3 Límites conocidos y pendientes
- Pendiente de la app: pantallas de todo lo anterior, guardar el token del invitado en el momento de crearlo (no se puede recuperar), enseñar los avisos de copia, repetir `/restore` hasta `done:true`.
- Límites de KV: sin compare-and-set (ver 8.2.1), consistencia eventual (~60 s) para bloqueos, revocación de invitados, canjes y aprobaciones desde sitios distintos; contadores de cupo por instancia; el cupo diario de `list()` del plan gratuito (1000) se consume más: `GET /stars` hace 2 listados (+1 `get` de la base), cada niño/rutina/escuela hace 1 listado + n lecturas, `GET /export` ~10 listados. Si la app refresca mucho, considerar caché o el plan de pago.
- `PUT /emergency`, `/meals` y el modo reemplazan todo el documento: dos personas editando a la vez a mano = gana la última (no hay `version`).
- Con ficha rellenada solo por campos con `share:false` la página dice «No hay datos compartidos».
- La detección de enlaces y de números largos es heurística (ver 7 y 8.2.2).
- No hecho: política por persona (A-1), rol de administrador (hoy cualquiera con clave puede bloquear a cualquiera salvo a sí mismo), cifrado de la ficha en KV, copia externa automática, festivos del colegio.

## 9. Parches de la auditoría de ARGOS (H-1 … H-13) sobre v2.4

Fuente: `scratchpad/argos2/parches.md` y sus pruebas `p1…p7`. Regresión: `hefesto/hefesto-audit.mjs` (20 casos, en `run-all.sh`, también con 3 `TZ`) y `B3`/`X7-X10` de `hefesto-v24.mjs` adaptadas. Se comprobó por mutación (15 reglas rotas a propósito; cada una la detecta una prueba). Respaldo previo: `index.v2_4_pre_audit.mjs`. Contrato: sección «Cambios tras auditoría» de `API-v2.4.md`.

| Hallazgo | Estado | Qué se hizo / por qué no |
|---|---|---|
| H-1 (alto) | **Corregido** | `readObject` en los 4 `PUT` de reemplazo; copia `emergency:prev` (30 días). |
| H-2 (alto) | **Corregido** | La copia se valida al guardarla (`valid`, `skipped` en metadatos, aviso en `GET /backups`); el restore omite y cuenta elementos antiguos malos; retención por copias válidas (4) + la última no válida. |
| H-3 | **Corregido** | Instantánea por restauración (`prerestore:<id>`, 3), cupo solo para restauraciones nuevas, 409 si hay otra a medias, `GET /restore/status`, `POST /restore/rollback`. |
| H-4 | **Corregido** (sin `RECOVERY_KEY`) | Lectura fresca del estado de quien bloquea (401 si ya lo está) + verificación posterior (409 y deshacer si toda la casa quedaría fuera). No se añade la ruta de recuperación con secreto: es más superficie de ataque; la recuperación es por Cloudflare (abajo). |
| H-5 | **Corregido** | La clave bloqueada no cuenta en `failures[ip]`; límite propio de 20/min por clave. |
| H-6 | Solo documentado | Ver abajo. |
| H-7 | **Mitigado** | Segunda comprobación tras 0,5 s (`REDEEM_SETTLE_MS`). La carrera de KV no desaparece (haría falta un Durable Object): solo se estrecha. |
| H-8 | **Corregido** (con otra regla) | Tope de estrellas por persona y día (`STARS_DAILY_MAX`, 40) y 60 aprobaciones nuevas por persona y día. **No** se implementa «no aprobar lo que creaste tú» ni antigüedad mínima: romperían el flujo normal (un adulto crea y aprueba) y el contrato. |
| H-9 | **Corregido** | Bloquear revoca los invitados creados por esa persona. |
| H-10 | **Corregido** | El formato inválido ya no leía KV; ahora además `RL_GUEST` opcional y tope global de 150/min por instancia (puede negar el acceso legítimo durante un ataque: trade-off asumido; sigue recomendada la regla WAF `/g/*`). |
| H-11 | **Corregido** (heurístico) | NFKC, dígitos Unicode, separadores, `hxxp`, `[.]`, `(arroba)`, acortadores. Umbral: 8 cifras en total o 6 seguidas con separadores; produce falsos positivos con fechas escritas con barras. Sigue siendo heurístico. |
| H-12 | **Corregido en lo posible** | Sin nombres en logs/auditoría; `SCHOOL_MAIL_NAMES` (por defecto `on`). **No corregido**: el nombre del niño sigue en la URL (`/school/:who`, `/routines/:who`) y por tanto en los registros de Cloudflare; moverlo al cuerpo cambiaría el contrato de la app. Propuesta aditiva futura: `PUT /school` con `who` en el cuerpo. |
| H-13 | **Corregido** | `parseBackup` usa `ITEM_ID_RE`, las mismas reglas de nombre de niño (`cleanKidName`) y saldos acotados (≤ 1.000.000 en la base, ≤ 1000 por movimiento). |

### 9.1 Recuperación si todas las claves quedan inutilizables (bloqueos cruzados o claves perdidas)
1. Cloudflare > Workers & Pages > el Worker > Settings > Variables and Secrets > editar `APP_API_KEYS` con claves nuevas (≥ 24 caracteres: `openssl rand -base64 24 | tr '+/' '-_'`) > Deploy. El hash nuevo no está bloqueado, así que entran enseguida.
2. Opcional: Storage & Databases > KV > el espacio de nombres > borrar las claves `revoked:*` (el bloqueo de una clave vieja ya no importa).
3. Poner las claves nuevas en Ajustes de cada móvil. Si dos adultos pueden quedar fuera a la vez es solo por una carrera extrema entre instancias; la verificación posterior la cubre en casi todos los casos, pero KV no ofrece transacciones.
Móvil perdido: otra persona usa `POST /me/block` y, después, cambia esa clave en Cloudflare.

### 9.2 H-6: operaciones KV por ruta (medidas con `argos2/p7-ops.mjs`, simulador sin límites)
| Ruta | 2 niños / 20 tareas | 8 niños / 40 tareas |
|---|---|---|
| `GET /export` | 15 | 27 |
| `GET /stars` | 3 | 3 |
| `GET /routines/today`, `GET /school/tomorrow` | 4 | 10 |
| `POST /meals/to-shopping` (5) | 7 | 7 |
| `POST /shopping/bought` (10 marcados) | 31 | 31 |
| Cron domingo 22:00 (aviso + copia) | 28 | 46 |
| `POST /restore` (1.ª llamada, incluye la instantánea previa) | 38 | **62** |
(Cada operación es una lectura, escritura, borrado o listado KV.)
**Si el plan es gratuito** y el límite de ~50 operaciones por invocación cuenta KV (premisa de estas notas, a verificar en la documentación vigente): `GET /export` y el cron del domingo se acercan al límite con 8 niños y muchos datos; `/restore` con 8 niños **supera 50 antes de escribir** y puede fallar, y `RESTORE_BATCH` no lo arregla porque el exceso son lecturas de la comparación. Opciones, de más a menos recomendable: (a) plan de pago de Workers (5 USD/mes; 1000 operaciones) y `RESTORE_BATCH≈400`; (b) con plan gratuito, restaurar con pocos niños/datos o bajar `RESTORE_BATCH` (5-10) para dejar margen a las escrituras; (c) hacer la restauración manualmente desde el panel de KV con `prerestore:*`/`backup:*`; (d) no activar el modo de 8 niños. `shopping/bought` hace ~3 operaciones por producto marcado (sin cambio; con muchos marcados necesita plan de pago).

## 10. Worker v2.5: Economía familiar (`/money/*`)

Contrato: `API-v2.5-money.md`. Respaldo previo: `index.v2_4_final.mjs`. Pruebas: `hefesto/hefesto-money.mjs` (23 casos, en `run-all.sh`, también con 3 `TZ`; se comprobó por mutación con 22 reglas rotas a propósito: las 21 relevantes las detecta alguna prueba; la 22.ª, quitar solo la primera comprobación del tope de 5000, es equivalente porque la segunda la cubre).

### 10.1 Variables nuevas
- `MONEY_USERS` = `lucas,ana` (opcional). Sin la variable: todos los que tienen clave. Presente pero **vacía: nadie** (falla cerrado). El resto recibe `403 «No tienes acceso a esta función»` en cualquier `/money/*`, sin tocar KV. Sin distinguir mayúsculas.
- Quien no está en `MONEY_USERS` tampoco recibe `data.money` en `GET /export` ni modifica la economía con `/restore`.

### 10.2 Decisiones
- Una clave KV por elemento: `money:e:<AAAAMM-id>` (movimiento; el mes va en la clave, así un mes es un `list()` con prefijo), `money:a:` (archivados), `money:rec:`, `money:goal:` (metadatos sin historial), `money:cfg`, `money:req:<hash>` (respuesta de idempotencia, 48 h).
- Idempotencia: con `requestId` el id sale del hash (misma clave ante peticiones simultáneas) y la respuesta se guarda 48 h.
- Aportes a metas: KV no tiene transacciones; se relee tras escribir y se repite (3 veces). Dos aportes exactamente simultáneos pueden, en casos raros de consistencia eventual entre centros, perder uno sin aviso (documentado en el contrato).
- Texto bancario: se rechazan 13+ cifras (con separadores) y formas de IBAN tras NFKC; también `<` y `>`. Heurístico: puede dar falsos positivos con números largos.
- Auditoría: solo `money-entry+`, `money-goal-contrib`… sin importes, notas ni nombres. Ningún dato de economía en correos (probado con el aviso del domingo).
- Archivado: el cron de las 22:00 mueve 20 movimientos/pasada de más de 24 meses a `money:a:` (no cuentan para el tope).
- No hecho: papelera en servidor (el «deshacer» es volver a hacer `POST` con el mismo `id`), transacciones reales (requeriría un Durable Object).

### 10.3 Operaciones KV por ruta (medidas con el simulador; lectura, escritura, borrado o lista)
| Ruta | 120 mov., 5 fijos, 2 metas | 600 mov., 20 fijos, 8 metas | 4960 mov., 60 fijos, 30 metas |
|---|---|---|---|
| `GET /money/entries?month` | 2 | 1 | 1 |
| `POST /money/entries` (con `requestId`) | 3 (5) | 3 (5) | 7 (9) |
| `POST` repetido (mismo `requestId`) | 1 | 2 | 1 |
| `DELETE /money/entries/:id` | 3 | 3 | 3 |
| `GET/PUT /money/categories` | 1 / 1 | 1 / 1 | 1 / 1 |
| `GET /money/recurring` · `POST` · `PATCH` · `DELETE` | 1 · 3 · 4 · 3 | 1 · 3 · 3 · 3 | 1 · 3 · 3 · 3 |
| `GET /money/goals` (lee el historial de cada una) | 3 | 9 | **31** |
| `POST /money/goals` · `PATCH` · aportar | 2 · 3 · 4 | 3 · 3 · 4 | 1 · 3 · 4 |
| `GET /money/summary` | 5 | 5 | 5 |
| `GET /money/export.csv` (mes · todo) | 1 · 2 | 1 · 2 | 1 · 6 |
| `GET /export` (con economía) | 28 | 34 | **60** |
| Cron: archivado (nada que archivar) | 6 | 6 | 10 |
| Cron domingo (aviso + copia) | 33 | 39 | **68** |
| `POST /restore` (1.ª llamada) | 49 | 57 | **107** |

**Plan gratuito (≈50 operaciones por invocación):** con uso familiar normal (≤ ~600 movimientos) todo cabe salvo `/restore` y el cron del domingo, que rozan o pasan 50. Con muchos datos (≈5000 movimientos, 30 metas) `GET /export`, el cron del domingo y `/restore` superan 50 antes de escribir: hace falta el plan de pago (y `RESTORE_BATCH≈400`), o reducir datos (archivar/borrar) o hacer copias manualmente desde el panel de KV. `GET /money/goals` crece con el número de metas (1 + una lectura por meta); con 30 metas son 31.

### 10.4 Parches de la auditoría ARGOS-3 sobre la economía
Respaldo previo: `index.v2_5_pre_audit3.mjs`. Pruebas: M1, M8, M17 y M19 de `hefesto-money.mjs` (cada regla comprobada por mutación).
- **#2 (alto) MONEY_USERS ausente = nadie.** Ahora falla cerrado: **hay que definir `MONEY_USERS`** (p. ej. `lucas,ana`) para activar la economía; si no, 403 a todos y `GET /export` sin `money`.
- **#5 Idempotencia sin datos.** KV guarda `{status, hash del cuerpo, ref}` (nunca importes ni notas). Repetir devuelve el estado actual del elemento; mismo `requestId` con otro cuerpo → 409. Cambio de contrato: la repetición ya no es byte a byte idéntica si el elemento cambió entre medias.
- **#6 Copias.** No hay ninguna clave de cifrado en el Worker, así que se **excluye** la economía de `backup:*` y `prerestore:*`. Consecuencias: la economía ya no se recupera con `/restore` (solo con la descarga de `GET /export`, que debe guardarse fuera); `/restore` y el rollback **no borran ni tocan** el dinero existente. Las copias antiguas con economía caducan solas en ≤ 40 días (siguen marcadas `sensitive:true`). Si se quisiera copia interna: añadir un secreto `MONEY_KEY` y cifrar con AES-GCM.
- **#11 Lecturas auditadas** (`money-read` + ruta) sin importes ni meses.
- Recuento de operaciones KV: la idempotencia ahora lee el elemento al repetir (+1) y las copias/instantáneas son más pequeñas (menos operaciones del cron al no leer la economía).

## 11. CORS para la web (`WEB_ORIGINS`)
Contrato: `API-v2.5-money.md` §10. Respaldo previo: `index.v2_5_pre_cors.mjs`. Pruebas: `hefesto-cors.mjs` (7 casos, en `run-all.sh`; mutación comprobada).
- Variable opcional `WEB_ORIGINS` (orígenes exactos, coma). Sin ella el Worker se comporta como antes. `*`, rutas y esquemas no http(s) se descartan.
- Preflight sin clave (solo con lista y origen permitido), límite propio de 60/min por IP; el resto de respuestas llevan CORS solo si el origen está en la lista. `/g/*` queda fuera. No hay `Allow-Credentials`.
- Cambios en el código: funciones nuevas `webOrigins`, `corsOrigin`, `withCors`, `preflight` y el `fetch` exportado (que envuelve `handle`); `handle`, rutas y datos no cambian. Coste KV: ninguno (el preflight no lee KV).
- Despliegue: `node parche-cors.mjs index.mjs` aplica el parche mínimo (2 bloques old/new: comentario de cabecera y bloque CORS + `export default`) sobre el index.mjs v2.5 ya desplegado; comprobado: da un archivo idéntico al actual.
- Cloudflare: poner `WEB_ORIGINS` en Settings > Variables (no es secreto). Si la web se sirve desde Pages, usar su origen exacto `https://<proyecto>.pages.dev` (las vistas previas `*.pages.dev` por rama NO entran: añádelas una a una si hacen falta).
