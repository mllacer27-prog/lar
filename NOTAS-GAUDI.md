# Lar v2: notas de GAUDÍ (entregas 1 y 2)

Copia de trabajo de `luces-nfc` con la interfaz nueva (Panel + 3 temas × claro/oscuro). El proyecto original, el Worker y su despliegue no se han tocado. No se ha publicado nada.

## Qué hay que ejecutar en tu PC (PowerShell)

Supuestos: el repo está en `C:\Users\TU-USUARIO\Documents\luces-nfc` y la carpeta `luces-v2` entregada la tienes descargada en `C:\Users\TU-USUARIO\Downloads\luces-v2` (cambia `$src` si está en otro sitio). Ya tienes Node LTS y has hecho `npx eas-cli login`.

```powershell
$repo = "C:\Users\TU-USUARIO\Documents\luces-nfc"
$src  = "C:\Users\TU-USUARIO\Downloads\luces-v2"
cd $repo
git status                       # debe estar limpio; si no, haz commit o stash antes
git switch -c lar-v2             # rama nueva para no tocar la principal

# 1) Copiar (NO copies node_modules ni .git; el Worker no cambia en esta entrega)
Remove-Item "$repo\src" -Recurse -Force
Copy-Item "$src\src"     "$repo\src"     -Recurse
Copy-Item "$src\plugins" "$repo\plugins" -Recurse -Force
Copy-Item "$src\App.tsx","$src\app.json","$src\package.json","$src\README.md","$src\NOTAS-GAUDI.md" $repo -Force

# 2) Dependencias nuevas (versiones compatibles con Expo SDK 54)
npm install
npx expo install expo-font react-native-svg react-native-safe-area-context @expo-google-fonts/barlow-condensed @expo-google-fonts/ibm-plex-mono @expo-google-fonts/fredoka @expo-google-fonts/nunito @expo-google-fonts/space-grotesk @expo-google-fonts/jetbrains-mono
npx expo install --fix

# 3) Comprobar tipos (hazlo antes de compilar; si falla, pásame la salida)
npm run typecheck

# 4) Guardar en git
git add -A
git commit -m "Lar v2: panel, 3 temas, pegatinas opacas lar://s/<codigo>, renombrado a Lar"

# 5) Compilar el APK (hay código nativo nuevo: svg, safe-area y el plugin NFC; hay que recompilar)
npx eas-cli build -p android --profile preview
```

Antes de grabar pegatinas, el Worker debe ser la v2.2 de `worker/index.mjs` (con `/stickers` y `sunrise/sunset` en `/weather`) y las claves nuevas (≥ 24 caracteres) puestas en Ajustes.

Notas:
- `slug` sigue siendo `luces-nfc` (proyecto EAS). Al cambiar `android.package` a `com.example.lar`, Android lo instala como **app nueva** (la antigua `com.tuempresa.lucesnfc` se queda aparte; desinstálala a mano). La config guardada se migra sola: Lar lee la clave antigua `luces-nfc-config` si no existe la nueva `lar-config`, pero solo dentro de la misma app; en la app nueva tendrás que escribir servidor y clave una vez.
- Los `@expo-google-fonts/*` están declarados como `^0.4.0` sin poder verificarlo; `npx expo install` ajusta la versión.

## Cambios de esta segunda entrega

- **Lar**: `app.json` con `name` «Lar», `scheme` `["lar","lucesnfc"]`, `com.example.lar` en Android e iOS y el texto de permiso NFC. La clave de config pasa a `lar-config` (migra la antigua). Textos de UI y README actualizados.
- **`plugins/withNfcIntent.js`** (nuevo; no existía): añade a `MainActivity` un filtro `NDEF_DISCOVERED` por esquema (`lar` y `lucesnfc`) sin duplicar si ya existe (idempotente, probado con un manifiesto simulado). Así Android abre Lar directamente al tocar la etiqueta, sin selector.
- **Pegatinas opacas**: Pegatinas → Orden crea la orden con `POST /stickers` (acción + dispositivos, máx. 20, y nombre; si lo dejas vacío usa uno sugerido), recibe el código y escribe solo `lar://s/<código>` (32 bytes). Pegatinas → Escenas hace lo mismo con la escena. Si la grabación falla, la orden recién creada se revoca para no dejar basura. Pegatinas → Creadas lista (`GET /stickers`) y revoca (`DELETE`, con confirmación).
- **Abrir enlaces**: `lar://s/<código>` y `lucesnfc://s/<código>` llaman a `POST /stickers/<código>/run` y muestran el resultado; 404 = «Pegatina revocada o desconocida». Siguen leyéndose `lucesnfc://cmd/tuya/…` y `lucesnfc://run/…`. Se mantiene el antidoble disparo de 3 s y, además, el enlace de arranque de la app se consume una sola vez (antes se repetía al guardar ajustes).
- **Amanecer y atardecer** reales de `/weather` (`sunrise`/`sunset`, «HH:MM») en el arco del sol de Pro; se eliminó la aproximación de 7:00 a 20:00. Si el servidor no los da, el arco se dibuja sin sol ni horas.
- **Errores del servidor** (`src/api.ts`: `ApiError`, `statusMessage`): 503 (configuración/almacén; añade el `Retry-After`), 405, 403, 409, 429, 413 y 400 (textos con enlaces o direcciones: se muestra el mensaje del servidor) con mensajes en español; si no hay red, «No se pudo conectar con el servidor…». El servidor manda su mensaje cuando existe.
- **Cupo de Tuya** (30 peticiones/min por usuario): el estado de la casa (1 + una petición por dispositivo) se refresca como mucho cada 60 s al cambiar de pestaña o volver a primer plano; deslizar hacia abajo lo fuerza.

## Comprobación hecha (segunda entrega)

`tsc` estricto con mis declaraciones (con `noUnusedLocals`): sin errores. Pruebas de lógica ejecutadas: lectura de `lar://s/…` y `lucesnfc://s/…` (24 caracteres exactos, con y sin `/` final), enlaces antiguos, enlace de 32 bytes, mensajes por código HTTP, `ApiError` con 404, migración de la clave de config, progreso del sol, peticiones simuladas a `/stickers`, y el plugin (sin duplicados en dos pasadas ni con un filtro previo). No se probó en un móvil real ni con el Worker real.

Probar además en el móvil: grabar una pegatina de orden y otra de escena; tocarla con la app cerrada y abierta; revocarla en «Creadas» y volver a tocarla (debe decir «Pegatina revocada o desconocida»); tocar una pegatina antigua; comprobar que Android no muestra selector de apps.

## Archivos

Nuevos (`src/`):
- `themes.ts`: tokens tipados de las 3 familias × 2 esquemas (colores, radios, bordes, espacios, fuentes, interruptor, casilla, botones +/−, tarjetas por tipo, barra de pestañas, avatares, sombras), `resolveScheme` y persistencia en `expo-secure-store` (clave `lar-theme`).
- `ThemeContext.tsx`: `ThemeProvider`, `useTheme()`, `useThemePrefs()`. Modo «automático» sigue al sistema.
- `fonts.ts`: carga de las fuentes con `expo-font` + `@expo-google-fonts/*`.
- `ui.tsx` (reescrito): `Txt`, `Card`, `Toggle`, `CheckBox`, `StepButton`, `Button`, `Chip`, `Segmented`, `Field`, `Loading`, `ErrorNote`, `StatusBanner`, `Screen`, `ScreenHeader`, `Avatar`…
- `graphics.tsx`: dial del termostato (arcos calculados, sin transformaciones), arco del sol, curva, fondo de puntos, icono del tiempo y del calendario (react-native-svg).
- `cards.tsx`: tarjetas del Panel (tiempo, aire, termostato, luces, tareas, compra, próxima cita), cada una con su variante por tema.
- `data.tsx`: `DataProvider`/`useData()`: carga, estados `{data, loading, error}`, cambios inmediatos en pantalla con marcha atrás si falla, refresco al volver a primer plano (`AppState`) y al cambiar de pestaña (si pasaron más de 30 s).
- `home.ts`, `format.ts`, `hooks.ts`, `nav.tsx`, `TabBar.tsx`.
- `screens/`: `PanelScreen`, `LightsScreen`, `TasksScreen`, `ShopScreen`, `EventsModal`, `SettingsScreen`, `StickersScreen`.

Cambiados: `App.tsx` (nueva estructura; la lógica NFC y de enlaces `lucesnfc://` es la misma: `getInitialURL`, listener `url`, antidoble disparo de 3 s, `runSceneNow`, `runCommandNow`), `src/api.ts` (se añaden rutas y tipos; `parseLink`, `sceneLink`, `commandLink` y el resto no cambian), `src/CreateOrder.tsx` (misma lógica, interfaz nueva), `package.json`.
Eliminado: `src/theme.ts` (sustituido por `themes.ts`). Sin cambios: `nfc.ts`, `types.ts`, `index.ts`. Cambiados en la 2.ª entrega: `config.ts`, `app.json`, `api.ts`, `CreateOrder.tsx`, `StickersScreen`, `graphics.tsx`, `PanelScreen`, `README.md`; nuevos `plugins/withNfcIntent.js` y `src/stickers.ts`.

## Decisiones

