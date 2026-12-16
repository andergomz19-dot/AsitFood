import { db } from '../lib/db';
import { hashPassword } from '../lib/password';
import { initBucket } from '../lib/storage';
async function main() { if (process.env.NODE_ENV === 'production')
    throw new Error('Seed ficticio prohibido en producción'); const password = process.env.DEMO_PASSWORD || 'GastroDemo2026!'; const businesses = [{ slug: 'cafe-luna', name: 'Café Luna', color: '#125C52', products: [['Café de olla', 4500, 'Café con canela y piloncillo.'], ['Chilaquiles verdes', 12000, 'Totopos en salsa verde, crema y queso.'], ['Pan francés', 8000, 'Pan dorado con fruta.']] as const }, { slug: 'tacos-sol', name: 'Tacos del Sol', color: '#9A4321', products: [['Tacos al pastor', 6500, 'Tres tacos con piña y cilantro.'], ['Agua de jamaica', 3500, 'Bebida fresca de la casa.'], ['Quesadilla', 5500, 'Tortilla con queso fundido.']] as const }]; for (const b of businesses) {
    const existing = await db.tenant.findUnique({ where: { slug: b.slug } });
    if (existing) {
        console.log('Ya existe:', b.slug);
        continue;
    }
    const t = await db.tenant.create({ data: { slug: b.slug, name: b.name, color: b.color, users: { create: [{ name: 'Admin demo', email: 'admin@demo.test', role: 'ADMIN', passwordHash: hashPassword(password) }, { name: 'Cocina demo', email: 'cocina@demo.test', role: 'KITCHEN', passwordHash: hashPassword(password) }, { name: 'Caja demo', email: 'caja@demo.test', role: 'CASHIER', passwordHash: hashPassword(password) }] }, tables: { create: [{ name: 'Mesa 01' }, { name: 'Mesa 02' }] } } });
    const c = await db.category.create({ data: { tenantId: t.id, name: 'Especialidades' } });
    for (const [name, price, description] of b.products)
        await db.product.create({ data: { tenantId: t.id, categoryId: c.id, name, price, description } });
    console.log('Menú:', `/m/${b.slug}`);
    for (const table of await db.diningTable.findMany({ where: { tenantId: t.id } }))
        console.log(table.name, `/m/${b.slug}?table=${table.qrToken}`);
} if (process.env.S3_ENDPOINT) {
    try {
        await initBucket();
    }
    catch (e) {
        console.warn('Bucket no disponible; inicializa almacenamiento antes de cargar archivos:', e instanceof Error ? e.message : 'error');
    }
} }
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
