# ASIT GASTRO · MVP 0.1

Menú digital QR, comandas y punto de venta en una única aplicación. Español de México, responsive para teléfono/tableta/PC. Cada negocio configura su identidad, catálogo, personal y mesas. El equipo ASIT provisiona restaurantes mediante un comando de operación; no existe un cuarto rol de negocio ni un panel maestro en este MVP.

> **Estado de entrega:** código fuente implementado, no certificado para producción. La revisión local disponible ejecutó seis pruebas unitarias (6/6) y analizó sintaxis TypeScript. No fue posible descargar dependencias de npm ni iniciar PostgreSQL/MinIO en el entorno de entrega; por tanto no se verificaron compilación, migración, lint, tipos completos, integración ni navegador. El lockfile no pudo generarse. No se incluye un lockfile ficticio. Sigue la instalación y la lista de validación antes de usar con ventas reales.

## 1. Requisitos e instalación

- Node.js 22 LTS (22.12 o posterior dentro de la rama 22), npm 10, Docker con Compose v2.
- Acceso a npm y a imágenes Docker. La primera instalación necesita internet.
- Puerto 3000 para la app, 5432 para PostgreSQL, 9000/9001 para almacenamiento local.

```bash
cp .env.example .env
# Genera un secreto, copia el resultado en NEXTAUTH_SECRET dentro de .env:
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
docker compose up -d
npm install
npm run db:migrate
npm run storage:init
npm run db:seed
npm run dev
```

En PowerShell usa `Copy-Item .env.example .env` en lugar de `cp`. Espera a que PostgreSQL y MinIO estén disponibles antes de ejecutar migración y almacenamiento. Abre <http://localhost:3000>. `npm install` genera `package-lock.json` con las versiones transitivas reales; revisa `npm audit`, conserva ese archivo en Git y utiliza `npm ci` a partir de entonces. Las dependencias directas se especifican con versiones exactas en `package.json`; no es una garantía sobre las transitivas hasta generar el lockfile.

### Prueba en teléfonos reales

`localhost` en el teléfono apunta al propio teléfono. Para un ensayo en una red local de confianza, encuentra la IP del equipo, cambia `NEXTAUTH_URL` y `PUBLIC_BASE_URL` a `http://IP_DEL_EQUIPO:3000`, reinicia Next y abre esa misma URL desde ambos equipos. El servidor escucha en 0.0.0.0. Habilita solo el puerto 3000 en el firewall de la red privada; no expongas PostgreSQL o MinIO. No uses HTTP para credenciales o ventas reales: la instalación productiva requiere HTTPS. El QR descargado contiene la URL configurada al momento de generarlo; vuelve a descargar al cambiar el dominio.

### Restaurantes y usuarios ficticios

| Identificador | Negocio | Menú para llevar |
|---|---|---|
| `cafe-luna` | Café Luna | `/m/cafe-luna` |
| `tacos-sol` | Tacos del Sol | `/m/tacos-sol` |

Los dos tienen mesas 01/02, productos diferentes y tres usuarios. En `/login` escribe el identificador del negocio, uno de los siguientes correos y la contraseña ficticia `GastroDemo2026!` (o `DEMO_PASSWORD` si se definió antes del seed).

| Rol | Correo |
|---|---|
| Admin | `admin@demo.test` |
| Cocina | `cocina@demo.test` |
| Caja | `caja@demo.test` |

Las credenciales son exclusivamente datos de demostración; no hagas seed en producción. Inicia como Admin, entra a Mesas y QR y abre el enlace de Mesa 01. Para operar con tres sesiones distintas usa perfiles de navegador o ventanas privadas separadas.

## 2. Recorrido de aceptación manual

