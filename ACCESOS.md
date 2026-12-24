# Cuentas y accesos

Todas las cuentas se crean **a nombre del dueño de la tienda, con su correo y su tarjeta**. Así los costos, los datos y el sistema son suyos.

## Reglas

- El dueño invita a quien desarrolla como miembro. No se comparten contraseñas.
- Las claves se escriben directo en la configuración privada del hosting. Nunca por chat, correo ni en el código.
- Durante la construcción no se usan cuentas ni claves de otros proyectos.
- Poner un límite de gasto mensual donde el servicio lo permita.

## Se pide al final

| Cuenta | Para qué | Qué se necesita |
| --- | --- | --- |
| Vercel | Publicar el panel | Plan Pro: el gratuito no admite [uso comercial](https://vercel.com/docs/plans/hobby) |
| Supabase | Base de datos | Proyecto nuevo, invitación al equipo y la dirección de conexión (`DATABASE_URL`) |
| OpenRouter | IA | Clave con límite de gasto |
| Dominio | Dirección del panel | Un subdominio basta; no hace falta comprar otro |
| Correo | Avisos de pedidos | Verificar el dominio |

## Conviene empezar antes

No hay que entregar claves todavía, pero estos trámites dependen de terceros:

| Trámite | Por qué antes |
| --- | --- |
| Portafolio de Meta del negocio y número de WhatsApp | Meta puede pedir verificaciones. Kapso se conecta sobre [esa cuenta](https://docs.kapso.ai/docs/getting-started/connect-whatsapp) |
| Plantillas de WhatsApp | Meta revisa cada una y puede tardar [hasta 24 horas](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-review/), o rechazarla |
| Plan de Shopify | Leer checkouts abandonados exige [acceso a datos protegidos](https://shopify.dev/changelog/posts/abandonedcheckouturl-now-requires-level-2-protected-customer-data-access) y plan Grow o superior |
| Permisos de correo y WhatsApp en el checkout | Son [dos opciones distintas](https://changelog.shopify.com/posts/collect-whatsapp-marketing-consent-at-checkout) en Shopify, Configuración, Checkout. Sin permiso no se puede recuperar a nadie. Mientras antes se activen, más contactos habrá |
