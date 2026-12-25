# Cómo trabajar en este proyecto

- Lee `PLAN.md` antes de empezar y actualiza su estado al terminar una tarea.
- Habla en español simple: la persona a cargo no es programadora.
- Es para una sola tienda. No es SaaS, no hace llamadas y no usa código de otros proyectos.
- Diseño: liquid glass, ordenado y legible, en claro, oscuro y celular. Sigue `app/globals.css`: sus clases y espacios, un solo botón fuerte por decisión y `Titulo` para cada panel. Para mover algo usa los tiempos y curvas de "Movimiento" y las piezas de `componentes/movimiento.tsx`; nada de efectos sueltos.
- Toda acción sobre dinero, pedidos o mensajes pasa por `lib/politicas.ts` y lleva prueba.
- No inventes datos de la tienda. Lo que falta va en "Decisiones pendientes". La garantía sigue pendiente.
- Mientras el repositorio sea público, no subas el nombre del cliente, claves ni datos de compradores.
- Antes de entregar: `npm test`, `npx tsc --noEmit` y `npm run build`.
- Las cuentas y costos son del dueño de la tienda y se conectan al final (`ACCESOS.md`). No uses claves ni cuentas de otros proyectos; hasta entonces, todo simulado.
