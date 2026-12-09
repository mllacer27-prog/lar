# API del Worker v2.5: Economía familiar `/money/*` (contrato para la app)

Autor: HEFESTO. Se añade a `API-v2.4.md` (que sigue vigente, incluida «Cambios tras auditoría»); no cambia nada de lo anterior salvo lo indicado en §9. Diseño de producto: `ECONOMIA-SPEC.md`.

## 0. Reglas generales de `/money/*`

- Cabecera `x-api-key: <clave>` obligatoria (como todo lo demás). **Sin ninguna ruta pública.**
- **Quién entra:** solo los usuarios de la variable `MONEY_USERS` (lista de nombres separados por comas; **obligatoria**: sin ella nadie entra). Un usuario que no está en la lista recibe en CUALQUIER ruta `/money/*` (existan o no) `403 {"error":"No tienes acceso a esta función"}`. Si la variable falta o está vacía, **nadie** entra (falla cerrado). Clave mala o bloqueada → `401` (el mismo mensaje de siempre).
- **Límite de tasa más estricto:** 40 peticiones/minuto por persona en `/money/*` y, de ellas, 20 de escritura (POST/PUT/PATCH/DELETE) → `429` con `Retry-After`. `export.csv`: 6/hora.
- Errores `{"error":"mensaje en español"}` genéricos: nunca repiten lo enviado. Los códigos son los de `API-v2.4.md` (`400, 401, 403, 404, 405, 409, 413, 429, 503`).
- Se rechazan campos desconocidos (`400 «Hay campos que no se admiten»`) y parámetros de URL desconocidos. Cuerpo máximo 4 KB (8 KB en `PUT /money/categories`).
- **Importes:** `amountCents` / `targetCents` / `budgetCents` = **céntimos enteros** (EUR), `1 … 100000000` (0,01 € … 1.000.000 €). Nada de decimales, textos ni notación científica.
- **Fechas:** `AAAA-MM-DD` válidas (no existe 2026-02-31), entre `2000-01-01` y hoy + 366 días. Hoy = hora de Madrid. Mes: `AAAA-MM`.
- **Textos** (`note`, nombres de categoría/fijo/meta): una línea, ≤ 60 caracteres (categoría ≤ 30), sin enlaces ni correos, **y sin aspecto de IBAN o de número de tarjeta** (13 o más cifras seguidas, aunque lleven espacios o guiones, o forma `ES91 2100 …`; se normaliza con NFKC). La app no guarda nada bancario: `400 «No escribas números de cuenta ni de tarjeta»`.
- **Idempotencia en altas** (`POST /money/entries`, `/money/recurring`, `/money/goals`, `/money/goals/:id/contribute`): envía `requestId` en el cuerpo **o** la cabecera `Idempotency-Key` (8-64 caracteres `[A-Za-z0-9_-]`; si mandas las dos y difieren → 400). Repetir la misma petición con el mismo `requestId` (durante 48 h) devuelve el **mismo estado y el elemento tal como está ahora** con la cabecera `Idempotent-Replay: true` y **no duplica nada**. El servidor guarda solo un hash del cuerpo y el id del elemento (nunca importes ni notas). Mismo `requestId` con **otro cuerpo** → `409 «Ese requestId ya se usó con otros datos…»`; si el elemento se borró entre medias → `409 «…ya no existe; usa un requestId nuevo»`. El `requestId` es por persona y por ruta. Sin `requestId` no hay protección.
- Todas las respuestas llevan `Cache-Control: no-store`.
- **Auditoría y logs sin datos:** se registra «quién hizo qué tipo de operación», también las lecturas (`money-read` con la ruta: entries, summary, goals, recurring, categories; y `money-export`), nunca importes, notas, meses ni nombres. Los datos de economía **nunca** salen en correos.

## 1. Movimientos

Un movimiento: `{"id":"202610-1a2b3c…","date":"2026-10-05","amountCents":1250,"kind":"expense"|"income","category":"Alimentación","note":"Pan","recurringId":null|"id","by":"ana","at":"2026-10-05T10:00:00.000Z"}`. El `id` empieza por `AAAAMM` de su fecha.

