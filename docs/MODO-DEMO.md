# Modo demo

Una versión web de Lar con **datos de ejemplo** para enseñar la app a familiares y amigos **sin darles acceso a tu servidor, tus claves ni tus datos**.

## Qué hace

- Usa un **servidor simulado en memoria** (`src/demo/mockServer.ts`): panel, luces, tareas, agenda, compra, comidas, cole, pegatinas, ficha de emergencia, seguridad y economía.
- Las acciones funcionan (encender luces, marcar tareas, añadir a la compra…), pero **al recargar la página todo vuelve al estado inicial**.
- **No hace ninguna petición de red** a ningún servidor (hay un test que lo comprueba).
- Muestra una franja «Versión de prueba · datos de ejemplo». El PIN de Economía de la demo es **1234** y se indica en pantalla.
- La ficha de emergencia no permite crear enlaces de invitado en la demo.
- Los datos son inventados: nombres de pila, una ciudad y fechas relativas a «hoy».

## Cómo compilarla

```bash
npm install
node scripts/build-demo.mjs                      # salida en dist-demo/
node scripts/build-demo.mjs --feedback https://enlace-a-tu-formulario   # muestra «Dar mi opinión»
npm run test:demo                                # 1.900+ comprobaciones del simulador
```

El botón «Dar mi opinión» **solo aparece si indicas un enlace**. Usa un formulario público (no tu correo personal).

## Cómo publicarla

Como proyecto aparte de Cloudflare Pages, separado de la web real:

```bash
npx wrangler pages project create lar-demo --production-branch main
npx wrangler pages deploy dist-demo --project-name lar-demo --branch main
```

El script añade `noindex` y `robots.txt` para que los buscadores no la indexen.

## Garantías y límites

- La demo se activa solo con la variable de compilación `EXPO_PUBLIC_DEMO=1`. La web real se compila sin ella y `npm run build:web` falla si encuentra el simulador dentro (`scripts/check-demo-free.mjs`).
- La demo **no** necesita `WEB_ORIGINS` ni toca el servidor real.
- No sustituye a una prueba en casa: no hay luces reales, ni NFC, ni avisos.