1. Café Luna: en el QR Mesa 01, pide Café de olla ($45) + Chilaquiles ($120); envía. Conserva folio y token privado de seguimiento.
2. Haz una segunda ronda con Pan francés ($80). Deben existir dos comandas por una cuenta, total $245. Cocina recibe cada una en el tablero (3 segundos de polling).
3. Cocina: abre cada tarjeta, inicia preparación, marca lista. En móvil usa las pestañas; en tableta las columnas aparecen juntas. Caja no debe permitir cobrar si falta una comanda.
4. Caja: abre turno con $100; busca Mesa 01, cobra $245 con $300. Cambio $55. Imprime comprobante interno. La cuenta desaparece y la mesa admite una nueva cuenta. Cierra turno con $345; diferencia cero.
5. Menú para llevar: escribe nombre, envía. Desconecta y reintenta la misma solicitud; el carrito y la clave se conservan en almacenamiento local si está disponible. El estado es accesible por un token aleatorio de la propia comanda, nunca por folio público ni por mesa.
6. Admin: personaliza nombre, color, moneda (solo sin cuentas ni turnos abiertos), logo, categorías, precios, archivos, disponibilidad, mesas y usuarios. En Reportes elige fechas UTC, exporta CSV, revisa cierres y cancelaciones. El cambio de precio no modifica ventas anteriores.

## 3. Módulos y decisiones

| Módulo | Implementación |
|---|---|
| Menú | `/m/[slug]?table=<token>`; modo para llevar sin token; carrito, alias/notas, fotos diferidas, video manual, recibo con folio y seguimiento por token. |
| Cocina | `/panel` para Cocina; NUEVA → PREPARANDO → LISTA; filtro mesa/para llevar y señal de desconexión. |
| Caja | Cuenta por mesa; una cuenta independiente por envío para llevar; orden manual; cobro en efectivo/tarjeta externa/transferencia; turno por usuario, comprobante y corte. |
| Admin | Identidad con vista previa, categorías, productos, multimedia, mesas y QR, usuarios; acceso a módulos operativos y reportes. |
| Equipo ASIT | CLI `tenant:create`; no necesita cambiar el código ni ejecutar migraciones adicionales por negocio. |

Los montos son enteros en centavos; moneda configurable entre MXN, USD, EUR, CAD, BRL, COP, ARS, PEN y GBP, sin conversión de divisas. Los reportes separan monedas; fechas por intervalo de días UTC inclusivo. No hay cálculos de impuestos ni emisión fiscal. Las anulaciones de pagos requieren Admin y devolución fuera del sistema, y solo se permiten mientras el turno original está abierto para evitar alterar un cierre firmado; dejan registro y la cuenta permanece cerrada/anulada. Cancelar todas las comandas de una cuenta la libera sin cobrarla. Una comanda lista se considera resuelta para caja, sin estado de entrega independiente. Un pedido para llevar por envío no se combina automáticamente con otros de igual nombre.

### Alta de negocio (equipo ASIT)

```bash
# Bash: introduce la contraseña sin mostrarla
read -s -p 'Contraseña inicial: ' NEW_ADMIN_PASSWORD; echo
export NEW_ADMIN_PASSWORD
npm run tenant:create -- nuevo-restaurante "Mi restaurante" admin@ejemplo.com
unset NEW_ADMIN_PASSWORD
```

En PowerShell configura `NEW_ADMIN_PASSWORD` como variable de entorno de la sesión y elimínala después. La contraseña debe tener 12–128 caracteres. Entrega por un canal seguro el slug, correo y contraseña inicial; el Admin puede cambiarla en Personal. No subas credenciales a Git. Para cambiar el identificador público del negocio se necesita intervención del equipo; no está expuesto en Admin para que los QR no se rompan.

## 4. Arquitectura y flujo

```mermaid
flowchart TD
  QR[QR de mesa o enlace para llevar] --> M[Menú público]
  M --> O[Crear orden idempotente]
  O --> A[Cuenta activa del negocio]
  O --> K[Tablero cocina: nueva]
  K --> P[En preparación]
  P --> R[Lista]
  R --> C[Caja: todas las comandas resueltas]
  A --> C
  C --> S[Turno abierto y cobro único]
  S --> T[Comprobante y mesa liberada]
  S --> X[Cierre de caja]
  S --> BI[Reporte de ventas y CSV]
  ADM[Admin] --> M
  ADM --> BI
```

