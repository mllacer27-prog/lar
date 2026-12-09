# Arquitectura

```
 Móvil Android (app)  ──┐
 iPad / navegador (web) ─┼──HTTPS + cabecera x-api-key──►  Cloudflare Worker  ──► API de Tuya (luces, escenas)
 Marco de pared (web)  ──┘                                   │  ▲
                                                             ▼  │ cron (avisos, copias)
                                                          KV «TASKS»  ──► Correo (proveedor SMTP/API)
```

## Piezas

**App (`App.tsx`, `src/`).** Expo SDK 54 y React Native 0.81. Una sola base de código para Android y web (react-native-web). Lo que cambia entre plataformas va en archivos `.web.ts` junto al original (`secureStorage`, `nfc`, `keepAwake`, `shareText`, `alert`, `wallframe`).

- `src/api.ts`: cliente HTTP único (`call`), con tiempo máximo, mensajes de error traducidos y reintentos controlados.
- `src/data.tsx` y `src/hooks.ts`: estado y carga de datos.
- `src/screens/`: una pantalla por función. `src/money/`: la sección de Economía, con su PIN y su propio acceso.
- `src/tokens.ts` y `src/themes.ts`: los temas son datos tipados; los componentes no llevan colores escritos a mano.
- `src/i18n/`: textos en `es`, `en` y `fr`, con claves tipadas (un texto sin traducir no compila).

**Servidor (`worker/index.mjs`).** Un único módulo de Cloudflare Worker, sin dependencias. Hace de intermediario con Tuya para que las claves de Tuya **no viajen en el móvil**, guarda los datos de la casa en KV y ejecuta tareas programadas (avisos del cole y de citas, resumen del domingo, copia semanal, archivado de economía).

- Las rutas se declaran en una tabla (`ROUTES`) y todas pasan primero por identificación, límite de intentos y límite por persona.
- KV no tiene transacciones: el diseño usa **una clave por elemento**, claves deterministas para evitar duplicados y relectura tras escribir cuando hace falta.
- Contrato de la API: `worker/API-v2.4.md` y `worker/API-v2.5-money.md`.

**Almacén KV.** Un único espacio de nombres (`TASKS`). Claves por prefijo (`item:`, `led:`, `school:`, `meals:`, `money:`…). Ver las notas de diseño del servidor.

**Cron.** Dos disparadores: martes por la tarde (compra) y cada noche (avisos). La copia semanal y el archivado de economía cuelgan del segundo.

## Flujo de una pegatina NFC

1. La app pide al servidor crear una pegatina y recibe un **identificador opaco**.
2. Se graba en la etiqueta un enlace con ese identificador (no con ids de dispositivos).
3. Al acercar el móvil, se abre Lar, que pide al servidor ejecutar la orden **con la clave de esa persona**. Copiar la etiqueta sin la clave no sirve.
4. En «Pegatinas → Creadas» se puede revocar cualquiera al instante.

## Despliegue

| Qué | Dónde |
| --- | --- |
| Servidor | Cloudflare Workers (plan gratuito) |
| Web | Cloudflare Pages (proyecto estático) |
| App Android | APK compilado en la nube de Expo (EAS Build) |
| Modo demo | Segundo proyecto de Pages, con datos simulados |

## Decisiones que conviene conocer

- **Un solo servidor por casa**, sin cuentas ni registro: cada persona tiene su propia clave en una lista que solo vive en el servidor.
- **Sin base de datos relacional**: KV basta para el tamaño de una familia y es gratis.
- **Web con almacén sin cifrar**: el navegador no ofrece almacén seguro; se avisa al usuario y se desaconseja en equipos compartidos.
- **CORS con lista cerrada** (`WEB_ORIGINS`): solo la web propia puede llamar al servidor desde un navegador.
