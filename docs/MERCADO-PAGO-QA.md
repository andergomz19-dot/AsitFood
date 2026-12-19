# Mercado Pago · primera fase QA

Adaptación aislada del patrón de BLACK MAN. No se conecta todavía al menú, caja, pedidos, webhooks ni Railway. No modifica base de datos ni habilita cobros reales.

## Verificación

`lib/mercado-pago-qa.ts`: adaptador exclusivo de pruebas, consulta de vendedor mexicano de prueba y preferencia Checkout Pro. La verificación de un pago comprueba ID, vendedor, modo no productivo, referencia, monto exacto en centavos, moneda y estado. No acepta un pago como aprobado a partir del retorno del navegador.

`tests/mercado-pago-qa.test.ts`: 8 pruebas con respuestas simuladas, sin conexión a Mercado Pago ni credenciales reales.

## Antes de activar

- Crear un entorno aislado de QA en Railway con su propia base de datos y acceso de pruebas.
- Configurar credenciales desde el gestor de secretos; no copiar tokens al repositorio. No confiar en el prefijo APP_USR/TEST para distinguir entornos.
- Definir la pertenencia del vendedor de Mercado Pago a cada negocio. No reutilizar la cuenta comercial de BLACK MAN para todos los restaurantes.
- Persistir el intento de pago con referencia única, ID de preferencia y total congelado. Verificar firma de webhook y recuperar el pago en servidor; deduplicar por ID y conciliar con la cuenta de caja en transacción. Resolver explícitamente el flujo de prepago frente al requisito existente de cuenta lista/entregada y abierta, los turnos cerrados y reembolsos.
- Extender pruebas de integración y navegador; probar una compra con cuenta compradora de prueba.
- Integrar mapas en fase separada: conservar códigos postales y tarifa congelada, no sustituir las tarifas con cálculos de distancia no verificados. Elegir proveedor de rutas y definir almacenamiento temporal del GPS y consentimiento del repartidor.

Documentación de referencia: https://www.mercadopago.com.mx/developers/es/docs/your-integrations/credentials