### `GET /money/entries?month=AAAA-MM`
`{"month":"2026-10","entries":[…],"count":42}` ordenados por fecha descendente y luego por alta (el más nuevo primero). Sin `month` = mes actual. Incluye los archivados (§8). `400` si el mes no es válido.

### `POST /money/entries`
`{amountCents, kind, category, date?, note?, recurringId?, id?, requestId?}`
- `kind` obligatorio: `expense` | `income`. `category` debe estar en la lista actual (la comparación ignora mayúsculas); se guarda con el nombre de la lista. `date` por defecto hoy. `note` por defecto `""` (`null` también vale como «sin nota»).
- `recurringId` (opcional) enlaza el movimiento con un fijo (sirve para no duplicarlo en el «previsto», §5). Solo se valida el formato.
- `id` (opcional, para **deshacer un borrado** o reintentar): debe empezar por el `AAAAMM` de la fecha y tener la forma `AAAAMM-` + 4-30 caracteres `[A-Za-z0-9_-]`. Si ya existe, se devuelve el existente (200).
- 201 `{"entry":{…}}` (200 si es repetición). `400 «Has llegado al máximo de movimientos activos (5000)…»`.

### `DELETE /money/entries/:id`
`{ok:true}` · `404 «Movimiento no encontrado»`. Para «deshacer», la app vuelve a hacer `POST` con el mismo `id`, fecha, importe… (no hay papelera en el servidor).

## 2. Categorías

### `GET /money/categories`
`{"categories":[{"name":"Alimentación","budgetCents":null|40000,"icon":null|"cart","color":null|"#2e7d32"}],"max":40}`. La primera vez devuelve las 13 por defecto: Alimentación, Hogar y suministros, Vivienda, Ropa, Colegio, Comedor, Salud, Transporte, Ocio, Suscripciones, Seguros, Regalos, Otros.

### `PUT /money/categories` `{"categories":[…]}`
Reemplaza la lista. 1-40 categorías; `name` único (sin distinguir mayúsculas); `budgetCents` opcional (`null` = sin presupuesto mensual); `icon` opcional (`[a-z0-9-]{1,24}`) y `color` opcional (`#rrggbb`), que son solo para la app. Quitar o renombrar una categoría **no** cambia los movimientos ya guardados: en el resumen salen como categoría «huérfana» (`orphan:true`). Cuerpo vacío, `null`, `[]`, `{}` → 400. Devuelve lo mismo que el GET.

## 3. Fijos y suscripciones (recurrentes)

Un fijo: `{"id","name","amountCents","kind":"expense"|"income","category","repeat":"monthly"|"yearly"|"weekly","startDate","active":true,"nextDueDate":"2026-11-05"|null,"monthlyEquivalentCents":999,"by","at"}`.
- `nextDueDate`: próximo cobro desde hoy (incluido hoy); `null` si está inactivo. `monthlyEquivalentCents` = importe mensualizado (semanal × 52 / 12; anual / 12; redondeado).
- Reglas de día: **mensual** el día de `startDate`; si el mes no tiene ese día, **el último día del mes** (día 31 → 30, 28 o 29). **Anual** el mismo día y mes; el **29-feb** cae el 28-feb en años no bisiestos. **Semanal** cada 7 días desde `startDate`. Nunca antes de `startDate`.

### `GET /money/recurring`
`{"recurring":[…],"totals":{"monthlyCents":…,"yearlyCents":…},"max":60}` (los totales suman solo los **gastos activos**; `yearlyCents` = mensual × 12 calculado con la suma exacta anual).
### `POST /money/recurring`
`{name, amountCents, category, repeat, startDate, kind?, active?, id?, requestId?}` → 201 `{"recurring":{…}}` (`kind` por defecto `expense`, `active` por defecto `true`). Máximo 60.
### `PATCH /money/recurring/:id`
Cualquiera de `name, amountCents, category, repeat, startDate, kind, active` → 200 `{"recurring":{…}}` · 404.
### `DELETE /money/recurring/:id` → `{ok:true}` · 404.

