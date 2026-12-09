# Cómo contribuir

Gracias por querer mejorar Lar. Reglas sencillas:

1. **Nada de secretos ni datos reales.** Ni en el código, ni en capturas, ni en incidencias, ni en mensajes de commit. Usa datos inventados.
2. Antes de subir cambios: `node scripts/escanear-secretos.mjs` y `npm run typecheck`.
3. Textos nuevos en **los tres idiomas** (`es`, `en`, `fr`), sin faltas de ortografía.
4. Colores solo desde `src/tokens.ts`; comprueba el contraste con `node scripts/contraste.mjs`.
5. En el servidor, cada ruta nueva debe: exigir identificación, tener límite de peticiones, validar entradas con topes y llevar pruebas.
6. Cambios de seguridad o de datos de menores: explícalos en la descripción del cambio.
7. Un cambio, una finalidad: es más fácil de revisar.
