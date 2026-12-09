# Seguridad

Principio del proyecto: **que la app no sea un agujero en la red de casa**. Este documento explica el modelo y qué se puede publicar sin riesgo. El informe de la auditoría completa se conserva fuera del repositorio.

## Qué NO está (ni debe estar) en el repositorio

- Claves de acceso de las personas (`APP_API_KEYS`), claves de Tuya, claves de correo.
- Direcciones del servidor real, identificadores de cuenta o de espacios KV, correos, teléfonos.
- Datos de salud, de economía o de la familia.
- Copias de seguridad, registros del servidor, archivos `.env` o `.dev.vars`.

Todo eso vive como **secretos del servidor** (Cloudflare) o se escribe a mano en el dispositivo. Los archivos de ejemplo (`*.example`) llevan marcadores como `TU-CLAVE-AQUI`.

## Controles principales

| Área | Qué se hace |
| --- | --- |
| Identificación | Una clave por persona, comparada por huella SHA-256 y guardada solo como secreto del servidor (nunca en el código) |
| Fuerza bruta | Límite de fallos por IP y por clave, con esperas progresivas y `Retry-After` |
| Autorización | La economía solo la ven los usuarios de una lista cerrada; si falta la lista, **nadie** entra (falla cerrado) |
| PIN de economía | Siempre, derivado con PBKDF2 (60 000 iteraciones), comparación en tiempo constante y espera creciente tras fallos |
| Pegatinas NFC | Identificador opaco, clonar la etiqueta no basta, revocación inmediata |
| Móvil perdido | Se puede bloquear la clave de ese móvil desde otro; recibe el mismo 401 que una clave mala |
| Datos sensibles | Ficha de emergencia con lista blanca de campos; se rechazan números largos (DNI, pólizas, IBAN) |
| Correos | Sin datos de economía; contenido escapado para evitar inyección |
| Copias | La exportación **excluye** claves, pegatinas, bloqueos y economía de quien no tiene permiso |
| Web | CORS con lista cerrada de orígenes; cabeceras de seguridad (`nosniff`, `no-referrer`, CSP restrictiva) en todas las respuestas |
| Entradas | Validación estricta, topes de tamaño y de número de elementos, idempotencia por cuerpo |
| Invitados | Enlace de invitado **desactivado por defecto**; si se activa, solo muestra lo marcado como visible |

## Límites conocidos (se asumen y se documentan)

- Cualquier persona con clave puede bloquear la de otra (no hay rol de administrador).
- KV es de consistencia eventual: bloqueos y revocaciones tardan hasta un minuto en verse desde otro centro de datos.
- En la web las claves se guardan en el navegador sin cifrar; no usar en equipos de otras personas.
- Las copias automáticas están en la misma cuenta de Cloudflare: no sustituyen a una copia externa.
- La Economía no tiene aún bloqueo de capturas de pantalla en Android.

## Cómo publicar sin riesgo

1. Antes de cada subida, ejecuta `node scripts/escanear-secretos.mjs`. Debe terminar con «Sin hallazgos».
2. Mantén el repositorio **privado** mientras la familia lo use en producción. Si lo haces público, revisa antes el historial de git, no solo los archivos actuales.
3. Si una clave llegó a escribirse en algún archivo, **cámbiala** aunque borres el archivo después: el historial la conserva.
4. Activa en GitHub «Secret scanning» y «Push protection» (Ajustes → Seguridad del código).

## Cómo avisar de un fallo

Abre una incidencia **sin detalles explotables** o escribe al autor por un canal privado. No publiques claves ni capturas con datos reales.