- **Pestañas** (entrega 1; sustituido en la entrega 3, ver abajo): Panel, Luces, Tareas, Compra y Pegatinas. Ajustes se abre desde el icono de la cabecera.
- **Fuentes**: se usan las de los diseños vía `@expo-google-fonts` (declaradas). Si no cargan, la app arranca igual con las del sistema (mono en Industrial/Pro, con el peso equivalente).
- **Reloj en «Hogar alegre»**: el diseño no lo tenía; la hora va junto a la fecha («Martes 27 de octubre · 20:25»).
- **Contraste** (comprobado por cálculo, todo ≥ 4,5:1 en texto): se desvían ligeramente del diseño estos puntos: texto oscuro en la tarjeta de compra de Hogar oscuro; letra del avatar en tinta oscura (era blanca) en Hogar claro; gris de apoyo de Pro claro `#68655D` (antes `#75726B`); fondos de aire y termostato de Hogar oscuro algo más oscuros (`#1B6E53`, `#B83D26`); textos secundarios con algo más de opacidad.
- **Objetivos táctiles**: todo lo pulsable mide ≥ 44 px (los botones +/− de Pro pasan de 36 a 44). Roles y etiquetas de accesibilidad en interruptores (`switch`), casillas (`checkbox`), pestañas (`tab`), selectores (`radio`), avisos (`alert`).
- **Termostato**: se identifica como el dispositivo con `temp_set`. La consigna sube/baja de 0,5 en 0,5 (o el paso del aparato si es mayor) y se envía 0,6 s después de la última pulsación. Valor real = valor / 10^scale. Para la temperatura actual se asume la misma escala (si sale > 50 °, se prueba /10).
- **Luces**: todo dispositivo con un interruptor booleano (`switch_led`, `switch_1`, `switch`) que no sea el termostato. Si no se pudo leer el estado de uno, aparece como «Estado desconocido» y se acciona con «alternar». El panel muestra 6 y el resto en la pestaña Luces.
- **Tareas**: en el Panel, pendientes ordenadas por persona; en la pestaña, agrupadas por persona con alta (persona, día), marcar, y borrar (× en las hechas o pulsación larga).
- **Compra**: «se acaba» es el interruptor de cada producto; «Ya la he hecho» llama a `/shopping/bought`. Producto nuevo = `low: true`.
- **Citas**: tocar la tarjeta «Próxima cita» abre una hoja para ver, añadir (día en botones, hora opcional) y borrar.
- **Cada pantalla** muestra «Cargando…», el error con «Reintentar», o los datos; deslizar hacia abajo actualiza. Los errores de acciones salen en el aviso superior (se cierra solo).
- **Sin cambios en el Worker** (lo hace HEFESTO). La app usa su v2.2.

## Comprobación hecha

No hay `npm`, así que no se ha podido compilar con los tipos reales. Se ha pasado `tsc` en modo estricto contra declaraciones propias de React, React Native, svg, Expo y NFC (con `noUnusedLocals`): sin errores. También se probó la lógica pura (termostato y escala, fechas, citas, agrupación de tareas). Lo que depende de los tipos reales de React Native se revisó a mano. Aun así, correr `npm run typecheck` lo primero.

## Qué probar en el móvil

1. Arranque: fuentes cargadas, sin pantalla en blanco; ajustes pide servidor y clave la primera vez.
2. Ajustes → Aspecto: cambiar de familia y de modo (Automático con el sistema en claro y oscuro); al cerrar y abrir la app se conserva.
3. Panel en los 6 temas: reloj, tiempo y aire reales; arco del sol (Pro); sin recortes con letra grande del sistema.
4. Termostato: + y − (varias pulsaciones seguidas = un solo envío), que el valor tras recargar coincide con el aparato, la escala (`21.0` y no `210`), y los límites.
5. Luces: interruptor individual, «Encender/Apagar todas», una luz sin conexión, el estado tras volver de otra app.
6. Tareas: crear, marcar, borrar (× y pulsación larga), grupos por persona. Compra: añadir, «se acaba», «Ya la he hecho». Citas: añadir con y sin hora, borrar, ver «Mañana» en la tarjeta.
7. Volver a primer plano tras > 30 s: se refresca solo. Servidor apagado o clave mala: errores claros y «Reintentar».
8. **NFC**: grabar una pegatina de orden y una de escena en Pegatinas; tocarla con la app cerrada y abierta (debe ejecutar y mostrar el aviso, sin doble disparo).
9. TalkBack/VoiceOver: recorrer el Panel; interruptores anuncian encendido/apagado, pestañas anuncian «seleccionada».
10. Lo más probable que haya que retocar: tamaño del dial en pantallas de menos de 360 px, y el ancho de la pestaña «Pegatinas» (reduce la letra si no cabe).

---

# Idiomas, «Lectura fácil», accesibilidad y productividad (GAUDÍ)

## 1. Idiomas (es / en / fr)
- `src/i18n/es.ts` es la fuente de verdad (`as const`); `en.ts` y `fr.ts` deben tener las mismas claves (lo exige el compilador). Para añadir una clave: añadirla en los tres; para un idioma nuevo: `types.ts` (`LANGS`), un fichero nuevo, `index.ts` y `lang.name.*`.
- Plurales: claves acabadas en `_n` con «singular|plural»; `{n}` se rellena solo. es/en: singular solo con 1; fr: singular con 0 y 1.
- Preferencia `auto|es|en|fr` en SecureStore (`lar-lang`). En automático se usa `Intl` (con try/catch) y se vuelve a comprobar al reactivar la app; si falla, español.
- Los mensajes del servidor se muestran tal cual (en español). TODO(servidor): si envía `code`, basta con añadir claves `srv.<code>` (ya enganchado en `statusMessage`).
- `locales/*.json` + `app.json` traducen el texto del permiso NFC en iOS (sin probar).
- Se mantiene `localeCompare(…, 'es')` y la hora en 24 h. El error de desarrollador de `nav.tsx` queda en español.
- Revisión: `npm run i18n:check` (claves, marcadores, plurales, tipografía, longitud ≤140 % en espacios fijos `tab. btn. chip. seg. toggle.`). Resultado: sin errores; peor caso 140 % (fr `tab.panel`, `btn.lower`).

### Decisiones de redacción
- es: tuteo; ¿ ¡ siempre; «comillas angulares».
- en: inglés neutro, apóstrofo tipográfico ’; «Home» en la pestaña.
- fr: «tu»; espacio fino/duro (` `) antes de : ; ? ! % y dentro de « »; «étiquette» para pegatina; «RDV» en botones; «Valider» (guardar), «À racheter», «Voir les tâches» acortados para espacio fijo.
- Etiquetas accesibles y pistas revisadas igual que el texto visible.

## 2. Tema «Lectura fácil» (familia `lectura`)
| Criterio | Valor | Motivo |
|---|---|---|
| Tipografías | Lexend (texto), Atkinson Hyperlegible (números/etiquetas) | Diseñadas para legibilidad/baja visión y dislexia; con respaldo a la fuente del sistema |
| Tamaños | cuerpo 18, etiquetas 15, interlineado 1,5–1,6, espaciado 0,02 | Recomendaciones BDA/WCAG 1.4.12 |
| Estilo | sin mayúsculas forzadas, sin cursiva, sin subrayado decorativo, alineado a la izquierda | Reduce el esfuerzo de lectura |
| Paleta | crema #FBF4E4 / oscuro suave #1F2026; sin blanco ni negro puros | Menos deslumbramiento |
| Contraste | texto ≥7:1 (AAA); componentes ≥3:1 | WCAG 1.4.6 y 1.4.11 (comprobado por script) |
| Tarjetas | borde visible 2 px, tintes muy suaves | Se distinguen sin depender del color |
| Estado | siempre icono + texto (✓, «Hecha», «Encendida»), no solo color | WCAG 1.4.1 |
| Táctil | ≥48 px (`t.touch`) | WCAG 2.5.8 |
| Escala de letra | `allowFontScaling` activo (tope 2×); pestañas y selectores pasan a varias filas con letra grande (>1,15) | Nada se corta a 1,5× |
| Gráficos | Dial con `description` accesible; arco solar con etiqueta; en Lectura solo hay texto | Alternativa textual |

## 3. Contraste (`npm run contraste`, `--md` para tabla completa)
RESUMEN (texto: mín. 4,5:1 — Lectura fácil 7:1; componentes: mín. 3:1)
industrial/light   texto 35 pares (mín 5.53:1, 27 con ≥7:1) · componentes 28 pares (mín 4.78:1) · fallos 0
industrial/dark    texto 35 pares (mín 6.56:1, 28 con ≥7:1) · componentes 28 pares (mín 5.96:1) · fallos 0
hogar/light        texto 40 pares (mín 5.95:1, 35 con ≥7:1) · componentes 29 pares (mín 3.22:1) · fallos 0
hogar/dark         texto 40 pares (mín 4.78:1, 27 con ≥7:1) · componentes 29 pares (mín 3.41:1) · fallos 0
pro/light          texto 39 pares (mín 5.69:1, 34 con ≥7:1) · componentes 34 pares (mín 3.23:1) · fallos 0
pro/dark           texto 39 pares (mín 7.29:1, 39 con ≥7:1) · componentes 34 pares (mín 3.70:1) · fallos 0
lectura/light      texto 41 pares (mín 7.46:1, 41 con ≥7:1) · componentes 29 pares (mín 4.87:1) · fallos 0
lectura/dark       texto 41 pares (mín 7.79:1, 41 con ≥7:1) · componentes 29 pares (mín 5.24:1) · fallos 0

Todos los pares cumplen.

Correcciones de tokens (identidad visual conservada): Industrial: apagado alfa B3→D1, rojo claro #A02015. Hogar alegre: sub alfa F2, tarjeta de compra oscura #D9A116, interruptor apagado con pista sólida, botones +/- con contorno, rojo #A02015, pestaña activa con borde de tinta. Pro: apagado #524F48 / #A3A9B5, bordes de control #8A877E / #69707D, rojo #A8271C. Nuevo token `control` (≥3:1) y `accentBorder` en todos los temas.