```mermaid
erDiagram
  TENANT ||--o{ USER : personal
  TENANT ||--o{ DINING_TABLE : mesas
  TENANT ||--o{ CATEGORY : catalogo
  CATEGORY ||--o{ PRODUCT : contiene
  TENANT ||--o{ ACCOUNT : cuentas
  DINING_TABLE o|--o{ ACCOUNT : historial
  ACCOUNT ||--o{ ORDER : rondas
  ORDER ||--|{ ORDER_ITEM : productos
  PRODUCT ||--o{ ORDER_ITEM : referencia
  ACCOUNT ||--o| PAYMENT : cobro_unico
  USER ||--o{ SHIFT : opera
  SHIFT ||--o{ PAYMENT : registra
  TENANT ||--o{ ASSET : archivos
  TENANT ||--o{ AUDIT : cancelaciones
  USER ||--o{ AUDIT : autoriza
```

- `app/`: Next.js App Router, páginas y handlers HTTP (auth, público, cocina, caja, administración, archivos).
- `components/`: React, interfaces táctiles por rol, CSS + Tailwind, utilidades de sincronización.
- `lib/`: Prisma, Auth.js/NextAuth Credentials, Zod, servicios de negocio, dinero, almacenamiento S3.
- `prisma/`: esquema, migración SQL inicial, seed.
- `tests/`: unitarias, integración contra PostgreSQL, Playwright en perfiles de móvil y tableta.
- `scripts/`: alta de negocio e inicialización del bucket.
- `.github/workflows/ci.yml`: PostgreSQL, instalación, migraciones, lint, tipos, unitarias, integración, build y Playwright.

## 5. Integridad, seguridad y multimedia

- Auth.js con sesiones JWT cifradas, cookies HttpOnly y Secure bajo HTTPS, caducidad de 8 h, CSRF de Auth.js. Contraseñas con scrypt y sal aleatoria; se vuelve a consultar la identidad y el rol desde la base en cada API. Los POST propios validan Origin y formato. La clave de sesión debe ser aleatoria y secreta.
- Todas las operaciones de personal toman `tenantId` desde la sesión verificada, nunca desde un identificador de negocio enviado por el cliente. Los IDs directos también se filtran por tenant. En el menú público se usa slug, QR y token de seguimiento; no hay endpoint público de cuentas. Los precios llegan desde PostgreSQL, se copian por ítem y no se confía en totales del navegador.
- Transacciones Prisma serializadas mediante bloqueo de fila del negocio (`SELECT ... FOR UPDATE`); restricciones únicas para folio y clave idempotente, pago por cuenta, cuenta abierta por mesa y turno abierto por usuario. Las claves idempotentes incluyen hash del payload. Una clave reutilizada con datos distintos se rechaza.
- La migración incluye índices parciales, checks y varias FK compuestas adicionales que no representa Prisma: usa migraciones SQL versionadas, no `prisma db push` ni reseteos en producción. Las relaciones opcionales no se eliminan por la app. Si generas una nueva migración, revisa que preserve estas restricciones manuales.
- Carga privada a S3/MinIO con nombres aleatorios, comprobación MIME y firma inicial, JPG/PNG/WebP (5 MB) y MP4 (20 MB). Se sirve a través de un handler con control de acceso para archivos no publicados y soporte de rango. Los medios del menú público son accesibles por diseño; no almacenes datos privados en ellos. Imágenes con carga diferida y video sin autoplay. El MVP no convierte formatos, analiza malware ni transcodifica video.
- Límites de intentos de login y órdenes en memoria, por proceso. Para exposición pública se necesita rate limiting compartido, protección antiabuso, límites de petición en proxy, observabilidad y auditoría de seguridad. Un QR estático no prueba presencia física; requiere controles adicionales si se desea impedir pedidos remotos. No usar el código como único control de acceso físico.
- No se guarda número de tarjeta, CVV ni credenciales bancarias. No hay pagos en línea, conciliación bancaria automática, ni integración con terminal.

## 6. Variables de entorno

| Variable | Función |
|---|---|
| `DATABASE_URL` | URL PostgreSQL, requiere TLS según el proveedor en producción. |
| `NEXTAUTH_URL` | Origen canónico público con HTTPS en producción. |
| `NEXTAUTH_SECRET` | Secreto de sesión de alta entropía, obligatorio en producción. |
| `PUBLIC_BASE_URL` | Origen impreso en QR, normalmente igual a NEXTAUTH_URL. |
| `S3_ENDPOINT` | Endpoint de almacenamiento compatible S3; opcional para AWS. |
| `S3_REGION` | Región de bucket. |
| `S3_BUCKET` | Nombre del bucket privado. |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Credenciales de acceso de mínimo privilegio o proveedor de credenciales estándar AWS. |
| `S3_FORCE_PATH_STYLE` | `true` para MinIO, según proveedor en producción. |
| `NEW_ADMIN_PASSWORD` | Solo para CLI de aprovisionamiento. |
| `DEMO_PASSWORD` | Solo para seed ficticio. |

