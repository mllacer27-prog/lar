# Funciones de Lar

## Pestañas principales

- **Panel**: tarjetas con el tiempo y la salida y puesta del sol, la calidad del aire, el termostato, las luces encendidas, las tareas pendientes, la próxima cita y el reloj.
- **Luces**: encender, apagar o alternar cada dispositivo, con indicador de si está conectado.
- **Tareas**: tareas de la semana por persona. Al terminarlas, los peques ganan **estrellas** que se canjean por premios; un adulto aprueba.
- **Agenda**: calendario mensual con las citas de toda la familia.
- **Compra**: lista compartida (la compra del martes) que cualquiera puede ampliar.
- **Más**: acceso a todo lo demás.

## Dentro de «Más»

- **Cole**: horario, rutinas diarias (qué llevar cada día) y cuenta atrás de las vacaciones. Opcionalmente avisa por correo de los recordatorios del colegio.
- **Comidas**: plan semanal y lista de la compra asociada.
- **Pegatinas NFC**: grabar etiquetas que, al acercar el móvil, ejecutan una orden o una escena (por ejemplo «apagar todo» al salir). Cada pegatina lleva un identificador opaco y se puede **revocar** al instante.
- **Ficha de emergencia**: datos de salud y contactos para quien cuide de los niños, con enlace de invitado opcional y desactivado por defecto.
- **Seguridad y copias**: bloquear la clave de un móvil perdido, exportar y restaurar copias.
- **Novedades** y **Ajustes** (idioma, aspecto, servidor, marco de pared).

## Economía (solo adultos)

Sección privada: movimientos, categorías, gastos fijos y suscripciones, metas de ahorro, resumen y evolución mensual, y exportación a CSV.

- Se entra **siempre con PIN** y solo desde un acceso discreto: una **hucha rosa**, sin vista previa de importes.
- El servidor decide quién puede entrar (lista de usuarios permitidos). Si una persona no tiene permiso, la hucha ni aparece.
- Los datos de economía **no entran en las copias de seguridad generales**.

## Aspecto y accesibilidad

- Cuatro temas: **Industrial**, **Hogar alegre** (con dibujos del tiempo), **Pro** y **Lectura fácil** (letra grande, mucho contraste, apta para dislexia).
- Modo claro, oscuro o automático. Contraste medido con `scripts/contraste.mjs`.
- Todos los botones llevan **icono y nombre**.
- Diseño para móvil, tableta y **iPad en horizontal**.

## Marco de pared

En una tableta fija, el ajuste «Mantener la pantalla encendida» evita que se apague mientras la app está abierta (Wake Lock en web, `expo-keep-awake` en Android). Conviene dejarla enchufada.

## Qué cambia entre Android y web

| Función | Android | Web (iPad/navegador) |
| --- | --- | --- |
| Panel, luces, tareas, agenda, compra, cole, economía | Sí | Sí |
| Grabar pegatinas NFC | Sí | No (se pueden ejecutar escenas) |
| Almacén seguro de claves | Sí (cifrado del sistema) | No: se guarda en el navegador; evitar equipos ajenos |
| Pantalla siempre encendida | Sí | Sí, si el navegador lo permite |
