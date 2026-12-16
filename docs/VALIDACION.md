# Evidencia de validación de entrega

Entorno: Node.js 22.16.0, npm 10.9.2.

- `npm run test:unit`: 6 aprobadas, 0 fallidas. Ver `unit-results.txt`.
- Revisión sintáctica con TypeScript global: 33 archivos, 60 imports locales, 0 errores de sintaxis o rutas locales. No equivale a `tsc --noEmit`.
- `npm install --package-lock-only --ignore-scripts --offline`: ENOTCACHED (faltan metadatos de @aws-sdk/client-s3). La resolución DNS de registry.npmjs.org también falló; conexión directa no disponible. No se generó un package-lock.json incompleto.
- `npm run test:integration`: ERR_MODULE_NOT_FOUND (`tsx`). No inició ninguna prueba de PostgreSQL.
- `npm run test:e2e`: MODULE_NOT_FOUND (`@playwright/test/cli.js`). No inició Playwright.
- `npm run lint`, `npm run typecheck`, `npm run build`: bloqueados por falta de eslint, next y prisma, respectivamente. No existe evidencia de build válido.
- `docker`, `psql` y `postgres`: no presentes en el entorno de entrega. Migraciones no ejecutadas.

CI automatiza las verificaciones pendientes cuando se ejecute en un entorno con dependencias y PostgreSQL. Antes de producción: generar y versionar lockfile, corregir cualquier fallo de CI, verificar MinIO/medios y el recorrido de QR a caja en dispositivos reales. No se ha ejecutado ninguna publicación ni cobro real.
