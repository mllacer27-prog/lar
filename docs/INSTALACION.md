# Instalación

Necesitas un ordenador con [Node.js](https://nodejs.org) (LTS), una cuenta gratuita de [Cloudflare](https://dash.cloudflare.com), una de [Expo](https://expo.dev) y una cuenta de desarrollador de [Tuya](https://iot.tuya.com) (gratuita; algunas APIs son de prueba y caducan, así que conviene anotar la fecha y renovarla).

## 1. Tuya

1. Crea un proyecto en la nube (sector *Smart Home*) en el **mismo centro de datos** que tu cuenta de SmartLife.
2. Suscribe las APIs *Authorization Token Management*, *Smart Home Scene Linkage* e *IoT Core*.
3. Vincula tu cuenta de SmartLife escaneando el QR y anota el **UID**.
4. Apunta el *Client ID* y el *Client Secret*. **No los pegues en ningún chat ni los subas a git.**

## 2. Servidor (Cloudflare Worker)

```bash
cd worker
cp wrangler.toml.example wrangler.toml     # edita el id de tu espacio KV
npx wrangler login
npx wrangler kv namespace create TASKS     # copia el id al wrangler.toml
npx wrangler deploy
```

Después, en el panel de Cloudflare → tu Worker → **Settings → Variables and Secrets** (los secretos se escriben a mano en el panel):

| Nombre | Tipo | Para qué |
| --- | --- | --- |
| `APP_API_KEYS` | Secreto | `usuario:clave,usuario2:clave2` (una clave larga por persona) |
| `TUYA_CLIENT_ID` | Variable | De Tuya |
| `TUYA_CLIENT_SECRET` | Secreto | De Tuya |
| `TUYA_UID` | Secreto | De Tuya |
| `TUYA_REGION` | Variable | `eu` (por defecto) o `eu-w` |
| `MONEY_USERS` | Variable | Usuarios con acceso a Economía, separados por comas. Vacía = nadie |
| `WEB_ORIGINS` | Variable | Dirección exacta de tu web, p. ej. `https://tu-panel.pages.dev` |
| `WEATHER_LAT`, `WEATHER_LON`, `WEATHER_PLACE` | Variable | Tu ubicación para el tiempo |
| `MAIL_*`, `NOTIFY_EMAILS` | Variable/Secreto | Opcionales: avisos por correo |

Comprueba `https://TU-WORKER.workers.dev/health`: debe responder `{"ok":true}`.

## 3. App Android

```bash
npm install
npx expo install --fix
npm run typecheck
npx eas-cli login
npx eas-cli build -p android --profile preview
```

Abre el enlace del APK en el móvil, instálalo y en **Ajustes → Servidor** escribe la dirección y tu clave **tú mismo**.

Si cambias `owner`/`projectId` en `app.json`, usa los tuyos: los del repositorio son marcadores.

## 4. Versión web (iPad y navegador)

```bash
npm run build:web
npx wrangler pages project create tu-panel --production-branch main
npx wrangler pages deploy dist --project-name tu-panel --branch main
```

En Safari: **Compartir → Añadir a pantalla de inicio** para abrirla a pantalla completa. Pon la dirección de esa web en `WEB_ORIGINS`.

## 5. Modo demo (para enseñar la app)

Mira [MODO-DEMO.md](MODO-DEMO.md).