## 4. Metas de ahorro

Una meta: `{"id","name","targetCents","deadline":null|"2027-09-30","savedCents","pct":34.5,"reached":false,"monthsLeft":11|null,"monthlyNeededCents":34000|null,"overdue":false,"history":[{"at","deltaCents":5000,"by"}],"by","at"}`.
- `pct` = ahorrado / objetivo × 100 con un decimal (puede pasar de 100). `history` = últimos 50 movimientos (`deltaCents` negativo = retirada), el más nuevo último.
- Ritmo mensual: con `deadline` y meta no alcanzada, `monthsLeft` = meses naturales entre el mes de hoy y el del `deadline` (mínimo 1) y `monthlyNeededCents = ceil((objetivo − ahorrado) / monthsLeft)`. Si ya se alcanzó: `0`. Si la fecha ya pasó y falta dinero: `overdue:true`, `monthsLeft:null`, `monthlyNeededCents:null`. Sin `deadline`: `null`.

### `GET /money/goals` → `{"goals":[…],"max":30}`
### `POST /money/goals` `{name, targetCents, deadline?, id?, requestId?}` → 201 `{"goal":{…}}` (`deadline` ≥ hoy; ahorrado = 0). Máximo 30.
### `PATCH /money/goals/:id` `{name?, targetCents?, deadline?}` (`deadline:null` la quita) → 200 `{"goal"}` · 404.
### `DELETE /money/goals/:id` → `{ok:true}` · 404.
### `POST /money/goals/:id/contribute`
`{kind:"contribute"|"withdraw", amountCents, requestId?}` → 200 `{"goal":{…}}`.
- Retirar más de lo ahorrado → `400 «No hay tanto ahorrado en esta meta»` (el ahorro nunca es negativo). Aportar de modo que el ahorrado pase de 100000000 → 400.
- Con `requestId` repetido no se aplica dos veces.
- Límite de KV: sin transacciones, dos aportes **exactamente simultáneos** a la misma meta se detectan y se repiten (hasta 3 veces; si no, `503` y se reintenta); lo normal (una persona, un toque) no tiene problema.

## 5. Resumen mensual `GET /money/summary?month=AAAA-MM`

Sin `month` = mes actual. Todo calculado en el servidor, en céntimos:
```json
{
 "month":"2026-10","previousMonth":"2026-09",
 "incomeCents":250000,"expenseCents":180000,"savingsCents":70000,
 "byCategory":[{"category":"Alimentación","spentCents":50000,"budgetCents":40000|null,"overBudget":true,"pct":27.8,"previousCents":45000,"deltaCents":5000,"orphan":false}],
 "incomeByCategory":[{"category":"Otros","incomeCents":250000}],
 "previous":{"incomeCents":…,"expenseCents":…,"savingsCents":…},
 "change":{"incomeCents":…,"expenseCents":…,"savingsCents":…,"expensePct":3.4|null},
 "forecast":{"pending":[{"recurringId","name","kind","category","amountCents","dueDate","overdue":false}],"pendingExpenseCents":…,"pendingIncomeCents":…,"projectedSavingsCents":…},
 "goals":[ …las metas con el cálculo de §4… ]
}
```
- `byCategory` = gastos por categoría, de mayor a menor (incluye las categorías con gasto este mes o el anterior, las de la lista con presupuesto aunque no hayan gastado, y las huérfanas con `orphan:true`). `pct` = % del gasto total del mes (1 decimal; 0 si no hay gasto). `change.expensePct` = variación % del gasto frente al mes anterior (`null` si el anterior fue 0).
- **Fijos previstos que aún no se han apuntado:** para cada fijo activo se calculan sus cobros dentro del mes (reglas de §3). Un cobro cuenta como ya apuntado, **y no sale en `pending`**, si hay un movimiento del mes con su `recurringId`, o (sin `recurringId`) con el mismo `kind`, categoría e importe; cada movimiento "gasta" un solo cobro. `projectedSavingsCents = savingsCents + pendingIncomeCents − pendingExpenseCents`. `overdue` = fecha ya pasada. En meses ya cerrados no hay `pending`.
- `goals` se calcula siempre respecto a hoy, no al mes pedido.

