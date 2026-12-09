# Memoria del proyecto Lar

Cómo nació, qué se decidió y qué se aprendió. Sin datos personales.

## Origen

Empezó como **«Luces NFC»**: pegatinas que, al acercar el móvil, encendían o apagaban luces de SmartLife (Tuya) a través de un pequeño servidor. La familia pidió más: ver el tiempo, las tareas de los niños, la compra y las citas en un solo sitio. Así pasó de una utilidad a un **panel de la casa** con nombre nuevo: **Lar** (el hogar).

## Cronología resumida

| Etapa | Qué se hizo |
| --- | --- |
| v1 | Servidor mínimo y app con pegatinas NFC y luces |
| v2.0–2.2 | Panel, tareas, compra y agenda; pegatinas con identificador opaco; salida y puesta del sol |
| v2.4 | Estrellas y premios, ficha de emergencia, bloqueo de claves de un móvil perdido, copias, cole, rutinas, comidas, modo vacaciones |
| Diseño | Cuatro temas, tres idiomas, iconos con nombre, diseño para tableta y marco de pared, logo definitivo |
| v2.5 | Economía familiar privada (PIN siempre, solo adultos, acceso por la hucha rosa) |
| Auditorías | Revisiones de seguridad independientes y parches (límites, autorización, idempotencia, privacidad) |
| Publicación | Servidor en Cloudflare, APK de Android compilado en la nube, versión web para iPad, modo demo y este repositorio |

## Decisiones importantes y por qué

1. **El servidor guarda las claves de Tuya, no el móvil.** Si se pierde un móvil, no se pierde la casa.
2. **Una clave por persona.** Se puede bloquear la de un móvil perdido sin cambiar las demás.
3. **Economía separada y a prueba de curiosos.** PIN siempre, sin vista previa, lista cerrada de usuarios y fallo cerrado. Fuera de las copias generales.
4. **Cloudflare Workers + KV.** Gratis, sin servidores que mantener y suficiente para una familia. A cambio, no hay transacciones: el diseño lo compensa con claves deterministas.
5. **Web además de app.** Un iPad moderno no se puede instalar sin cuenta de desarrollador de Apple, así que la web instalable es el camino sin coste. Un iPad 2 (iOS 9) no es compatible.
6. **Datos mínimos sobre menores.** Ningún dato de niños en correos más allá de nombre de pila y asignaturas, y la ficha de emergencia solo comparte lo que se marca.
7. **Modo demo aparte.** Enseñar la app a otras personas **nunca** implica darles el servidor: la demo no se conecta a nada.

## Lecciones aprendidas

- **Compilar en la nube falla por cosas pequeñas.** El bloque `locales` de `app.json` hizo fallar la comprobación de Android (`ExtraTranslation`) y se quitó.
- **La seguridad se diseña, no se añade.** Muchas decisiones (fallar cerrado, claves por persona, ids opacos) se tomaron antes de escribir la pantalla.
- **Probar contra el servidor simulado** ahorró horas: hay baterías de pruebas del Worker, también con zonas horarias distintas.
- **No pegar secretos en chats ni en archivos.** Las claves se escriben a mano en el panel del servidor o en el dispositivo.
- **Revisar lo que se publica.** Un escáner de secretos antes de cada subida evita sustos.
- **Las pruebas en un dispositivo real mandan.** Lo compilado y revisado en papel no sustituye a usar la app en casa unos días.

## Pendientes

- Bloqueo de capturas de pantalla en Economía (Android).
- Clave limitada para invitados que prueben la app contra un servidor propio.
- Cuenta de desarrollador de Apple para una app nativa de iOS (hoy se usa la web).
- Sincronización con Google Calendar.
- Rol de administrador y política por persona.
- Copia externa automática (hoy las copias están en la misma cuenta).
- Renovar la prueba de las APIs de Tuya antes de que caduque.
- Lista de comprobación manual en dispositivos reales.

## Créditos

Idea, uso y pruebas: la familia. Desarrollo: construido con ayuda de Claude (Anthropic) como asistente de ingeniería, con revisiones de seguridad por separado.
