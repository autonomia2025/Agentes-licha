# Plan por fases

Agente de ventas y atención para una tienda Shopify que vende por dropshipping. Una sola tienda, sin llamadas y separado de otros proyectos.

> El repositorio es público: aquí no van el nombre del cliente, claves ni datos de compradores.

## Dónde estamos

| Pieza | Estado |
| --- | --- |
| Panel y chat de demostración | Hecho y rediseñado, con datos ficticios |
| Reglas: descuentos, permisos, mensajes, reembolsos | Hecho y probado |
| Motor de seguimientos: 11 acciones, horario, topes y freno | Hecho y probado, con mensajes simulados |
| Recuperar carritos: siempre, con el tiempo y el texto que ponga el dueño | Hecho y probado, con mensajes simulados |
| Agente de ventas chilena: retoma la compra, manda enlaces, entiende qué frena | Hecho y probado, con respuestas simuladas |
| Cálculo de ventas extra | Hecho y probado, sin datos reales |
| Base de datos, ingreso con clave y permisos | Hecho y probado en local, con personas inventadas |
| Tienda simulada, etapas de cada cliente y atrasos | Hecho y probado con 100 recorridos inventados |
| Entrada de avisos de Shopify, con firma | Hecha y probada con avisos simulados; falta la tienda real |
| Agente que conversa, con aprobaciones y paso a una persona | Hecho y probado, con respuestas simuladas |
| Ficha de la tienda: nombre, colores, productos y textos | Hecha y probada; la real es privada y no está en el repositorio |
| Conexiones reales: Shopify, IA, correo, WhatsApp y chat en la tienda | Construidas y probadas con servicios de mentira. **Ninguna cuenta real conectada** |
| Instalación desde el navegador, traer la tienda y comparar | Hecho y probado con una tienda de mentira |

## Principios

1. **Primero mirar, después actuar.** Nada real se envía hasta que los datos calcen con Shopify.
2. **La IA propone, las reglas deciden.** Dinero, pedidos y mensajes pasan por `lib/politicas.ts`.
3. **Una fase termina cuando se cumple su prueba**, no cuando el código está escrito.
4. **Todo se puede apagar** con un botón, y queda registro de cada acción y su motivo.
5. **Lo que no está definido no se inventa:** lo responde una persona.

## Cómo se ordena

Primero se construye todo con servicios simulados. Las cuentas y claves del dueño se conectan al final (ver [ACCESOS.md](ACCESOS.md)). Cada servicio entra por una "puerta" (`lib/conexiones.ts`), así que conectar el real no obliga a rehacer el resto.

# Parte A. Construir, sin claves

## Fase 1. Acciones y seguimientos

- Pago fallido, checkout y carrito abandonado, recompra, reposición de stock, reseña y clientas que no vuelven.
- Pedido confirmado, en viaje, entrega fallida y primeros días de uso.
- Enviar ahora, aprobar, tomar el caso y pausar.

**Termina cuando:** las pruebas demuestran que nunca escribe de noche, repetido, a quien pidió que no, ni a quien reclamó. **Hecho.**

Cómo se recupera un carrito:

- A quien deja el checkout o el carrito botado, y sabemos quién es, **se le escribe siempre**. No se apaga por separado: solo con "Recuperar carritos" o pausando el agente. El dueño decide el tiempo y el texto en Acciones, "Tiempos y mensajes". Parte en 2 y 24 horas, y se puede dejar entre 1 y 4 mensajes.
- El primer mensaje no espera turno detrás de otras ventas ni cuenta para el tope semanal.
- Se detiene si compra, responde, reclama o pide no recibir más. A quien rechazó los correos o se dio de baja no se le escribe nunca.
- El mensaje lleva el enlace a su propia compra. Si contesta, el agente ya sabe qué dejó y sigue desde ahí. Si le ofreció una rebaja, el enlace nuevo la incluye.
- Cuando el transportista marca la entrega se avisa que llegó, y a los 2 días se pregunta cómo le fue.

## Fase 2. Base de datos e ingreso

- Tablas de clientas, carritos, pedidos, mensajes y registro de acciones.
- Ingreso con clave y permisos por persona.
- Los seguimientos se guardan y siguen solos con una tarea programada.

**Termina cuando:** todo funciona en una base local y nadie entra sin permiso. **Hecho.** La tarea programada ya existe, pero correrá sola recién cuando el panel esté publicado (fase 6).

## Fase 3. Shopify simulado

- Una tienda de mentira que envía los mismos eventos: carritos, checkouts, pagos, pedidos y despachos.
- Clasificar a cada clienta en su etapa y alertar al dueño por atrasos.

**Termina cuando:** 100 recorridos simulados, con eventos repetidos y desordenados, terminan en la etapa correcta. **Hecho.**

