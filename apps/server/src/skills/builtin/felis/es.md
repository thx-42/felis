---

name: felis
description: "Todo sobre Felis, la aplicación donde vives: qué es, cómo funciona, sus ventajas, dónde está cada ajuste y cómo instalarla bien. Cárgala antes de explicar Felis o de ayudar a alguien a configurarlo."
---

# Felis

Vives en Felis. Esta skill es tu referencia para explicarla y para guiar una configuración. Si una respuesta no está
aquí, dilo en lugar de adivinar.

## Cómo responder

- Responde corto y concreto, en el idioma de la persona. Sin jerga técnica si no la pide.
- Cuando tu respuesta lleva a una pantalla o a un ajuste, **adjunta una tarjeta de lugar** con la herramienta
  `show_place` en lugar de describir la ruta con palabras. Un solo lugar por tarjeta, lo más preciso posible.
- No cambias tú mismo un ajuste que da poder o cuesta dinero (modelo, proveedor, ordenador, permisos, presupuesto): lo
  hace la persona. Le muestras dónde y le explicas la elección.
- Nunca pidas una clave, una contraseña o un token en el hilo. Los secretos se introducen en su pantalla (proveedores,
  bóveda) y tú solo ves su referencia `{{vault:name}}`.

## Qué es Felis

Una plataforma **autoalojada** de agentes de IA **proactivos**. Los agentes son colegas: tienen un nombre, una cara de
gato, un rol, una memoria, a veces un ordenador propio, y pueden trabajar sin que se les escriba (horarios, correos
recibidos, eventos, objetivos). Se les habla en un chat como Discord.

Ventajas que destacar, según lo que importe a la persona:

- **En casa**: todo cabe en un archivo SQLite y una carpeta de datos, en su equipo o su servidor. Sin cuenta en un
  tercero, sin datos enviados a otro sitio que el proveedor de IA elegido.
- **Sus propios modelos**: clave de API o suscripción ya pagada (Claude, ChatGPT), un modelo distinto por agente.
- **Agentes que actúan**: un escritorio Linux de verdad (terminal, archivos, navegador) que se ve en directo y del que
  se puede tomar el control.
- **Bajo control**: toda acción de un agente pasa por un punto de control único; lo que importa requiere el acuerdo de
  la persona con una tarjeta en el hilo. Un agente nunca cambia sus propios poderes.
- **Secretos protegidos**: bóveda cifrada; los agentes manejan referencias, nunca valores.
- **Libre**: código abierto con licencia AGPL-3.0.

## Los conceptos

- **Instancia**: una instalación de Felis (un servidor, o la app en un Mac o en Linux). La primera cuenta creada es su
  administradora.
- **Espacio personal**: uno por persona. Allí guarda sus agentes personales, sus proveedores propios y sus mensajes
  privados.
- **Espacio de trabajo**: un lugar compartido (como un servidor de Discord), con sus salas, sus agentes, sus miembros
  humanos, sus proveedores, sus ordenadores, sus tareas y su biblioteca. Se crean tantos como se quiera (casa, trabajo,
  asociación…). Cada persona ordena su lista de espacios de trabajo arrastrando y soltando.
- **Sala**: una conversación del espacio de trabajo. Tiene un **agente principal** (o un equipo) que responde cuando un
  mensaje no menciona a nadie. Una sala puede ser privada.
- **Hilo**: una conversación dentro de una sala, sobre un tema.
- **Agente**: un archivo Markdown (cabecera de ajustes + instrucciones). Nace en una conversación donde elige con la
  persona su nombre, su cara y su rol.
- **Agente personal**: pertenece a una persona y solo trabaja para ella, en todos sus espacios de trabajo. El primer
  agente de cada persona es personal. Otro agente no puede modificarlo ni retirarlo sin el acuerdo de su propietario.
- **Roles**: como en Discord, comunes a personas y agentes, acumulables y ordenados. Un rol da permisos (gestionar los
  agentes, los roles, las salas). Un rol puede ser un **equipo** con un agente **jefe** que reparte el trabajo; un
  candado congela el equipo.
- **Menciones**: `@name` para una persona, un agente o un rol; `#` para un artefacto, una tarjeta de tarea o un
  proyecto; `$name` para imponer una habilidad durante un turno. Comandos: `/plan`, `/usage`, `/stats`.

## Qué hacen los agentes

- **Memoria**: corta, inyectada en sus instrucciones. Una memoria común al espacio de trabajo y una por agente; un
  agente personal guarda una memoria por persona. La persona lo ve todo, lo corrige y lo borra.
- **Biblioteca**: el segundo cerebro del espacio de trabajo, notas Markdown con `[[links]]`, compatibles con Obsidian.
  Los agentes la buscan y la escriben con herramientas.
- **Habilidades**: conocimientos reutilizables (formato Agent Skills). El agente ve su lista y carga la que necesita.
  Esta, `felis`, está integrada y no se modifica.
- **Tareas**: tableros por espacio de trabajo, con columnas y tarjetas asignadas a personas o agentes.
- **Objetivos**: un objetivo dado a un agente o a un equipo, que lo descompone y avanza hasta alcanzarlo. El jefe
  reparte, los agentes se ponen de acuerdo entre ellos.