## 4. Lista de accesibilidad por pantalla
Comprobado en Panel, Luces, Tareas, Compra, Agenda, Pegatinas y Ajustes:
- Roles y etiquetas: botones `button`, selectores `radio`, chips de activar/desactivar `checkbox` (cumpleaños), tarjetas con `header`, interruptores con estado.
- Orden de foco: el del orden visual (una columna en Lectura).
- Táctil: ≥44 px en todos; 48 px en Lectura (flechas del mes 44×48).
- Estado no solo por color: tachado + texto «Hecha», ✓ en chips elegidos, icono en avisos.
- Errores: `accessibilityRole="alert"` (assertive en errores, polite en avisos) y error de hora anunciado.
- Movimiento reducido: la app no tiene animaciones.
- Pendiente de probar en dispositivo con TalkBack/VoiceOver.

## 5. Productividad
Mejorado: deshacer (tareas, compra, citas) en lugar de confirmar; Intro añade y conserva el foco; teclado correcto (`numbers-and-punctuation` en hora, `autoCapitalize`, `returnKeyType="done"`); Intro guarda en Ajustes; estado vacío de tareas del Panel con botón «Añadir tarea»; solo se confirma lo destructivo irreversible (revocar pegatina, marcar comprado).
Pendiente: acceso directo para marcar tarea desde el Panel, tiempo parcial en citas, pruebas con usuarios.

## 6. En el PC
`npm install` (o `npx expo install --fix`; los nombres/versiones de `@expo-google-fonts/lexend` y `@expo-google-fonts/atkinson-hyperlegible` no se han podido verificar aquí), luego `npm run typecheck`, `npm run contraste`, `npm run i18n:check`. No se compiló la app (sin node_modules).


---

# Entrega 3: funciones del servidor v2.4 (GAUDÍ)

Contrato seguido al pie de la letra: `/home/claude/luces-nfc/worker/API-v2.4.md`. No se tocó el servidor ni se añadieron dependencias (compartir y copiar usan `Share` de react-native). Copia de seguridad previa en `/home/claude/luces-v2-src-backup-pre-pantallas` (`src/` y `App.tsx.bak`).

## Navegación
- Barra de 6 pestañas: **Panel, Luces, Tareas, Agenda, Compra, Más** («More» y «Plus» miden 4 letras; peor caso 133 % de «Más», dentro del límite del script; la barra no es más ancha que antes porque «Pegatinas»/«Étiquettes» era la etiqueta más larga).
- **Más** lista como filas grandes (≥ 64 px): Cole, Comidas, Ficha de emergencia, Pegatinas, Seguridad y copias, Novedades y Ajustes. Las pantallas abiertas desde Más mantienen marcada la pestaña Más y llevan un botón «‹» en la cabecera (`ScreenHeader` lo pone solo cuando hay una pantalla de Más abierta).
- **Atrás de Android**: Ajustes → se cierra; pantalla de Más → vuelve a la lista de Más; otra pestaña → Panel; Panel → sale de la app.
- **Cambios sin guardar** (ficha, comidas, horario/rutinas, fechas de vacaciones): `nav.setDirty(true)` y, al cambiar de pestaña, volver, abrir Ajustes o usar atrás, sale «Cambios sin guardar» con «Seguir editando / Salir sin guardar». Pulsar «deslizar para actualizar» no pisa lo escrito.

## Pantallas nuevas y qué decide cada una
1. **Tareas con estrellas** (`TasksScreen`, `StarsSection`, `TaskRow`): selector Sin estrellas / ★1…★5 al crear (chips con ✓ en Lectura fácil). En cada tarea, línea «Vale ★ 3» → «★ 3 · Pendiente de aprobar» → «★ 3 · Aprobada por X» (siempre en palabras). «Aprobar» solo sale en tareas hechas, con estrellas y sin aprobar; tras aprobar queda el texto «Aprobada» (el servidor lo concede una sola vez; si ya estaba aprobada, aviso y saldo sin cambios). Las estrellas son de `task.who`, no de quien aprueba. Tarjeta de saldos por niño y últimos 5 movimientos. Premios: crear (nombre ≤ 40, coste 1-200), borrar con «Deshacer» (se recrea con el mismo `id`). Canjear: se elige niño con chips que muestran su saldo; si no alcanza, aviso fijo en pantalla (`alert`) con lo que falta, sin llamar al servidor; si alcanza, **una confirmación** (canjear no se puede deshacer: el servidor no devuelve estrellas).
   - Una tarea ya aprobada no se puede desmarcar (aviso inmediato en vez de esperar al 409). Si se borra una tarea aprobada, «Deshacer» la recrea **sin** estrellas para que no se cobren dos veces.
2. **Ficha de emergencia** (`EmergencyScreen`): personas (máx. 8: nombre, alergias, medicación, grupo sanguíneo con chips), contactos (6), médicos (4), seguro (aseguradora y dónde está el papel), notas. Cada campo lleva su casilla «Visible en el enlace de invitado» (siempre visible: lo marcado se guarda aunque el enlace esté apagado, así nada compartible queda oculto). Advertencia visible, con icono, en Seguro: sin número de póliza ni documentos; aviso local no bloqueante si un campo que no es teléfono parece tener ≥ 6 cifras seguidas; el servidor decide y su mensaje se muestra tal cual. `PUT` solo envía la lista blanca (sin `updatedAt`/`updatedBy`). **Nada se guarda en el móvil ni se escribe en logs** (no hay `console.*` en el proyecto; el estado vive en la pantalla y se pierde al salir).
   - Enlace de invitado: se consulta `GET /emergency/share`. Si `enabled`: duración con chips (1, 4, 12, 24, 48 h) y campo numérico 1-48, «Crear enlace», dirección mostrada **una sola vez** con «Compartir enlace» (`Share`) y aviso de que no se podrá volver a ver; «Ya lo he compartido» la oculta. La lista de activos no muestra tokens ni ids: «Enlace 1, creado por…, caduca dentro de…», con «Revocar» (confirmación). Si está desactivado: una línea explicando `EMERGENCY_GUEST=on` en el Worker y no se muestran controles de creación (si quedaran enlaces activos de antes, se listan igualmente para poder revocarlos, porque el servidor lo permite).
3. **Cole** (`SchoolScreen`, `routinecard.tsx`): tarjeta «Mañana» (`/school/tomorrow`: asignaturas y «Llevar:» por niño; mensajes distintos para vacaciones, fin de semana y sin horario), interruptor de **Modo vacaciones** (`MonthGrid` con rango: extremos rellenos y días intermedios con contorno discontinuo; dos toques; máx. 120 días validado antes de guardar; desactivar con «Deshacer»), casillas de hoy, y por niño: horario lunes-viernes (asignaturas y material separados por comas; límites 10×30 y 10×40 validados) y rutinas (un paso por línea, ≤ 12 de ≤ 40; hora de salida HH:MM). Alta de niño con la regla de nombre del servidor; quitar niño con «Deshacer» (vuelve a guardar horario y rutinas).
   - **Tarjeta de rutina del Panel** (en los 4 temas): una por niño y parte; mañana de lunes a viernes entre las 05:00 y la hora de salida (sin hora de salida, hasta las 12:00), con «Salimos en 35 min (a las 08:15)»; noche desde las 19:00 los domingos a jueves (víspera de día de cole), con «Mañana salimos a las 08:15, dentro de 11 h 20 min». Casillas con cambio inmediato y marcha atrás si falla. El modo vacaciones las oculta (mañana: hoy en rango; noche: mañana en rango). Si el servidor es antiguo o falla `/routines/today`, la tarjeta no sale y no hay errores en el Panel. Reordenar/quitar pasos cambia qué casilla es cuál (los ids son por posición): aviso en pantalla.
4. **Comidas** (`MealsScreen`): plan de 7 días (comida y cena, ≤ 60), guardar, y «Pasar a la compra»: lista de platos distintos del plan (sin repetir aunque cambien mayúsculas o tildes) más ingredientes escritos a mano (máx. 20); por seguridad **ninguno viene marcado de antes** (la compra se envía por correo los martes). Resultado: añadidos / marcados / sin cambios.
5. **Mantenimiento** (Agenda): el tipo de cita pasa a ser Cita / Cumpleaños / Revisión del hogar (`kind: maintenance`). Revisión: atajos Caldera, Extintor, Detectores de humo (sugiere cada mes), Seguro, Garantías, ITV (sugieren cada año); repeticiones ofrecidas: cada año, cada mes, no se repite. En listas se ve «Revisión: Caldera». Ya no existe la casilla «Es un cumpleaños».
6. **Seguridad y copias** (`SecurityScreen`): «He perdido el móvil de…» con chips de las personas que han apuntado cosas (campo `by`, no hay ruta para listar usuarios) más campo para escribir el nombre tal cual está en el servidor; confirmación explicando el efecto (≤ 1 min, sin borrar datos, para dar clave nueva se cambia en Cloudflare). Lista de bloqueados con «Desbloquear» inmediato y «Deshacer» (vuelve a bloquear). **Exportar**: aviso visible (datos de menores, no enviar sin proteger), `GET /export` → `Share` con el JSON; el texto solo existe en una variable local; si pasa de 400 000 caracteres se avisa en vez de intentar compartirlo (el menú de compartir de Android falla con textos enormes). **Copias**: lista con fecha y tamaño, aviso de que están en la misma cuenta de Cloudflare. **Restaurar**: 1) «Restaurar» abre el panel con la advertencia, 2) hay que escribir exactamente `RESTAURAR` (la palabra que exige el servidor), 3) botón «Restaurar esta copia» y 4) alerta de última confirmación. Con `done:false` se repite la misma llamada con barra de progreso (basada en `applied + pending` de la primera respuesta) hasta `done:true`; máximo 8 llamadas (el servidor admite 10 por hora) y se corta si `pending` no baja. Al terminar se recargan todos los datos.
7. **Novedades** (`NewsScreen`): últimas 40 entradas de tareas (alta y aprobación), compra y citas con «Mamá añadió… hace 2 h» y tiempo relativo traducido (ahora mismo, min, h, días; pasada una semana, fecha corta). El servidor guarda cuándo se **creó** cada cosa, no cuándo se editó, así que no salen marcados como hechos ni borrados. Los productos de la compra no traen `by` en el servidor: salen sin nombre («Se añadió Leche a la compra»).
8. **Búsqueda en la Agenda**: campo al principio (sin distinguir mayúsculas ni tildes) en citas (por su próxima fecha) y tareas con fecha; resultados contados y anunciados; tocar uno lleva a ese día. Primero lo que viene, luego lo pasado (máx. 40).

