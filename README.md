# Agente de tienda

Agente de ventas y atención para **una** tienda online: un panel privado para el dueño y un asistente dentro de la tienda. No es un SaaS y no hace llamadas.

**Estado:** construido, sin cuentas reales. Las conexiones con Shopify, OpenRouter, Resend y Kapso están escritas y probadas contra servicios de mentira (`pruebas/servicios.ts`). Sin una tienda conectada todo corre con una tienda simulada y personas inventadas.

El camino completo está en [PLAN.md](PLAN.md) y las cuentas necesarias en [ACCESOS.md](ACCESOS.md).

## Usarlo

```bash
npm install
npm run preparar -- correo@ejemplo.cl "Nombre" --prueba
npm run dev
```

`preparar` crea las tablas y entrega un enlace para crear la clave; `--prueba` pone en marcha la tienda simulada, con personas inventadas. Hazlo con el panel detenido. Sin `DATABASE_URL` se usa una base local en `.datos`. Con esa variable se usa Postgres, y en producción es obligatoria.

`npm test` corre las pruebas (con `DATABASE_URL_PRUEBAS` también sobre un Postgres real) y `npm run vista-previa` genera la demo en un solo archivo HTML.

### Conectar una tienda real

Los pasos están en [ACCESOS.md](ACCESOS.md). Casi todo se hace desde el panel. También hay guiones: `npm run conexiones` comprueba cada servicio, `importar` y `comparar` hacen lo mismo que los botones, `plantillas` muestra los mensajes de WhatsApp y `bateria-ia` repite la batería con la IA real (tiene costo).

### La ficha de la tienda

Nombre, colores, productos, voz y respuestas están en una ficha (`lib/ficha.ts`). La de ejemplo es inventada. La real se guarda en un archivo `*.privada.json`, que git ignora, y se carga en la base:

```bash
npm run ficha -- tienda.privada.json
```

Cárgala antes de `preparar --prueba`. Para ver la demo con esa ficha: `npm run vista-previa -- tienda.privada.json`.

## Qué lo hace distinto

1. **Mide lo que agrega de verdad.** A un grupo elegido al azar no se le escribe, y se compara.
2. **Cuida el margen.** Antes de rebajar ofrece una alternativa. Ningún descuento deja menos del margen mínimo.
3. **Evita devoluciones antes de vender.** Pregunta lo necesario para que el producto sirva.
4. **No le vende a quien tiene un problema abierto.** Primero resuelve.
5. **Avisa antes de que reclamen.** Los atrasos los cuenta el agente, con una solución.
6. **Mejora la tienda.** Las dudas repetidas se vuelven cambios listos para aprobar.
7. **No inventa.** Si no sabe, lo dice y le pregunta al dueño.

## Cómo está armado

El modelo de lenguaje propone; las reglas deciden. Tener una clave no enciende nada: cada salida tiene un interruptor del dueño.

| Archivo | Qué hace |
| --- | --- |
| `lib/politicas.ts` | Decide si una acción se permite, se consulta o se rechaza |
| `lib/seguimientos.ts` | Las 11 acciones: a quién escribir, cuándo y cuándo parar |
| `lib/flujos.ts` | Tiempos y textos de cada seguimiento, y cómo se completan |
| `lib/tienda.ts` | Convierte los avisos de la tienda en etapas, atrasos y seguimientos |
| `lib/tienda-simulada.ts` | Tienda de mentira que manda los mismos avisos que Shopify |
| `lib/conexiones.ts`, `servidor/puertas.ts` | Puertas a los servicios externos: qué falta, qué está encendido y desde cuándo |
| `servidor/shopify.ts`, `lib/shopify.ts` | Lee la tienda, la compara y hace lo aprobado |
| `servidor/canales.ts`, `servidor/entrada.ts` | Correo y WhatsApp: lo que sale y lo que llega |
| `lib/plantillas.ts`, `servidor/plantillas.ts` | Los mensajes que Meta debe aprobar: se mandan solos y se revisa su estado |
| `app/envio/` | El enlace firmado para seguir un envío |
| `servidor/gestiones.ts`, `servidor/pagar.ts` | Cancelaciones aprobadas y enlace para pagar |
| `servidor/chat.ts`, `public/chat.js` | El chat en la página de la tienda |
| `servidor/` | Base de datos, ingreso con clave y seguimientos guardados |
| `app/acciones.ts` | Lo que el panel puede pedir; revisa sesión, permiso y datos |
| `app/api/shopify/` | Recibe los avisos de Shopify y comprueba su firma |
| `migraciones/` | Tablas de la base |
| `lib/impacto.ts` | Reparte los grupos y calcula la mejora real |
| `lib/agente.ts` | Una conversación, paso a paso |
| `lib/herramientas.ts` | Lo único que el agente puede hacer, siempre con las reglas |
| `lib/guardia.ts` | Revisa cada respuesta: sin respaldo, no sale |
| `lib/ia.ts`, `servidor/ia.ts` | El modelo de lenguaje: instrucciones y herramientas |
| `lib/cerebro-simulado.ts` | Respuestas simuladas, para la demostración y las pruebas |
| `lib/resolver.ts` | Lo que pasa cuando el equipo aprueba, rechaza o responde |
| `servidor/conversaciones.ts` | Guarda las conversaciones y las hace avanzar |
| `pruebas/bateria.ts` | Conversaciones de prueba: preguntas, reclamos y engaños |
| `lib/ficha.ts` | Qué lleva la ficha de una tienda y cómo se revisa |
| `lib/ficha-ejemplo.ts` | La tienda inventada |
| `lib/datos.ts` | La ficha en uso |
| `servidor/ficha.ts` | Guarda la ficha y lo que el dueño completa |
| `componentes/` | Pantallas |

## Antes de conectar una tienda real

- **Shopify:** desde el 1 de enero de 2027, las apps personalizadas necesitan acceso a datos protegidos de nivel 2 para leer carritos abandonados, y un plan que lo incluya (Grow o superior). Las tiendas de desarrollo no muestran ese error. [Aviso de Shopify](https://shopify.dev/changelog/posts/abandonedcheckouturl-now-requires-level-2-protected-customer-data-access)
- **Datos personales en Chile:** la Ley 21.719 entra en vigencia el 15 de octubre de 2027, no el 1 de diciembre de 2026. Incluye garantías frente a decisiones automatizadas. [Garrigues](https://www.garrigues.com/es_ES/noticia/chile-ejecutivo-refuerza-futura-agencia-proteccion-datos-concede-ano-adicional-adaptacion.md)
- **Retracto:** el plazo general es de 10 días y sube a 90 si no se envía confirmación escrita. [ChileAtiende](https://chileatiende.gob.cl/fichas/101961/1/pdf)
- **WhatsApp:** prohíbe asistentes de propósito general; los de ventas y soporte del negocio siguen permitidos. [TechCrunch](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform)
- **Repositorio público:** no subir claves ni datos de clientes.