## 7. Pruebas y validación obligatoria

Ejecuta desde la raíz, con base de pruebas independiente (no producción):

```bash
npm run db:migrate
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright arranca el build de producción local y usa dos perfiles Chromium (Pixel 7 e iPad). Las pruebas de integración crean negocios aleatorios y limpian sus propios registros en una base de pruebas. No apuntes `DATABASE_URL` a producción. El workflow CI ejecuta lo mismo con servicio PostgreSQL; no publica ni despliega la aplicación.

| Verificación | Estado en el entorno de entrega |
|---|---|
| Unitarias (dinero, cambio, métodos, conciliación, contraseña) | 6/6 aprobadas, Node 22.16.0 |
| Análisis sintáctico TypeScript (no verificación semántica) | 33 archivos sin errores de sintaxis en la revisión inicial |
| Instalación npm / lockfile | Bloqueado: DNS/red/cache no disponibles (ENOTCACHED) |
| Prisma migrate, lint, tipos, build | No verificados: faltan dependencias y servidor de base de datos |
| Integración | Intento bloqueado por `ERR_MODULE_NOT_FOUND` de tsx |
| Playwright en móvil y tableta | Intento bloqueado por `MODULE_NOT_FOUND` de @playwright/test |

La prueba unitaria de dinero no sustituye las pruebas de concurrencia real contra PostgreSQL. El código necesita superar todo CI y una revisión de seguridad antes de producción.

## 8. GitHub y despliegue

Tras instalar, generar el lockfile y verificar que todos los tests pasen, inicializa tu propio repositorio local:

```bash
git init
git add .
git commit -m "feat: ASIT GASTRO MVP"
git branch -M main
# Crea un repositorio vacío PRIVADO en GitHub y usa su URL real:
git remote add origin <URL_DE_TU_REPOSITORIO>
git push -u origin main
```

No se ha publicado ni creado repositorio remoto. Para desplegar en Railway u otro PaaS, aprovisiona una app Node 22, una instancia PostgreSQL y almacenamiento privado S3, configura los secretos (no las credenciales de ejemplo), usa `npm ci` con lockfile, `npm run build`, ejecuta `npm run db:migrate` una sola vez como paso de predeploy y `npm run start` para iniciar. Ajusta `PORT` si el proveedor lo requiere. Configura HTTPS, backups/restauración probada, logs, monitorización, secretos rotables y un entorno QA separado. Provisiona el primer negocio con CLI sin seed. No hay servicios de pago configurados ni contratados.

## 9. Fuera del MVP / trabajo pendiente antes de producción

- Certificación de ejecución, compilación y dependencias (incluida auditoría npm, lockfile y migración real); pruebas de carga, seguridad y accesibilidad formal.
- Operación offline integral: se conserva el carrito público y la clave de reintento, pero se requiere conectividad para confirmar, cocinar o cobrar. Almacenamiento de navegador deshabilitado implica reintento solo en memoria. Caja manual conserva clave mientras su modal está abierto, no tras cerrar o recargar.
- Rate limiting distribuido, MFA, recuperación de contraseña por correo, revocación de todas las sesiones al cambiar contraseña, auditoría de todos los cambios administrativos, prevención robusta de pedidos remotos, análisis de malware y CDN.
- Sucursales bajo un mismo propietario, inventario, impuestos/CFDI, descuentos, propina, pagos mixtos, devoluciones posteriores al cierre, contabilidad, impresoras directas, pasarela, PWA offline, dominio personalizado, analítica avanzada, aplicación nativa. No se ha instalado infraestructura ni se han contratado servicios.
- La personalización se limita a identidad comercial, color principal, moneda soportada, logo, multimedia, catálogo, mesas y personal; no hay editor arbitrario de layout, fuentes o HTML. El nombre de referencia histórico de una cuenta se mantiene al renombrar la mesa.