## Datos y código
- `src/api.ts`: tipos y funciones de todas las rutas v2.4 (`call` admite `PUT`). `src/data.tsx`: recursos nuevos (`stars`, `school`, `routines`, `routinesToday`, `tomorrow`, `meals`, `mode`) que **no** se piden al arrancar salvo `routinesToday` y `mode` (para la tarjeta del Panel); cada pantalla pide los suyos con `useEnsure`. Nuevas acciones con cambio inmediato y marcha atrás: aprobar, premios, canje, casillas de rutina. `DataApi.notify/report` para avisos desde pantallas con peticiones propias.
- `src/format.ts`: `timeAgo`, `durationText`, `dateTimeShort`, `foldText`, `splitList`, `listFits`, `minutesOfDay`, `daysBetweenInclusive`.
- Nuevos: `routinecard.tsx`, `screens/{More,Meals,School,Emergency,Security,News,StarsSection}`. Cambiados: `App.tsx`, `nav.tsx`, `TabBar.tsx`, `ui.tsx` (`ScreenHeader` con volver, `Callout`, `CheckRow`, `MenuRow`, `ProgressBar`, `ToneContext` exportado), `cards.tsx`, `monthgrid.tsx` (rango), `CalendarScreen`, `TasksScreen`, `PanelScreen`, `tokens.ts`.
- i18n: 303 claves nuevas en es/en/fr (632 en total); `tab.stickers` y `chip.birthday` se eliminaron. Plurales nuevos con `_n` (`stars.count_n`, `stars.notEnough_n`, `vacation.range_n`, `routine.left_n`, `ago.day_n`…). Francés con espacios duros antes de `: ; ? !` y dentro de « ».

## Accesibilidad y temas (lo comprobado por script y por diseño)
- `npm run i18n:check`: sin errores ni avisos; peor caso 140 % (`tab.panel` y `btn.lower`, ya existentes); lo nuevo, ≤ 138 %.
- `npm run contraste`: **todos los pares cumplen** en los 8 temas × modo. Pares nuevos: aviso destacado (`Callout`), estrellas y rutinas sobre tarjetas de color, botón secundario sobre la tarjeta `tasks` (Aprobar), barra de progreso, días de vacaciones del calendario y filas del menú Más. El script destapó dos problemas que ya existían y se corrigieron: el borde de controles de **Hogar alegre (claro)** pasa de `#8A6F5E` a `#7A5E4D` (2,54:1 → ≥ 3:1 sobre la tarjeta lila de tareas) y se fijó una **regla de diseño**: campos, chips, botones y avisos en rojo van solo en tarjetas `lights` (neutras); las tarjetas de color (`tasks`, `shop`, `event`) llevan texto, casillas y avatares (los controles no llegaban a 3:1 en varios temas). `Callout` fija sus propios colores de texto porque su fondo es el de los campos aunque esté dentro de una tarjeta de acento.
- Estado nunca solo por color: «★ 3 · Aprobada», chips elegidos con relleno y contorno (+ ✓ en Lectura fácil), casillas con tilde, interruptor con texto «Activado/Desactivado», avisos con icono. Zonas táctiles ≥ 48 px (`t.touch`); filas del menú ≥ 64. Textos con `flexShrink`/saltos de línea, sin anchos fijos (probar a 1,5× y en francés). Errores de validación con `accessibilityRole="alert"`.

## Comprobación hecha
- `tsc` estricto con mis declaraciones (método de `scratchpad/tc/`, ahora con tipos genéricos para `useState/useRef/useMemo/useCallback/useContext` para que el compilador revise de verdad el estado): sin errores propios. Los únicos que salen son artefactos de los stubs (`key`, `Module has no exported member`, parámetros de callbacks de componentes nativos tipados como `any`) y `Cannot find module 'expo'` de `index.ts`.
- Lógica pura ejecutada con Node (tiempos relativos y duraciones en es/en/fr, búsqueda sin tildes, listas separadas por comas/líneas, rango de vacaciones, plurales en francés con 0 y 1).
- **No** se ha podido: compilar con los tipos reales de React Native/Expo, ejecutar la app, probar contra el Worker v2.4 real (solo se ha leído su código para confirmar rutas, campos y respuestas), ni usar TalkBack/VoiceOver.

## Lista de comprobación manual en el móvil (entrega 3)
1. Barra: 6 pestañas legibles en es, en y fr, con letra del sistema grande y en Lectura fácil (se reparten en filas). «Más» abre la lista; cada fila abre su pantalla con «‹»; atrás de Android vuelve a la lista y luego al Panel.
2. Tareas: crear con 3 estrellas → marcar hecha → aparece «Pendiente de aprobar» y «Aprobar» → aprobar → «Aprobada por…» y el saldo sube; pulsar de nuevo no suma. Intentar desmarcar la aprobada: aviso. Crear premio de 5 y otro de 50; canjear el de 50 sin saldo (aviso fijo) y el de 5 con saldo (confirmación). Borrar premio y «Deshacer».
3. Ficha: rellenar una persona, un contacto, un médico, seguro y notas; marcar «Visible» en alguno; guardar; escribir un número de 8 cifras en alergias (aviso local y rechazo del servidor); salir con cambios sin guardar (alerta). Con `EMERGENCY_GUEST=off`: línea explicativa y sin controles. Con `on`: crear de 1 h, ver la dirección una vez, Compartir, «Ya lo he compartido», salir y volver (no se ve), abrir el enlace en el navegador del móvil (solo debe salir lo marcado), revocar y comprobar que da «Enlace no válido o caducado».
4. Cole: añadir un niño, horario de lunes a viernes, rutinas con hora de salida 5 min más tarde de la actual (mañana lectiva): el Panel muestra la tarjeta con cuenta atrás y las casillas; marcar y recargar. Probar la víspera por la noche. Activar vacaciones con un rango (extremos y días intermedios distinguibles sin color), intentar 121 días, comprobar que el Panel oculta la rutina y que «Mañana» dice vacaciones; desactivar y «Deshacer».
5. Comidas: escribir 3 días, guardar, «Pasar a la compra», marcar 2 platos, añadir un ingrediente, enviar y ver los productos «solo esta vez» en Compra; repetir (no duplica).
6. Agenda: tipo Revisión del hogar con el atajo Caldera (sugiere cada año) y Detectores de humo (cada mes); buscar «caldera» y «CALDERA» (mismo resultado); buscar una tarea con fecha.
7. Seguridad: bloquear la clave de otro adulto desde un móvil y comprobar (≤ 1 min) que el otro recibe «Clave de acceso incorrecta»; desbloquear. Exportar y compartir a una nota propia (comprobar que el aviso se ve antes). Copias: ver fechas; probar «Restaurar» con una copia de prueba: el botón no se activa hasta escribir `RESTAURAR` exacto; progreso hasta terminar; tras restaurar, Tareas/Compra/Agenda muestran los datos de la copia.
8. Novedades: añadir una tarea, un producto y una cita desde otro móvil y comprobar «Papá añadió… hace 1 min».
9. Los 4 temas × claro/oscuro en cada pantalla nueva; Lectura fácil con letra grande (1,5×); francés (nada cortado en botones ni chips).
10. TalkBack: recorrer Más, una fila de tarea con estrellas, la ficha (cada casilla «…: visible en el enlace de invitado») y la restauración (la barra de progreso anuncia el porcentaje).
11. Glifo ★: las fuentes del tema pueden no tenerlo y Android usa el del sistema; comprobar que se ve en los 4 temas.

## Pendiente / ideas
- Rutinas: no hay reordenación (solo editar el texto); el servidor las identifica por posición.
- Novedades solo ve altas y aprobaciones (límite del servidor: no guarda ediciones).
- Pegatinas: «Más → Pegatinas» mantiene las 3 subvistas; no se han tocado.

---

# Entrega 4: iconos ilustrativos con el nombre debajo (GAUDÍ)

Copia previa: `/home/claude/luces-v2-src-backup-pre-iconos` (`src/` y `App.tsx.bak`). Sin dependencias nuevas (`react-native-svg` ya estaba).

