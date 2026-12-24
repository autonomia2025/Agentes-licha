# Plan por fases

Agente de ventas y atención para una tienda Shopify que vende por dropshipping. Una sola tienda, sin llamadas y separado de otros proyectos.

> El repositorio es público: aquí no van el nombre del cliente, claves ni datos de compradores.

## Dónde estamos

| Pieza | Estado |
| --- | --- |
| Panel y chat de demostración | Hecho, con datos ficticios |
| Reglas: descuentos, permisos, mensajes, reembolsos | Hecho y probado, sin uso real |
| Cálculo de ventas extra | Hecho y probado, sin datos reales |
| Maqueta del recorrido de clientas | Solo visual |
| Shopify, base de datos, ingreso con clave, IA, mensajes | No existe todavía |

## Principios

1. **Primero mirar, después actuar.** Nada se envía hasta que los datos calcen con Shopify.
2. **La IA propone, las reglas deciden.** Dinero, pedidos y mensajes pasan por `lib/politicas.ts`.
3. **Una fase termina cuando se cumple su prueba**, no cuando el código está escrito.
4. **Todo se puede apagar** con un botón, y queda registro de cada acción y su motivo.
5. **Lo que no está definido no se inventa:** lo responde una persona.

## Fase 0. Accesos y definiciones

- Poner el repositorio en privado.
- El dueño crea la app desde su propia cuenta de Shopify y autoriza permisos de lectura.
- Confirmar plan de Shopify, proveedor, pedidos al mes y apps que ya envían mensajes.
- Crear cuentas propias del proyecto: base de datos, hosting e IA.

**Termina cuando:** hay acceso de lectura y las claves están guardadas fuera del código.

## Fase 1. Base y conexión, solo lectura

- Ingreso seguro al panel.
- Base de datos para clientes, carritos, pedidos y eventos.
- Importar pedidos y checkouts, y recibir los cambios nuevos.
- Repaso periódico, por si se pierde algún aviso de Shopify.

**Termina cuando:** 20 pedidos y 10 checkouts elegidos al azar son idénticos en el panel y en Shopify.

## Fase 2. Recorrido real de cada clienta

- Clasificar a cada persona: carrito, checkout, pago fallido, preparando, viaje, aduana, reparto, entregado.
- Leer el seguimiento del transportista.
- Contar días hábiles chilenos y alertar al dueño: sin despacho, sin movimiento o cerca del plazo.

**Termina cuando:** pasa una semana completa sin etapas equivocadas en la revisión diaria.

## Fase 3. Avisos de envío

- Primero por correo, después por WhatsApp.
- El dueño aprueba cada mensaje al inicio; luego salen solos los tipos ya aprobados.
- Protección contra mensajes duplicados.

**Termina cuando:** dos semanas sin mensajes repetidos ni equivocados.

## Fase 4. Agente que conversa

- Conectar el modelo de IA con catálogo, políticas y pedidos.
- Verificar la identidad antes de mostrar un pedido.
- Batería de conversaciones de prueba: preguntas comunes, reclamos e intentos de engaño.
- Paso a una persona con resumen.

**Termina cuando:** no inventa ni rompe reglas en ninguna conversación de prueba, y el dueño aprueba el tono.
**Necesita:** garantía y plazos definidos.

## Fase 5. Ventas

- Pagos fallidos, checkouts abandonados y recompra, en ese orden.
- Apagar antes cualquier otra app que escriba por carritos abandonados.
- Solo a quien dio permiso, con límite semanal y nunca con un reclamo abierto.
- Grupo de comparación para saber cuánto vende de verdad.

**Termina cuando:** hay un resultado medido, sea bueno o malo. Con pocos pedidos puede tardar meses.

## Fase 6. Más autonomía

- Cancelaciones y cambios de dirección antes del despacho.
- Reembolsos, siempre con aprobación al inicio.
- Mejoras sugeridas para la tienda a partir de las dudas repetidas.

**Termina cuando:** el dueño decide, acción por acción, qué puede hacer solo.

## Decisiones pendientes

| Decisión | Bloquea | Mientras tanto |
| --- | --- | --- |
| Garantía que se cumple | Fase 4 | El agente no la confirma ni la niega: pasa a una persona |
| Plazo de entrega que se comunica | Fase 3 | Se usa el de la política de envío |
| Días de retracto | Fase 4 | Pasa a una persona |
| Plan de Shopify y permisos | Fase 1 | Se avanza con datos de prueba |
| Proveedor y forma de seguimiento | Fase 2 | Se usa el número de seguimiento de Shopify |
| Número de WhatsApp | Segunda parte de la fase 3 | Solo correo |