## 6. Exportar `GET /money/export.csv[?month=AAAA-MM]`
CSV UTF-8 (con BOM), separador `;`, importes con coma decimal (`12,50`), cabecera `fecha;tipo;categoria;importe_eur;nota;persona`, `tipo` = `gasto` | `ingreso`. Sin `month`, todos los movimientos (activos y archivados). Cabeceras: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="lar-economia-….csv"`, `Cache-Control: no-store`. **Anti inyección de fórmulas:** toda celda de texto que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro se antepone con `'`; las comillas y saltos se escapan (RFC 4180). Aviso en la app: datos sensibles.

## 7. Copias, exportación y restauración
- `GET /export` incluye `data.money` (`{"sensitive":true,"categories","entries","recurring","goals"}`) **solo si quien lo pide está en `MONEY_USERS`**; la versión pasa a `"2.5"`. **Las copias automáticas del domingo (`backup:<fecha>`) y las instantáneas previas a restaurar (`prerestore:*`) NO incluyen la economía** (viven sin cifrar en KV 30-40 días). La única copia de la economía es la descarga de `GET /export` (guárdala fuera). `GET /backups` mantiene `sensitive` (siempre `false` en copias nuevas; `true` solo en copias antiguas o importadas que lleven economía, con aviso en `notice`).
- `POST /restore` y `POST /restore/rollback` restauran `data.money` con **la misma validación estricta** que la API (importes, fechas, categorías, textos, límites, ids); un elemento inválido se omite y se cuenta en `skipped`. Una copia sin `money` (todas las automáticas, y las v2.4) **no toca ni borra** los datos de economía; el rollback tampoco. Restaurar la economía solo es posible con un archivo que la lleve. Quien no está en `MONEY_USERS` puede restaurar el resto, pero **no** modifica la economía.

## 8. Límites y archivado
Máximo 5000 movimientos **activos**, 60 fijos, 30 metas, 40 categorías. Cada noche (aviso de las 22:00 Madrid) los movimientos de más de 24 meses se **archivan** (siguen existiendo y salen en `?month=`, CSV y exportación, pero no cuentan para el tope); se mueven unos 20 por pasada.

## 9. Cambios sobre rutas existentes (aditivos)
`GET /export` (versión `"2.5"`, `data.money` si procede), `GET /backups` (`sensitive`, aviso), `POST /restore*` (economía validada). Nuevas variables: `MONEY_USERS`.

## 10. CORS para la versión web (opcional)

Variable `WEB_ORIGINS` = orígenes **exactos** separados por comas (`https://lar-panel.pages.dev,http://localhost:8081`; esquema + host + puerto, sin barra final ni ruta; nunca `*`, que se ignora). **Sin definir = sin CORS** (como hasta ahora).
- `OPTIONS` (preflight) con origen de la lista → `204` sin cuerpo, **sin exigir `x-api-key`**. Origen que no está (o sin `Origin`) → `403 {"error":"Origen no permitido"}` sin cabeceras CORS. Límite 60 preflights/minuto por IP (`429` con `Retry-After: 60`); no gasta el cupo de fallos de clave.
- **Toda** respuesta (200, 4xx, 429, 5xx, `/health`, `export.csv`) a un origen permitido lleva: `Access-Control-Allow-Origin: <origen exacto>`, `Vary: Origin`, `Access-Control-Allow-Headers: x-api-key, content-type, idempotency-key`, `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`, `Access-Control-Max-Age: 86400`, `Access-Control-Expose-Headers: retry-after, content-disposition` y `Cross-Origin-Resource-Policy: cross-origin` (para el resto sigue `same-origin`). Sin `Allow-Credentials` (la clave va en cabecera, no en cookies).
- `/g/*` (invitado) **nunca** lleva CORS. CORS no sustituye a la clave: un origen permitido sigue necesitando `x-api-key` en las peticiones reales.
