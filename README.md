# Lar · el panel de la casa

**Demo en vivo:** https://lar-demo.pages.dev (datos de ejemplo, no se conecta a ningún servidor)

Lar es una app para toda la familia que reúne en un solo sitio lo que hace falta para llevar una casa: el tiempo, el termostato, las luces, las tareas de los peques, la agenda, la compra y las comidas, el cole, las pegatinas NFC y una sección privada de economía para los adultos.

Funciona en **Android** (app), en **iPad y navegador** (versión web instalable) y como **marco de pared** en una tableta fija. Está en español, inglés y francés, con cuatro temas visuales (industrial, hogar alegre, pro y lectura fácil, pensado también para dislexia).

> Proyecto familiar, hecho en casa y para casa. Se publica para que se pueda leer, aprender y mejorar. **No contiene claves, direcciones ni datos personales**; ver [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## Qué incluye

| Parte | Carpeta | Qué es |
| --- | --- | --- |
| App | `App.tsx`, `src/` | Expo SDK 54 / React Native 0.81, con soporte web (react-native-web) |
| Servidor | `worker/` | Cloudflare Worker de un solo archivo + almacén KV |
| Servidor alternativo | `backend/` | Versión mínima en Node para quien ya tenga un servidor propio |
| Documentación | `docs/` | Funciones, arquitectura, seguridad, instalación y memoria del proyecto |
| Utilidades | `scripts/` | Contraste de colores, escáner de secretos, compilación demo |

## Para empezar

1. Lee [docs/FUNCIONES.md](docs/FUNCIONES.md) para ver qué hace cada pantalla.
2. Sigue [docs/INSTALACION.md](docs/INSTALACION.md) para montar tu propio servidor y compilar la app.
3. Antes de tocar nada, lee [docs/SEGURIDAD.md](docs/SEGURIDAD.md) y [CONTRIBUIR.md](CONTRIBUIR.md).
4. Si quieres entender **por qué** está hecho así, está la [memoria del proyecto](docs/MEMORIA-DEL-PROYECTO.md).

## Probar sin instalar nada

El **modo demo** (ver [docs/MODO-DEMO.md](docs/MODO-DEMO.md)) es una versión web con datos de ejemplo que no se conecta a ningún servidor. Es la forma segura de enseñar la app a otras personas.

## Estado

Versión de la app 0.2.x · servidor v2.5. Probada en un móvil Android y en un iPad (web). Pendientes y siguientes pasos en la [memoria](docs/MEMORIA-DEL-PROYECTO.md#pendientes).

## Licencia

Sin licencia pública por ahora: todos los derechos reservados por el autor hasta que decida otra cosa. Si quieres reutilizar algo, abre una incidencia y lo hablamos.
