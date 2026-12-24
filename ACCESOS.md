# Cuentas y accesos

Todas las cuentas se crean **a nombre del dueño de la tienda, con su correo y su tarjeta**. Así los costos, los datos y el sistema son suyos.

## Reglas

- El dueño invita a quien desarrolla como miembro. No se comparten contraseñas.
- Las claves se escriben directo en la configuración privada del hosting. Nunca por chat, correo ni en el código.
- Durante la construcción no se usan cuentas ni claves de otros proyectos.
- Poner un límite de gasto mensual donde el servicio lo permita.

## Paso a paso

Se hace en este orden. Después de cada paso, en el panel: Agente, Conexiones, "Comprobar". Nada escribe a clientes hasta que el dueño enciende su interruptor.

**0. Repositorio privado.** Antes de cualquier clave real.

**1. Base de datos (Supabase).** Proyecto nuevo, nunca uno con datos de prueba. Copiar la dirección de conexión para servidores (la del "pooler").

- `DATABASE_URL`

**2. Hosting (Vercel).** Plan Pro: el gratuito no admite [uso comercial](https://vercel.com/docs/plans/hobby) y solo corre tareas una vez al día; aquí se necesitan cada 5 minutos. Conectar el repositorio y un subdominio para el panel.

- `PANEL_URL`: la dirección del panel
- `CRON_SECRET`: una clave inventada de 24 caracteres o más

Al abrir el panel por primera vez pide esa clave, el nombre y correo del dueño y el archivo de la ficha.

**3. Shopify.** La aplicación debe crearla **el dueño** en su Dev Dashboard: si la crea otra cuenta, Shopify la rechaza. Se instala en la tienda.

- Permisos para mirar: `read_orders`, `read_customers`, `read_products`, `read_inventory`, `read_fulfillments`
- Permisos para actuar, cuando se decida: `write_orders`, `write_discounts`
- Pedir acceso a datos protegidos de clientes: nombre, correo, teléfono y dirección
- En la aplicación, los avisos obligatorios de privacidad van a `https://PANEL/api/shopify`
- `SHOPIFY_TIENDA` (algo.myshopify.com), `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`, `TIENDA_URL`

Luego, en el panel: "Traer la tienda" y "Comparar". **Tiene que decir 30 de 30.**

**4. Inteligencia artificial (OpenRouter).** Clave nueva **con límite de gasto**: sin límite, el panel no deja encenderla.

- `OPENROUTER_API_KEY`, `IA_MODELO`

Antes de encenderla se corre la batería de conversaciones (`npm run bateria-ia`) con esa clave. Usa la tienda inventada, no datos de clientes.

**5. Correo (Resend).** Verificar el dominio. Para recibir respuestas, usar un subdominio (por ejemplo `ayuda.mitienda.cl`): así el correo actual de la tienda no se toca.

- `CORREO_API_KEY`, `CORREO_DESDE`
- Avisos a `https://PANEL/api/correo`: `email.received`, `email.bounced`, `email.complained`. Su clave va en `CORREO_WEBHOOK_SECRET`

**6. WhatsApp (Kapso).** Con el número ya aprobado por Meta.

- `KAPSO_API_KEY`, `KAPSO_PHONE_NUMBER_ID`
- Avisos a `https://PANEL/api/whatsapp`, en el webhook **del número** (tipo Kapso): `whatsapp.message.received` y `whatsapp.contact.marketing_preference_changed`. Su clave va en `KAPSO_WEBHOOK_SECRET`
- Los textos se mandan solos a aprobación de Meta. En Acciones, "Tiempos y mensajes", se ve si cada uno está aprobado. Antes hay que tener `PANEL_URL`, porque el botón "Seguir mi envío" pasa por el panel

**7. Chat en la tienda.** Al comprobar "Chat en la tienda", el panel entrega la línea que se pega en el tema de Shopify. El botón aparece solo cuando el chat está encendido.

## Conviene empezar antes

No hay que entregar claves todavía, pero estos trámites dependen de terceros:

| Trámite | Por qué antes |
| --- | --- |
| Portafolio de Meta del negocio y número de WhatsApp | Meta puede pedir verificaciones. Kapso se conecta sobre [esa cuenta](https://docs.kapso.ai/docs/getting-started/connect-whatsapp) |
| Plantillas de WhatsApp | Meta revisa cada una y puede tardar [hasta 24 horas](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-review/), o rechazarla |
| Plan de Shopify | Leer checkouts abandonados exige [acceso a datos protegidos](https://shopify.dev/changelog/posts/abandonedcheckouturl-now-requires-level-2-protected-customer-data-access) y plan Grow o superior |
| Permisos de correo y WhatsApp en el checkout | Son [dos opciones distintas](https://changelog.shopify.com/posts/collect-whatsapp-marketing-consent-at-checkout) en Shopify, Configuración, Checkout. Sin el de WhatsApp, el carrito se recupera solo por correo. Mientras antes se activen, más contactos habrá |