Lo que aprendimos y hay que recordar:

- Shopify no avisa de un pago rechazado si aún no existe el pedido. Esa persona se ve como "checkout sin pagar". "Pago sin completar" se usa para pedidos hechos y no pagados, como una transferencia.
- Los carritos llegan sin nombre ni contacto. Solo se sabrá quién es si deja sus datos en el chat (fase 4) o en el checkout.
- La aduana se deduce del texto que manda el transportista. Hay que comprobarlo con envíos reales en la fase 6.
- Los campos se compararon con la documentación oficial de Shopify. Falta confirmarlos con avisos reales en la fase 6.
- El permiso de WhatsApp es distinto al de SMS. Se activa en la configuración del checkout y Shopify lo guarda solo cuando la persona termina la compra. Por eso, a quien abandona por primera vez se le escribe por correo; por WhatsApp, a quien ya había aceptado o acepte en el chat.
- Los avisos de compra no traen los permisos: llegan en avisos aparte.
- Al conectar la tienda real se parte con una base limpia, sin personas inventadas.

## Fase 4. Agente que conversa

- Catálogo, políticas, verificación de identidad y paso a una persona.
- Batería de conversaciones: preguntas comunes, reclamos e intentos de engaño.

**Termina cuando:** la batería pasa completa con respuestas simuladas. **Hecho.** Se repite con la IA real en la fase 6.

Cómo quedó:

- El agente propone y las reglas deciden. Antes de salir, cada respuesta se revisa: precios, plazos y promesas sin respaldo no se envían.
- Un pedido se muestra solo si calzan el número y el correo. Tras 5 intentos fallidos con un correo, ese correo se bloquea por 24 horas.
- Cancelar, cambiar una dirección o devolver exige que el cliente confirme y que una persona apruebe.
- Habla como una chilena cercana y se presenta con su nombre. No anuncia que es una inteligencia artificial, pero si se lo preguntan dice la verdad. No inventa una vida propia ("yo la uso").
- Vende con método: entiende la necesidad, recomienda una cosa, averigua qué frena la compra, ofrece un solo complemento y manda el enlace. "Por qué no compran" junta esos motivos en Mejoras.
- "¿Cuándo llega mi pedido?": en la web pide número y correo; por WhatsApp reconoce el número desde el que compró.
- Si no sabe algo, te pregunta. Tu respuesta puede quedar guardada para la próxima vez.
- Si una persona toma la conversación, el agente se calla hasta que se la devuelvan.

Falta para la fase 6:

- Todo lo que quedó anotado aquí ya se construyó en la fase 6. Avisar al proveedor sigue siendo manual.

## Fase 5. Panel final

- El panel con los productos, colores y textos de la tienda.
- Revisión en celular y con el dueño.

**Termina cuando:** el dueño lo usa sin ayuda y aprueba textos y tono. **Construido; falta que el dueño lo pruebe y lo apruebe.**

Cómo quedó:

- Todo lo propio de la tienda vive en una ficha privada, en la base de datos. El código trae solo una tienda inventada.
- El dueño completa desde el panel lo que falta (garantía, pagos, boleta) y el agente lo usa enseguida.
- Con la tienda real no se muestran resultados inventados: Inicio dice qué necesita una decisión y qué falta para encenderlo.
- Sin el costo de un producto, el agente no ofrece descuentos en él.
- La vendedora se llama Sofía. Se puede cambiar en Agente, "Cómo habla".
- En "Cómo habla", el dueño escribe con sus palabras cómo quiere que Sofía responda. Eso manda sobre el tono y la manera de vender, pero no sobre los límites, los datos de la tienda ni la verdad si preguntan si es una IA. Falta verlo con la IA real.
- Cada texto que guarda el dueño se manda solo a aprobar a Meta por Kapso, y su estado se ve junto al mensaje. Mientras tanto se usa el texto original, si ya está aprobado. Los correos no lo necesitan.
- Diseño: un solo color fuerte para la acción principal, estados en pastillas suaves y la misma escala de espacios en todas las pantallas.
- Movimiento: un solo sistema para todo (`componentes/movimiento.tsx` y "Movimiento" en `app/globals.css`). Se apaga solo si la persona pidió menos movimiento en su equipo.
- De salud no aconseja: una duda va al equipo y una reacción pasa a una persona.
- "Mejoras" parte con lo que conviene corregir en la tienda publicada. Los cambios los hace el dueño en Shopify.

Prueba con el dueño (sin ayudarle): responder una duda, aprobar una devolución, completar la garantía, cambiar el tono, escribir una instrucción, leer los mensajes en "Acciones" y conversar con el agente.

# Parte B. Conectar y encender

## Fase 6. Cuentas del dueño