## Piezas
- `src/icons.tsx`: 47 iconos propios (rejilla 24, dibujo original) y `<Icon name size color weight/>` con nombres tipados (`IconName`). Cada forma lleva marcas: relleno suave (`F`), detalle que se omite en Lectura fácil (`~`), punto sólido (`S`). El icono es decorativo (`accessible={false}`, `importantForAccessibility="no-hide-descendants"`); el nombre lo da el botón que lo contiene.
- `tokens.ts` → bloque `icon` por familia: **Industrial** trazo 2,6, esquinas y remates rectos; **Hogar alegre** trazo 2,2 redondeado y relleno suave (22 %); **Pro** trazo 1,7, rectas limpias; **Lectura fácil** trazo 3, redondeado, sin detalles pequeños. El color NO está en el bloque: lo pone quien pinta el icono (tinta del sitio: pestaña activa/inactiva, botón, tarjeta). Excepción: la **hucha** es rosa (`icon.piggy`, `icon.piggyInk`): claro `#D6337F` con detalles `#FFE3EE`; oscuro `#FF8FB9` con detalles `#4A0F2B`.
- `ui.tsx`: `IconButton` (icono arriba, nombre debajo, centrado, ≥ 48 px, nombre a 2 líneas con `adjustsFontSizeToFit` mínimo 0,8, variante `bare` para Borrar dentro de filas), `IconGrid` (3 columnas; 2 con letra grande; 6 en pantallas ≥ 700 px), `Button` con `icon` **obligatorio** (a la izquierda del texto: así no se puede olvidar uno), `MenuRow` con icono, `Segmented` con icono opcional, cabecera con `back`/`settings`.
- `scripts/iconos.mjs` (`npm run iconos`): dibuja la hoja de todos los iconos en los 8 temas/modos en un HTML para revisarlos a ojo.

## Tabla icono ↔ acción (una acción = un icono)
| Icono | Acción / sitio |
|---|---|
| home | Panel (pestaña) |
| bulb | Luces (pestaña), «Ver luces», «Encender todo» |
| check | Tareas (pestaña), «Marcar comprado», «Ya lo he compartido», «Ver pendientes» |
| calendar | Agenda |
| basket | Compra (pestaña), «Pasar a la compra» |
| more | Más |
| school · plate · medical · nfc · shield · bell · settings | Cole · Comidas · Ficha de emergencia · Pegatinas/«Escribir pegatina» · Seguridad · Novedades · Ajustes |
| piggy (rosa) | Economía (acceso del Panel y pantalla «Próximamente») |
| plus | Añadir (tarea, producto, cita, premio, niño, contacto, médico, persona, ingrediente) |
| save | Guardar (ficha, horario, rutinas, plan, fechas, ajustes) |
| close | Cancelar, Cerrar |
| trash | Borrar, Quitar (fila de tarea, cita, premio; niño; entrada de la ficha) |
| undo | Deshacer (aviso) · refresh: Reintentar |
| share · link | Compartir enlace, Exportar · Crear enlace de invitado |
| approve · gift | Aprobar tarea · Canjear premio |
| lock · unlock | Bloquear clave · Desbloquear |
| clouddown · cloudup | Restaurar copia · (copias) |
| ban | Revocar (pegatina, enlace) |
| play · power | Probar/Ejecutar pegatina · «Apagar todo» |
| edit | Cambiar fechas · search: buscar · star/trophy/clock/sun/cake/wrench/thermo/air/cloud/rain/moon/globe/back/next/gift: disponibles (estrellas, premios, rutina, vacaciones, cumpleaños, revisión del hogar, modo claro/oscuro, idioma, navegación) |

## Dónde se aplicó
Barra de pestañas (icono + nombre; con letra grande se reparte en filas y el icono sube a 28), filas de Más, **rejilla «Accesos» al final de los 4 Paneles** (Tareas, Agenda, Compra, Colegio, Comidas, Economía), todos los `Button` de formularios y tarjetas (≈ 55), «Borrar» de filas, «Deshacer» del aviso, selector de idioma (globo) y de modo (ajustes, sol, luna), cabecera (atrás/ajustes). Economía: nueva pantalla provisional «Próximamente» que se abre desde el Panel (la pestaña Panel sigue marcada, atrás vuelve al Panel); no pide nada al servidor ni muestra cifras.

## Decisiones
- Botones de formulario: icono a la izquierda + texto (con el icono arriba quedaban altos y desiguales en filas de dos botones); los accesos y la barra llevan icono arriba. Siempre hay icono.
- Flechas del calendario (« ‹ › ») y el plegado de Cole siguen siendo texto: son navegación sin nombre visible.
- Pegatinas y su selector Orden/Escenas/Creadas no llevan icono en las opciones (pendiente si se quiere).
- En español el acceso a Cole se llama «Colegio» (el nombre inglés «School» no cabe en el 140 % de «Cole»); en Más sigue «Cole».
- Contraste: 11 pares nuevos por tema (iconos en pestaña activa/inactiva, botones, campo, página, cada tarjeta, y la hucha sobre página/campo/pega/ojo). El rosa claro se subió de `#C2185B` a `#D6337F` para que fuera más rosa que magenta; sigue ≥ 3,5:1 sobre todos los fondos. Resultado: 0 fallos en 8 modos; solo queda un aviso informativo en Lectura fácil (hucha < 4,5:1 pero ≥ 3:1).

## Comprobación manual en el móvil (entrega 4)
1. 4 temas × claro/oscuro: barra de 6 pestañas con icono y nombre; sin cortes en es/en/fr (probar «Accueil», «Calendrier»).
2. Letra del sistema 1,5×: barra en filas, IconButton con nombre a 2 líneas (Economía/Économie, Colegio), botones largos en francés.
3. TalkBack: cada botón anuncia solo su nombre (no «imagen»); «Borrar» anuncia «Borrar tarea X».
4. Panel: Accesos → cada uno abre su pantalla; Economía → «Próximamente» con hucha rosa; atrás vuelve al Panel.
5. Hucha rosa reconocible en los 8 modos; iconos de Lectura fácil sin detalles finos.

---

# Entrega 5: «Hogar alegre» más colorido + dibujos del tiempo (GAUDÍ)

Copia previa: `/home/claude/luces-v2-src-backup-pre-hogar2`. Sin dependencias nuevas (Fredoka y Nunito ya estaban: títulos Fredoka, texto Nunito).