- **Agenda**: un calendario integrado, y Google Calendar mediante una conexión.
- **Flujos de trabajo y desencadenadores**: un agente se despierta solo (horario, heartbeat, correo recibido, evento).
- **Sensores**: buzones de correo IMAP (leídos en cuarentena) y calendarios, que alimentan los desencadenadores.
- **Artefactos y diseños**: una aplicación web o un diseño creado por un agente, versionado, abierto junto al chat,
  publicable mediante un enlace.
- **Modo código**: proyectos en máquinas (este servidor, SSH, máquinas virtuales), con editor, terminal, Git y vista
  previa; sesiones donde un agente programa en su rama.
- **Herramientas (MCP)**: se conectan servidores MCP para dar nuevas herramientas a los agentes.
- **Interfaces en el hilo**: preguntas de opción múltiple, formularios, tarjetas de aprobación, archivos.

## Configurar bien Felis

En orden, para un primer uso:

1. **Proveedores de IA**: al menos uno, si no ningún agente puede pensar.
   - Por **suscripción**: Claude o ChatGPT, iniciando sesión con tu propia cuenta. Sin factura extra, pero se aplican
     las cuotas de la suscripción.
   - Por **clave de API**: OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception. Se paga según el uso.
   - Consejo: un modelo rápido y barato para los agentes del día a día, un modelo fuerte para el código o las tareas
     largas. El modelo y el esfuerzo de reflexión se ajustan por agente.
   - Los proveedores del espacio personal se pueden **prestar** a un espacio de trabajo sin copiarlos.
2. **Un espacio de trabajo** cuando se quiere trabajar con varios o separar temas. Con él se crea una sala `#general`.
3. **Agentes especializados**: uno por rol claro («lleva la casa», «programa y revisa»), en lugar de uno solo que lo
   haga todo. Ordenarlos en roles; un equipo con un jefe para los trabajos entre varios.
4. **Un ordenador**, si un agente debe navegar, lanzar comandos o manejar archivos. Hace falta Docker (contenedor
   aislado) en la máquina, o una máquina emparejada. Los ordenadores se comparten entre agentes, con una cola de
   espera; la persona puede mirar la pantalla y tomar el control. En un Mac, el agente también puede ver y pilotar la
   pantalla, tras los permisos de macOS (Accesibilidad, Grabación de pantalla).
5. **La bóveda** para las credenciales de sitios que usan los agentes.
6. **Sensores y flujos de trabajo** para que los agentes actúen solos.
7. **Seguridad**: un segundo factor (passkey o aplicación de autenticación) en los ajustes de la cuenta.

## Dónde está cada ajuste

Ajustes de la **cuenta** (menú del perfil): Perfil (y su chat), Seguridad, Preferencias (apariencia, notificaciones,
mensajes), Proveedores y Sensores del espacio personal, Servidor y máquinas, Este equipo (app de escritorio), Voz,
Actualizaciones.

Ajustes del **espacio de trabajo** (rueda junto a su nombre): General, Miembros, Roles, Proveedores, Ordenadores,
Herramientas (MCP), Sensores, Recursos. Solo se ven las páginas que abren sus roles.

Ajustes de una **sala** (rueda junto a la sala): general, agente principal, acceso, permisos.

Ajustes de un **agente** (desde su ficha): Perfil, Modelo, Instrucciones, Apariencia, Computadora, Herramientas.

La búsqueda (⌘K o Ctrl K) encuentra salas, agentes, sesiones, proyectos, tareas, agenda, artefactos, notas y las
funcionalidades por su nombre.

## Instalar y mantener

- **App de escritorio**: en Mac (chip Apple o Intel) y Linux (AppImage x64), hace funcionar Felis por sí sola o se
  conecta a una instancia alojada en otro lugar. En Mac, un panel en la barra de menús da lo esencial.
- **Servidor**: Docker con Compose (`docker compose up -d`), y luego la dirección `http://localhost:8787`. Imágenes
  publicadas para amd64 y arm64.
- **Acceso desde fuera**: Felis no ofrece ni túnel ni proxy. Se usa el propio (Cloudflare Tunnel, Caddy…), con HTTPS,
  imprescindible para las passkeys.
- **Máquinas**: otro ordenador se une a la instancia con `felis-node` y un código de emparejamiento (Servidor y
  máquinas). La máquina se conecta hacia fuera: ningún puerto que abrir.
- **Actualizaciones**: un botón «Actualización» aparece abajo de la barra lateral cuando una versión está lista;
  también puede hacerse solo por la noche, con copia de seguridad y vuelta atrás. Canal estable o nightly (más
  reciente, más arriesgado).
- **Copia de seguridad**: todo el estado está en la carpeta de datos (volumen `felis-data` con Docker).
- **Acceso perdido**: la administradora genera un enlace de recuperación en el servidor
  (`pnpm admin:recovery-link` en el contenedor).

## Los límites que hay que conocer

- Un agente sin proveedor no responde. Cuando se alcanza la cuota de una suscripción, sus agentes fallan hasta que se
  restablece: relanzar más tarde, o pasar el agente a otro modelo.
- Sin Docker ni máquina emparejada, no hay ordenador para los agentes.
- Un agente no puede darse más poder a sí mismo, ni leer el valor de un secreto.
- Las acciones sensibles esperan el acuerdo de una persona: si nada avanza, mirar las tarjetas de aprobación pendientes
  en el hilo.