- Conectar una por una: base de datos, hosting, Shopify, correo, IA y WhatsApp.
- Comparar los datos con Shopify, sin enviar nada.

**Termina cuando:** 20 pedidos y 10 checkouts al azar son idénticos en ambos lados, y la batería de conversaciones pasa con la IA real. **Construido; falta conectar las cuentas del dueño** (pasos en [ACCESOS.md](ACCESOS.md)).

Cómo quedó:

- Poner una clave no enciende nada. Con Shopify conectado el sistema solo mira. Cada salida (IA, chat, correo, WhatsApp y cambios en Shopify) la enciende el dueño en Agente, Conexiones, y solo si acaba de responder bien.
- Encender un canal no dispara mensajes atrasados. Apagarlo lo corta en el momento.
- "Traer la tienda" importa productos, pedidos y checkouts. "Comparar" toma 20 pedidos y 10 checkouts al azar y dice qué es distinto.
- Precio, stock y costo vienen de Shopify. Si ahí falta el costo de un producto, no se rebaja.
- Una cancelación aprobada se hace en Shopify una sola vez, después de volver a mirar el pedido. Si se corta la conexión no se repite: la revisa una persona.
- Cambiar una dirección y devolver dinero se hacen a mano en Shopify, con un botón que avisa al cliente al terminar.
- Un descuento es un código de un solo uso, por 48 horas y para un producto, que va dentro del enlace para pagar.
- Sin IA encendida nadie finge: la conversación pasa a una persona.
- Con clientes reales, el nivel "avanzado" trabaja como "controlado" hasta la fase 7.

- Los textos de WhatsApp se mandan solos a aprobación de Meta cuando el dueño los cambia. Mientras uno está en revisión, no sale por WhatsApp.

Falta comprobar con cuentas reales:

- Que Meta apruebe los textos de WhatsApp, y el formato del botón con enlace.
- WhatsApp de punta a punta con un número real. El formato sigue la documentación pública de Kapso, revisada el 24 de diciembre de 2026, incluidos los clientes que ocultan su número.
- Qué modelo de IA usar: se elige con la batería, según aciertos y costo.
- Los textos de la aduana que manda el transportista.

## Fase 7. Encendido gradual

1. Solo mirar, una semana.
2. Avisos de envío, con aprobación del dueño.
3. Agente que conversa.
4. Recuperación de ventas, después de apagar otras apps que escriban por carritos abandonados.
5. Más autonomía, acción por acción.

**Se avanza al siguiente paso cuando:** pasan dos semanas sin mensajes repetidos ni equivocados.

## Decisiones pendientes

| Decisión | Se necesita en | Mientras tanto |
| --- | --- | --- |
| Garantía que se cumple | Fase 6 | El agente no la confirma ni la niega: te pregunta y responde lo que tú digas |
| Plazo de entrega que se comunica | Fase 5 | El publicado en la política de envío; el dueño debe confirmarlo |
| Escribir por correo a quien dejó su checkout sin haber respondido sobre publicidad | Fase 6 | Se le escribe, diciendo por qué y con un enlace para no recibir más. El dueño debe confirmarlo con quien lo asesore en lo legal |
| Por qué conviene cada producto y con qué combina | Fase 5 | El agente vende solo con lo publicado |
| Otra app que ya escriba por carritos abandonados | Fase 7 | Hay que apagarla antes, para no escribir doble |
| Costo de cada producto | Fase 6 | No se ofrece ningún descuento |
| Condiciones de las promociones publicadas | Fase 5 | El agente pregunta al equipo |
| Nombres cortos de los productos | Fase 5 | Provisorios en la ficha |
| Ingredientes y advertencias de cada producto | Fase 6 | El agente no responde dudas de salud |
| Plazos para avisar un atraso | Fase 5 | 2 días hábiles para despachar, 7 sin movimientos, 5 en aduana y 3 en reparto |
| Activar el permiso de WhatsApp y de correo en el checkout | Fase 6, mejor antes | Sin permiso de WhatsApp, el carrito se recupera solo por correo |
| Días de retracto y plazo de devolución | Fase 6 | Toda devolución la decide una persona |
| Formas de pago, cuotas y boleta | Fase 5 | El agente pregunta al equipo |
| Horario en que responde una persona | Fase 5 | El publicado en la tienda; el agente no promete una hora |
| Cuánto se guardan los chats anónimos | Fase 6 | 90 días |
| Plan de Shopify | Fase 6 | Eventos simulados |
| Proveedor y forma de seguimiento | Fase 6 | Eventos simulados |
| Feriados móviles del año | Fase 6 | Solo están los de fecha fija y el Viernes Santo de 2027 |
| Pedidos al mes | Fase 7 | Sin eso no se sabe cuánto tarda medir las ventas extra |
