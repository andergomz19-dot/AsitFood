# Simulación QA: Taquería Los Papuchos

Nombre y logotipo proporcionados por el usuario. Menú, precios, clientes, ventas, mesas y personal son ficticios; no representan la operación real del negocio.

Ejecutar solamente en ASIT FOOD QA con DEMO_PASSWORD definido:
`node --env-file-if-exists=.env --import tsx scripts/papuchos-qa.ts`

El script registra un restaurante separado, 24 productos en 5 categorías, 10 mesas, 4 usuarios con los tres roles y el logo mediante almacenamiento S3. Ejecuta el motor de negocio contra PostgreSQL: dos rondas, pago concurrente, cambio de 55 MXN, histórico de precios, pedido para llevar idempotente, pagos ficticios por tarjeta y transferencia, cancelación y conciliación. Conserva 3 comandas activas para prueba manual. No procesa pagos reales. Si ya hay órdenes no vuelve a simular ventas: ante un fallo parcial revisar registros antes de cualquier reintento.

Accesos: identificador los-papuchos y admin@papuchos.demo.test / cocina@papuchos.demo.test / caja@papuchos.demo.test / caja2@papuchos.demo.test. Contraseña desde la variable privada DEMO_PASSWORD de QA.