## Antes → después (solo familia «hogar»; los otros tres temas no cambian)
| | Antes | Después |
|---|---|---|
| Fondo / tinta (claro) | #FFF5E4 / #3A2A22 | #FFF1C9 / #2A1B3D |
| Acento | amarillo suave | claro: frambuesa #C2185B con texto blanco; oscuro: amarillo #FFD23F con texto #2A1B00 |
| Oscuro | #1D1830 | índigo #1E1450, tinta #FFF6E0 |
| Tarjetas | pasteles, sin borde, sin sombra | colores vivos (reloj #FFD23F, tiempo #5CC8FF, aire #6EE7A8, tareas #B8A1FF, compra #FF9ACB, termostato #FF8A65, cita #3DDAD0, luces blanco / #3A2B8F oscuro), tinta oscura (≥ 7:1), borde 3 px de tinta, radio 30 |
| Sombra | ninguna | sombra dura de 5 px: `Card` pinta una capa del color de la línea detrás de la tarjeta (igual en iOS y Android; el layout de la tarjeta, como `flex:1` en filas, pasa al contenedor) |
| Controles | sin borde | borde 3 px de tinta; interruptor encendido menta con borde; pestañas con borde grueso y activa frambuesa/amarilla |
| Texto | 15 | 18 (etiquetas 14) |
| Casilla de luz | no se usaba en este tema (filas con interruptor) | **cuadrícula de casillas** también en Hogar: apagada = fondo lila claro (#EDE4FF; #26196B en oscuro) con borde de tinta de 3 px; encendida = menta con borde; el estado además se dice con palabras («Activado/Desactivado»), no solo por color |
- `CheckBox` dibuja ahora el borde y el relleno con la tinta de la tarjeta y la marca con el fondo de la tarjeta (`ToneContext` lleva `bg`): una casilla legible sobre cualquier tarjeta, en todos los temas.

## Dibujos del tiempo (`graphics.tsx`, solo Hogar alegre)
`HogarWeatherScene` (escena grande según `weatherKind` + `isDay`: sol sonriente con mejillas, luna con estrellas de noche, sol con nube, nubes, lluvia, nieve, tormenta con rayo, niebla), `HogarMiniWeather` (previsión) y `UmbrellaGlyph` (paraguas rosa). SVG propio con `react-native-svg`; los colores de la ilustración están dentro del dibujo (no son de interfaz). Todos decorativos. La tarjeta del tiempo muestra: escena, temperatura, mínima/máxima, píldora de lluvia, **4 días de previsión con mini dibujo** y **franja de paraguas** si algún día de los 5 primeros tiene lluvia/tormenta o probabilidad ≥ 50 % («Hoy lleva paraguas» / «Mañana llueve: ¡paraguas!» / «El viernes llueve: ¡paraguas!», es/en/fr). La tarjeta lleva **una sola etiqueta de texto** con tiempo, temperatura, mín/máx, lluvia, previsión y aviso. Sin animación (decisión: no gastar batería y evitar el caso «reducir movimiento»).
Pro conserva su arco del sol; Industrial y Lectura fácil, sus dibujos.

## Comprobaciones
- Contraste: 0 fallos en los 8 modos. Tinta de tarjeta ≥ 7:1 en todas las de Hogar. Script actualizado: interruptores solo en tarjetas «lights»; casillas medidas con la tinta de la tarjeta; botón secundario sobre «tasks» = borde o relleno; casillas de luz de Hogar (encendida, apagada); los pares de «Pro» ya no se aplican a Hogar. La hucha rosa y los iconos cumplen sobre el fondo nuevo (hoja: `npm run iconos`).
- `i18n-check` sin errores (peor caso 140 %), `tsc` sin errores propios.
- Dibujos revisados a ojo en una hoja (todas las escenas, día y noche).

## Para probar en el móvil (entrega 5)
1. Hogar claro y oscuro: sombra dura visible en todas las tarjetas y sin recortes en Android; filas de dos tarjetas (Aire/Compra) con la misma altura.
2. Tarjeta del tiempo con cada código real (sol, nublado, lluvia, nieve, tormenta, niebla; de día y de noche) y con la franja de paraguas.
3. Letra del sistema 1,5×: casillas de luz, previsión de 4 días (nombres de día) y franja de paraguas en francés.
4. TalkBack en la tarjeta del tiempo: debe leerse de una vez y no anunciar los dibujos.
5. Fuente Fredoka/Nunito cargada; casillas de luz con cuadrícula en Hogar.

---

# Entrega 6: Economía familiar (GAUDÍ)

Copia previa: `/home/claude/luces-v2-src-backup-pre-economia`. Contrato: `luces-nfc/worker/API-v2.5-money.md`. Diseño: `ECONOMIA-SPEC.md`. Sin dependencias nuevas.

## Acceso
Solo la **hucha rosa «Economía»** en la rejilla de accesos del Panel (sin cifras ni vista previa). `nav.open('economy')` → `EconomyScreen`. Salir de la pantalla (atrás, otra pestaña) la desmonta: queda bloqueada y sin datos en memoria.

## Modelo del PIN (decisión del dueño: obligatorio siempre)
- **Qué protege**: el acceso a la pantalla EN ESE DISPOSITIVO. Los datos están en el servidor y los protege la clave de la app (más `MONEY_USERS`). El PIN no se envía al servidor.
- **Qué se guarda** (expo-secure-store): `lar.money.pin` = `{v, it, salt(16 B), hash(32 B)}` y `lar.money.lock` = `{fails, until}`. Nunca el PIN, nunca importes.
- **Derivación**: PBKDF2-HMAC-SHA256, 20 000 iteraciones, sal aleatoria. `expo-crypto` no está en el proyecto y no se ha añadido: SHA-256 y PBKDF2 están implementados en JavaScript puro en `src/money/pin.ts` (sin imports de React Native). Se comprobó contra `crypto.pbkdf2Sync` de Node (misma salida con 1, 500 y 20 000 iteraciones). ~70 ms en Node; en Hermes se espera de 0,3 a 1 s (la UI muestra «ocupado»).
- Comparación en tiempo constante (`timingSafeEqual`). La sal usa `crypto.getRandomValues` si existe; si no, mezcla `Math.random`, hora y `performance.now` (la sal no es secreta, solo debe ser única).
- **Espera creciente**: a partir del 5.º fallo seguido: 30 s, 1 min, 5 min, 15 min, 1 h y 4 h (tope). Se guarda en SecureStore (reiniciar la app no la salta) y se muestra con cuenta atrás. Un acierto reinicia el contador. Límite conocido: quien cambie la hora del dispositivo puede acortar la espera (solo se acota la espera máxima a 4 h).
- **Teclado propio** (`PinPad`): teclas ≥ 60 × 56 px con `accessibilityLabel`; las cifras escritas nunca se anuncian (solo «3 cifras introducidas»). Acepta 4 a 6 cifras; en la creación se pide dos veces.
- **Bloqueo**: al pasar a segundo plano (`AppState`), tras 2 min sin tocar (cada toque reinicia el reloj), botón «Bloquear» y al salir de la pantalla.
- **Cambiar PIN** (pide el actual; cuenta como intento) y **«He olvidado el PIN»**: pide la clave de la app (comparación en tiempo constante con la guardada), avisa de que se borra solo el PIN local y de que los datos siguen en el servidor, y permite crear uno nuevo. Consecuencia asumida: quien tenga la clave de la app puede restablecer el PIN del dispositivo; el PIN no defiende frente a alguien que ya tenga la app configurada y sepa la clave.

## Pantallas (`src/money/sections/`)
- **Resumen**: ingresos, gastos, ahorro (con signo y frase), comparación con el mes anterior (importe y % con ▲/▼), fijos por apuntar y ahorro previsto, barras por categoría frente a presupuesto (la raya marca el presupuesto; si se pasa: texto «Te pasas X» y tramo rayado) y anillo de reparto (7 mayores + «Otras»).
- **Evolución** 6 o 12 meses (una petición de resumen por mes, en serie): barras de gastos (relleno) e ingresos (contorno + marca) y tabla con las cifras.
- **Movimientos**: alta rápida (tipo, importe con coma, categoría, guardar; hoy por defecto, «Otra fecha» abre MonthGrid; nota opcional), lista por fecha con filtro por categoría y búsqueda, y borrar con «Deshacer» (recrea con el mismo `id`). **Idempotencia**: el alta lleva `requestId`; solo cambia si cambia el formulario, así un reintento tras un fallo de red no duplica.
- **Fijos y suscripciones**: totales mensual y anual, próximo cobro, pausar/reactivar, alta (nombre, importe, cada mes/semana/año, primer cobro) y borrar con «Deshacer». (No hay en el contrato dato de subidas de precio ni antigüedad: los avisos «suben/llevan mucho tiempo» del diseño no se pueden calcular y no están.)
- **Metas**: barra, % , ahorrado de objetivo, ritmo mensual necesario o estado (alcanzada, fecha pasada), aportar/retirar (con `requestId`), alta con fecha límite opcional y borrar con confirmación.
- **Categorías y presupuestos**: editar nombre y presupuesto, añadir (máx. 40), quitar; validación local (nombre ≤ 30, sin duplicados, ≥ 1); respeta `icon`/`color` que ya traía el servidor; aviso de que los movimientos antiguos salen como «categoría antigua»; guarda de cambios sin guardar.
- **Exportar CSV** del mes o de todo por `Share`, con aviso de datos sensibles; tope de 400 000 caracteres.
- Errores del servidor tal cual (incluido `403 «No tienes acceso a esta función»` para quien no está en `MONEY_USERS`).

## Importes
Céntimos enteros siempre. `formatMoney`: `1.234,56 €` (es), `€1,234.56` (en), `1 234,56 €` con espacios duros (fr). `parseAmount` acepta `12`, `12,5`, `12.50`; rechaza `1.500` (ambiguo) y fuera de 0,01 a 1.000.000. Pruebas ejecutadas con Node (formato, lectura, meses).

## Gráficos (`src/money/charts.tsx`)
Propios, con `react-native-svg`. Colores de `t.chart` (8 de serie + gastos/ingresos/ahorro/pista), medidos contra la tarjeta `lights` en `scripts/contraste.mjs` (24 pares nuevos; 0 fallos en los 8 modos). Nunca solo color: números en las porciones del anillo y en la leyenda, raya de presupuesto, ingresos con contorno y marca frente a gastos rellenos, y **siempre una lista o tabla de texto equivalente** (los dibujos son decorativos para lectores de pantalla). Todos los temas, Lectura fácil incluida.

## Privacidad en el cliente
Nada de dinero en AsyncStorage/SecureStore ni en logs (no hay `console.*`). Los datos viven en el estado de `MoneyApp`; al bloquear o salir se desmonta. El CSV solo existe en una variable mientras se abre el menú de compartir.

## Comprobación manual en el móvil (entrega 6)
1. Primera vez: crear PIN (4 y 6 cifras), confirmación distinta → error. Cerrar y abrir la app: pide el PIN.
2. 5 fallos → espera de 30 s; matar la app y volver: la espera sigue; 6.º fallo → 1 min.
3. Segundo plano 1 s → al volver, bloqueada. 2 min sin tocar → bloqueada. «Bloquear» y atrás → bloqueada.
4. «He olvidado el PIN» con clave errónea y correcta; crear uno nuevo; los datos siguen.
5. Cambiar PIN con el actual errónea/correcta.
6. Alta de 12,50 € con 3 toques; repetir el toque sin red (modo avión) y reconectar: un solo movimiento. Borrar y «Deshacer».
7. Resumen con presupuesto superado: texto «Te pasas…» además de la barra. Anillo con y sin gastos.
8. Fijos: mensual el día 31, anual 29-feb (próximo cobro en el servidor). Metas: aportar, retirar más de lo ahorrado (error del servidor), ritmo mensual.
9. Exportar CSV del mes, abrir en una nota; comprobar el aviso previo.
10. Usuario fuera de `MONEY_USERS`: mensaje 403 tal cual.
11. TalkBack: teclado de PIN, cada barra de categoría y cada fila de tabla se leen enteras; el anillo no se anuncia.
12. 4 temas × claro/oscuro y letra 1,5×; francés (importes con espacios duros, botones).

## Entrega 7: tablet (Android + iPad)

**Regla de layout.** `useLayoutClass()` (src/hooks.ts) devuelve `'tablet'` si ancho >= 700 dp y lado corto >= 480 dp; se recalcula con `useWindowDimensions`, así que reacciona al giro. Un móvil girado sigue siendo `'phone'` (diseño actual sin cambios).

**Navegación.** En tablet la barra inferior se oculta y aparece `SideRail` (src/TabBar.tsx): columna izquierda de 92 px con icono y nombre debajo, tablist accesible, con scroll. Los insets laterales (notch/esquinas) se aplican en App.tsx.

**Panel.** `TabletPanel` en 3 columnas: (1) reloj (arco solar en Pro), tiempo (dibujos en Hogar), aire; (2) termostato, luces, compra; (3) próximo evento, tareas con estrellas, rutinas y colegio de mañana. Accesos debajo. El Panel industrial/móvil no cambia.

**Otras pantallas.** `Screen` acepta `wide` (ancho máximo centrado 760, o 1180 con `wide` en tablet) y `Columns` reparte tarjetas en 2 columnas solo en tablet. Aplicado en Agenda (calendario a la izquierda, día y formulario a la derecha), Tareas (lista y alta / saldos y premios) y Más. El resto queda en una columna centrada.

**Teclado.** `Screen` usa `automaticallyAdjustKeyboardInsets` y `keyboardDismissMode`; Android `softwareKeyboardLayoutMode: "resize"`.

**Marco de pared (opcional, apagado por defecto).** Ajustes > Marco de pared. `src/wallframe.tsx` usa `expo-keep-awake` y guarda solo la preferencia en SecureStore. AVISO AL DUEÑO: añadido `"expo-keep-awake": "~15.0.0"` a package.json sin poder consultar el registro; ejecutar `npx expo install expo-keep-awake` (ajusta la versión exacta de SDK 54) y reconstruir.

**NFC.** Si el dispositivo no tiene NFC (iPad), Pegatinas muestra un aviso explicativo y no ofrece grabar; sin errores.

**app.json.** `orientation: "default"`, `ios.supportsTablet: true`, `android.softwareKeyboardLayoutMode: "resize"`. No se fija `ios.requireFullScreen` (multitarea de iPad permitida). Consecuencia: los móviles también pueden girar.

**Revisado por razonamiento (no en dispositivo):** 4 temas x es/en/fr en horizontal: sin anchos fijos, textos con envoltura, tokens en todos los colores. Sin errores en i18n-check (803 claves), contraste (0 fallos) e iconos.

**Checklist manual iPad / tableta Android**
1. Vertical y horizontal: la barra lateral aparece >= 700 dp y desaparece en móvil.
2. Girar con la app abierta: Panel pasa de 3 columnas a lo que corresponda sin parpadeos ni pérdida de datos.
3. Panel: 3 columnas sin recortes en los 4 temas (Lectura fácil incluido).
4. Agenda y Tareas: 2 columnas; abrir el teclado en el formulario y comprobar que el campo no queda tapado.
5. Modales (selector de fecha, PIN de Economía) centrados y completos en horizontal.
6. Texto al 150 % en es/en/fr sin cortes.
7. Marco de pared: activar, comprobar que la pantalla no se apaga; desactivar y comprobar que vuelve a apagarse.
8. iPad: Pegatinas muestra el aviso sin NFC; multitarea (Split View) no rompe el layout.
9. Objetivos táctiles >= 48 px en la barra lateral.
10. TalkBack/VoiceOver recorre la barra lateral como lista de pestañas.

## Parches de la auditoría de Economía (aplicados en la app)
- #1 `src/money/access.ts`: sondea `GET /money/categories`; 403 oculta el botón Economía del Panel y `EconomyScreen` muestra "no disponible" antes de pedir PIN. Un error de red no oculta nada. Solo se guarda un sí/no en memoria. (El control real sigue siendo el servidor; #2 es del worker.)
- #3 "He olvidado el PIN": cada clave errónea cuenta en el mismo `LockState` persistido que los fallos de PIN, y no se puede probar mientras haya espera.
- #4 `LockState` guarda también `at` y `rem`; la espera = `rem` menos lo transcurrido desde `at`, sin reducirse si el reloj retrocede. Dentro de la sesión se usa un reloj monótono (`makeClock`). Límite conocido: adelantar el reloj con la app cerrada puede acortar una espera, pero el contador de fallos no se reinicia, así que solo da un intento por salto antes de una espera mayor.
- #7 `newRequestId` usa `crypto.getRandomValues` (24 hex) y, si no existe, el método anterior.
- #8 Iteraciones PBKDF2 de 20 000 a 60 000 (el registro guarda `it`; las huellas antiguas se renuevan al entrar con el PIN correcto). RIESGO: JS puro en Hermes; en móviles lentos puede tardar 1-3 s por intento (hay indicador de espera). Sin medir en dispositivo; si va lento, bajar `PIN_ITERATIONS` en `src/money/pin.ts`.
- #10 PENDIENTE: bloqueo de capturas/vista previa en recientes. Requiere `expo-screen-capture`, que no está en el proyecto; no se añade sin aviso. Cuando se apruebe: `usePreventScreenCapture()` en `MoneyApp`.

## Versión web (iPad en Safari, instalable en pantalla de inicio)
Copia previa: `/home/claude/luces-v2-src-backup-pre-web`. Android e iOS nativos no cambian de comportamiento: todo lo web va en archivos `*.web.ts` (Metro los elige solo en web) o detrás de `Platform.OS === 'web'`.

**Construir y servir.** `npm install` (añade `react-dom 19.1.0`, `react-native-web ~0.21.0`, `@expo/metro-runtime ~6.1.2`), luego `npm run web` (desarrollo) o `npm run build:web` (genera `dist/` para Cloudflare Pages). `app.json > expo.web`: bundler metro, output single, favicon de `assets/icon.png`. AVISO: versiones escritas sin poder consultar el registro; ejecutar `npx expo install --check` y corregir lo que indique.

**Qué se ha hecho**
- `src/secureStorage.ts` (móvil: expo-secure-store) y `src/secureStorage.web.ts` (localStorage con prefijo `lar:`, en try/catch y con mapa en memoria de reserva). Misma API (`getItemAsync`, `setItemAsync`, `deleteItemAsync`) en `config.ts`, `themes.ts`, `i18n/LangContext.tsx`, `money/pinstore.ts` y `wallframe.tsx`.
- `src/alert.ts` / `alert.web.ts`: `Alert.alert` de react-native-web NO hace nada y había 8 pantallas con confirmaciones (borrar meta, revocar, bloquear, restaurar, canjear premio, comprado, olvidé el PIN, salir con cambios). En web usan `window.confirm`.
- `src/nfc.web.ts`: NFC no soportado (`nfcSupported() = false`, mismos avisos que en iPad). `react-native-nfc-manager` solo se importa desde `nfc.ts`.
- `src/keepAwake.ts` / `keepAwake.web.ts`: Screen Wake Lock API; se vuelve a pedir al volver a la pestaña. Sin API: Ajustes muestra `settings.wallNoWeb`.
- `src/shareText.ts` / `shareText.web.ts`: CSV de Economía y copia de seguridad JSON se descargan como archivo (Blob); enlaces de invitado usan `navigator.share` o el portapapeles.
- `App.tsx`: `BackHandler` solo fuera de web. `expo-linking` funciona en web, pero el enlace `lar://s/…` no se abre desde una pegatina en navegador.
- `public/`: `index.html` (plantilla propia, meta `apple-mobile-web-app-capable`, `apple-touch-icon`), `manifest.json` (name Lar, display standalone, orientation any, iconos 192/512), `favicon.png`. Sin service worker: no hay modo sin conexión.
- Ajustes (es/en/fr): aviso fijo «Navegador sin almacén seguro» (`settings.webStoreTitle/Body`), nota de marco de pared y nota de NFC propias de web.

**RIESGO DE SEGURIDAD (web).** En navegador no existe almacén seguro. La clave del servidor (`x-api-key`) y la huella con sal del PIN (+ contador de fallos) quedan en `localStorage`, sin cifrar, legibles por cualquiera con acceso al navegador y por cualquier script del mismo origen (de ahí que no se cargue ningún script de terceros). El PIN de Economía no protege nada del servidor: solo frena a quien coja el iPad. No usar en dispositivos ajenos o compartidos; para borrar: Safari > Ajustes > Avanzado > Datos de sitios web. Recomendado: clave de servidor propia y revocable para el iPad.

**Qué funciona y qué no**
- Funciona (previsto): panel, agenda, tareas, compras, escenas, Economía (PIN con PBKDF2 en JS puro: más lento en iPad viejo), idioma y tema, exportar CSV/JSON por descarga.
- No funciona: grabar pegatinas NFC; abrir `lar://` desde una pegatina; marco de pared sin Wake Lock (Safari < 16.4 y el iPad viejo no soportado); `adjustsFontSizeToFit` se ignora en web (títulos largos pueden cortarse).
- Safari puede borrar los datos de sitios sin uso tras ~7 días si la web NO está instalada en la pantalla de inicio; instalada, se conservan.

**CORS (para Hefesto; el Worker no se ha tocado).** La web se sirve desde otro origen (p. ej. `https://lar.pages.dev`), así que cada petición con `x-api-key` lleva preflight. El Worker debe:
1. Responder `OPTIONS` con 204 SIN exigir `x-api-key` ni autenticación.
2. En el preflight y en TODAS las respuestas (también 401, 403, 404, 429 y 5xx; si no, el navegador solo ve «Failed to fetch»):
   - `Access-Control-Allow-Origin: <origen concreto, p. ej. https://lar.pages.dev>` (comparar `Origin` con una lista; nunca `*`; con dominio propio, añadirlo también)
   - `Vary: Origin`
   - `Access-Control-Allow-Headers: x-api-key, content-type, idempotency-key`
   - `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`
   - `Access-Control-Max-Age: 86400`
   - `Access-Control-Expose-Headers: retry-after` (la app lee `Retry-After` en los 429; hoy no envía `idempotency-key`, pero se permite por si se usa).
3. No hace falta `Allow-Credentials`: la app usa cabecera, no cookies.

**Checklist manual (web)**
1. `npm run build:web` termina sin errores y `dist/` contiene `index.html`, `manifest.json` y los iconos (confirmar que se usó `public/index.html` propio).
2. Abrir en Safari del iPad (iOS 18.7): arranca sin pantalla en blanco; consola sin errores rojos.
3. Ajustes muestra el aviso de navegador sin almacén seguro en es/en/fr y la tarjeta de NFC con el texto web.
4. Guardar URL y clave, recargar: siguen ahí. Las peticiones al Worker pasan (preflight 204, sin error CORS).
5. Compartir > Añadir a pantalla de inicio: icono Lar, abre sin barra de Safari (standalone), gira en vertical y horizontal.
6. Economía: crear PIN, cerrar y reabrir la app instalada; pide el PIN; fallos seguidos activan la espera.
7. Pulsar cada confirmación (borrar meta, revocar pegatina, canjear premio, salir con cambios): sale el diálogo del navegador y Cancelar no ejecuta nada.
8. Exportar CSV y copia JSON: se descarga el archivo (Archivos > Descargas).
9. Marco de pared: con Safari 16.4+ la pantalla no se apaga; tras cambiar de pestaña y volver, sigue activo.
10. Pegatinas: aviso sin NFC y botones de grabar desactivados.
11. Modo oscuro del sistema, 4 temas, fuentes cargadas, texto grande.
12. iPad viejo: probar solo lo anterior; si el JS no arranca (Safari antiguo), queda fuera de alcance.

## Modo demo (versión de prueba para familia y amigos)
Build web APARTE (`EXPO_PUBLIC_DEMO=1`) que no se conecta a ningún servidor: un servidor simulado en memoria con datos de ejemplo. El build normal (sin la variable) no cambia de comportamiento ni lleva datos de demo.

**Compilar.** `npm run build:demo` (= `node scripts/build-demo.mjs`; sin `cross-env`: la variable la pone Node, vale en Windows/macOS/Linux; un `.bat` puede llamar simplemente a `node scripts/build-demo.mjs`). Salida en `dist-demo/`. Opcional: botón «Dar mi opinión» con `node scripts/build-demo.mjs --feedback https://enlace-del-formulario` (o `EXPO_PUBLIC_FEEDBACK_URL` en el entorno); solo se acepta http(s) y sin enlace el botón no se muestra (se abre con `window.open(url, '_blank', 'noopener,noreferrer')`). El script limpia `dist-demo/`, ejecuta `expo export --platform web --output-dir dist-demo --clear`, añade `<meta name="robots" content="noindex, nofollow">` y el título «Lar · Versión de prueba» a `dist-demo/index.html`, escribe `dist-demo/_headers` (`X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`) y `robots.txt` (Disallow), y comprueba que el build lleva el simulador. El noindex solo va en `dist-demo`, nunca en `public/` (el build normal no lo recibe).

**Dónde está.**
- `src/demo/mockServer.ts`: el simulador. Un único fichero autocontenido (solo `import type`, sin enums) para poder probarlo con Node. `demoRequest(método, ruta, cuerpo)` devuelve `{status, body, text?, retryAfter?}`; `demoReset()` vuelve al estado inicial (solo para pruebas; en la app se reinicia al recargar). Sin `fetch`, sin `localStorage`.
- `src/demo/DemoUi.tsx`: cartel, botón de opinión, aviso del PIN y tarjeta de Ajustes.
- `src/api.ts`: `call()` y `callText()` delegan en el simulador ANTES de cualquier `fetch` (con latencia de 120 ms para que se note). El cliente de Economía (`money/api.ts`) usa esas mismas funciones, así que no hay otro `fetch` (la prueba lo vigila).
- `src/config.ts`: en demo `loadConfig` devuelve `{backendUrl:'demo', apiKey:'demo'}`, `isConfigured` es siempre true y `saveConfig` no guarda nada: nunca sale la pantalla de servidor.
- `src/money/pinstore.ts`: en demo el PIN y la espera por fallos viven solo en memoria. PIN inicial 1234 (huella PBKDF2 con sal fija en `DEMO_PIN_RECORD`; es pública a propósito). `EconomyScreen` muestra el aviso «PIN de la demo: 1234» en la pantalla de entrada (se oculta si el PIN se cambia). «He olvidado el PIN» pide la clave de la app: en demo es `demo`.
- `SettingsScreen`: sin campos de servidor ni clave ni aviso de «navegador sin almacén seguro»; en su lugar «Versión de prueba: datos de ejemplo.» (las preferencias de tema/idioma/marco de pared siguen en localStorage, que es lo único que se guarda).
- `App.tsx`: franja superior «Versión de prueba · datos de ejemplo · nada se envía a ningún sitio» dentro del flujo de la pantalla (no tapa botones ni la barra de pestañas).
- i18n es/en/fr: `demo.banner`, `demo.feedback`, `demo.settingsTitle`, `demo.settingsNote`, `demo.settingsBody`, `demo.pin`, `demo.pinHint`.

**Cómo se elimina del build normal.** Cada punto de entrada usa literalmente `process.env.EXPO_PUBLIC_DEMO === '1'` con `require()` dentro (`api.ts`, `config.ts`, `pinstore.ts`, `App.tsx`, `SettingsScreen.tsx`, `EconomyScreen.tsx`), que Expo/Metro sustituye por el valor y el plegado de constantes borra, y con él el `require` del simulador. Como no se ha podido compilar aquí, hay doble red: `npm run build:web` ejecuta solo al terminar (`postbuild:web`) `node scripts/check-demo-free.mjs dist`, que FALLA si encuentra la marca `__LAR_DEMO_MOCK_SERVER__` en `dist/`; y `build:demo` ejecuta el mismo script con `--expect` sobre `dist-demo/`. Si algún día el plegado no funcionara en el build normal, compilar con `EXPO_PUBLIC_DEMO=0 npm run build:web` (el valor `'0'` queda inyectado y sí se pliega). El código de los literales i18n «demo.*» sí va en el normal (son 7 frases inertes).

**Qué simula (todo lo que usa la app).** `/me` (usuario «papá», con acceso a Economía), `/weather` (Madrid, 7 días, aire, amanecer/atardecer, relativo a hoy), `/scenes` + run (las escenas encienden/apagan luces de verdad en memoria), `/devices`, `/devices/:id/state` y `/set` (6 luces, una sin conexión, y termostato con consigna y modo), `/commands`, `/tasks` (alta, edición, borrado, `/approve` con las reglas 400/409 y estrellas), `/stars`, `/prizes` (+ redeem con saldo), `/shopping` (+ items, bought) y `/meals/to-shopping`, `/events`, `/emergency` (PUT validado: sin enlaces, sin cifras largas, sangre válida) y `/emergency/share` (enlace de invitado DESACTIVADO: 403 al crear, no se generan enlaces), `/me/blocked`, `/me/block`, `/export`, `/backups`, `/restore` (pide RESTAURAR y devuelve la demo a su estado inicial), `/school` (+ `tomorrow`, respeta vacaciones), `/routines` (+ check, today), `/mode`, `/meals`, `/stickers` (+ run) y todo `/money/*` (entries con idempotencia por `requestId` y «deshacer» con `id`, categories, recurring con cobro mensual/anual/semanal, goals + contribute, summary con previstos, `export.csv` con BOM y anti fórmulas). Códigos: 400 validación (mensajes genéricos que no repiten lo enviado), 403 sin acceso a Economía, 404, 405, 409 (tarea aprobada, requestId con otros datos).

**Datos.** Familia Papá, Mamá, Lucas y Mauro, ciudad Madrid. Sin direcciones, correos, colegios reales ni claves. Ficha de emergencia inventada («… (ejemplo)», teléfonos `600 000 00x`). Fechas relativas a hoy (citas, tareas, metas, 4 meses de movimientos hasta hoy, copias de los últimos domingos), así que siempre parece actual. Economía: 2 nóminas, alquiler, internet, series, gimnasio, seguro anual, 3 metas, 14 categorías con presupuestos.

**Límites.**
- Todo se pierde al recargar la página (a propósito). Varias pestañas no comparten estado.
- La hora es la del navegador (el Worker usa Madrid): cerca de medianoche, en otra zona horaria, «hoy» puede diferir.
- NFC, grabar pegatinas, compartir/invitado y marco de pared sin Wake Lock siguen con su aviso de web; el enlace de invitado de emergencia no existe en la demo.
- No hay límites de tasa (429) ni bloqueo de «última clave» (409) ni cupos de exportación; el simulador no replica el cron, los correos ni el KV.
- El PIN de la demo no protege nada: es público.

**Probar.** `npm run test:demo` (Node 22.18 o superior, sin red; ~1900 comprobaciones: forma de cada respuesta, códigos de error, efectos de las escrituras, idempotencia, aritmética de Economía, fechas relativas probadas con 6 «hoy» distintos incluidos 29-feb y fin de año, PIN 1234, `fetch` instalado como trampa con 0 llamadas, y revisión estática: el simulador no usa `fetch`/`localStorage`, `api.ts` decide la demo antes del `fetch`, claves i18n en los tres idiomas). `npm run i18n:check` sigue limpio.

**Desplegar en Cloudflare Pages (proyecto aparte `lar-demo`; NO reutilizar el proyecto de la web real).**
1. `npm run build:demo` (opcionalmente con `--feedback <enlace>`).
2. Dashboard de Cloudflare > Workers & Pages > Create > Pages > Upload assets, nombre `lar-demo`, subir la carpeta `dist-demo` (o `npx wrangler pages deploy dist-demo --project-name lar-demo`). Dirección resultante: `https://lar-demo.pages.dev`.
3. No hace falta tocar el Worker ni CORS: la demo no hace peticiones. No añadir `lar-demo.pages.dev` a `WEB_ORIGINS` de producción.
4. Comprobar en la web: cartel visible, Ajustes sin campos de servidor, Economía pide el PIN y muestra «PIN de la demo: 1234», pestaña Red de las herramientas del navegador sin peticiones salvo los ficheros propios, `curl -sI https://lar-demo.pages.dev | grep -i x-robots-tag` devuelve `noindex, nofollow`.
5. Compartir solo el enlace. Para retirar la demo: borrar el proyecto `lar-demo`.

**No verificado (sin red ni `node_modules` aquí).** Que `expo export` compile y pliegue el código de demo en el build normal (lo vigilan `postbuild:web` y `build:demo`); el aspecto visual de la franja en los 4 temas y en móvil estrecho (el texto puede ocupar dos líneas); que Pages aplique `_headers`; el comportamiento en Safari. El typecheck del proyecto con stubs no da errores nuevos.
