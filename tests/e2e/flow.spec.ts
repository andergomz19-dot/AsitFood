import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { db } from '../../lib/db';
import { hashPassword } from '../../lib/password';
async function login(page: Page, slug: string, email: string) { await page.goto('/login'); await page.getByLabel('Identificador del negocio').fill(slug); await page.getByLabel('Correo electrónico').fill(email); await page.getByLabel('Contraseña').fill('TestGastro2026!'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await expect(page).toHaveURL(/\/panel/); }
test('QR móvil/tableta, dos rondas, cocina, cobro y cierre', async ({ browser, baseURL }) => { const slug = `e2e-${randomUUID().slice(0, 8)}`; const t = await db.tenant.create({ data: { slug, name: 'Restaurante prueba', loyaltyEnabled:true, loyaltyCost:1, tables: { create: { name: 'Mesa 01' } }, users: { create: [{ name: 'Cocina', email: 'cocina@test.test', passwordHash: hashPassword('TestGastro2026!'), role: 'KITCHEN' }, { name: 'Caja', email: 'caja@test.test', passwordHash: hashPassword('TestGastro2026!'), role: 'CASHIER' }] } }, include: { tables: true } }); const c = await db.category.create({ data: { tenantId: t.id, name: 'Platos' } }); await db.product.createMany({ data: [{ tenantId: t.id, categoryId: c.id, name: 'Plato A', price: 12000, photos: ['/brand/asit-food-icon.webp'] }, { tenantId: t.id, categoryId: c.id, name: 'Plato B', price: 12500 }] }); const extra=await db.product.findFirstOrThrow({where:{tenantId:t.id,name:'Plato B'}});await db.product.updateMany({where:{tenantId:t.id,name:'Plato A'},data:{recommendationIds:[extra.id]}}); const options = test.info().project.use; const customer = await browser.newContext({ baseURL, viewport: options.viewport, isMobile: options.isMobile, hasTouch: options.hasTouch }); const kitchen = await browser.newContext({ baseURL, viewport: options.viewport, isMobile: options.isMobile, hasTouch: options.hasTouch }); const cash = await browser.newContext({ baseURL, viewport: options.viewport, isMobile: options.isMobile, hasTouch: options.hasTouch }); try {
    const p = await customer.newPage();
    const k = await kitchen.newPage();
    const x = await cash.newPage();
    await login(k, slug, 'cocina@test.test');
    const tools=k.getByRole('button',{name:'Indicadores y filtros'});
    const indicators=k.getByRole('region',{name:'Indicadores de cocina'});
    if(await tools.isVisible()){
        await expect(tools).toHaveAttribute('aria-expanded','false');
        await expect(indicators).toBeHidden();
        await tools.click();
        await expect(tools).toHaveAttribute('aria-expanded','true');
    }
    await expect(indicators).toBeVisible();
    await k.getByRole('button',{name:'Solo retrasadas'}).click();
    await expect(k.getByRole('button',{name:'Solo retrasadas'})).toHaveAttribute('aria-pressed','true');
    await k.getByRole('button',{name:'Solo retrasadas'}).click();
    if(await k.getByRole('button',{name:'Ocultar indicadores y filtros'}).isVisible()){
        await k.getByRole('button',{name:'Ocultar indicadores y filtros'}).click();
        await expect(indicators).toBeHidden();
    }
    await login(x, slug, 'caja@test.test');
    const board=x.getByRole('region',{name:'Tablero de mesas'});
    await expect(board.getByRole('button',{name:/Libre.*Mesa 01/})).toBeVisible();
    await board.getByRole('button',{name:/Libre.*Mesa 01/}).click();
    await expect(x.getByLabel('Mesa o para llevar')).toHaveValue(t.tables[0].qrToken);
    await x.getByRole('button',{name:'Cerrar ventana'}).click();
    await p.goto(`/m/${slug}?table=${t.tables[0].qrToken}`);
    await p.getByRole('button',{name:'Mi perfil',exact:true}).click();
    await p.getByRole('button',{name:'Crear perfil',exact:true}).click();
    await p.getByLabel('Nombre',{exact:true}).fill('Cliente prueba');
    await p.getByLabel('WhatsApp con código de país').fill('+525500000001');
    await p.getByLabel('Contraseña',{exact:true}).fill('Demo-loyalty-123');
    await p.getByLabel(/Acepto que el restaurante/).check();
    await p.getByRole('button',{name:'Registrarme',exact:true}).click();
    await expect(p.getByText('0 puntos',{exact:true})).toBeVisible();
    await expect(p.getByRole('heading',{name:'Registrar mi ticket'})).toBeVisible();
    await p.getByRole('button',{name:'Cerrar ventana'}).click();

    await expect(p.getByRole('region',{name:'Especialidades recomendadas'})).toBeVisible();
    await p.getByRole('button',{name:'Elegir Plato A',exact:true}).click();
    await expect(p.getByRole('heading',{name:'Plato A',exact:true}).last()).toBeVisible();
    await p.getByRole('button',{name:'Cerrar ventana'}).click();
    await p.getByRole('searchbox', {name:'Buscar platillo'}).fill('Plato A');
    await expect(p.getByRole('region',{name:'Especialidades recomendadas'})).toHaveCount(0);
    await expect(p.locator('article').filter({hasText:'Plato A'})).toBeVisible();
    await expect(p.locator('article').filter({hasText:'Plato B'})).toHaveCount(0);
    await p.getByRole('searchbox', {name:'Buscar platillo'}).fill('');
    await expect(p.locator('article').filter({hasText:'Plato B'})).toBeVisible();
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();

    for (const product of ['Plato A', 'Plato B']) {
        await p.locator('article').filter({ hasText: product }).getByRole('button', { name: 'Ver y agregar' }).click();
        await p.getByRole('button', { name: 'Agregar al pedido' }).click();
        await p.getByRole('button', { name: /Mi pedido ·/ }).click();
        if(product==='Plato A'){
            const suggested=p.getByRole('region',{name:'Complementa tu pedido'});
            await expect(suggested).toBeVisible();
            await suggested.getByRole('button',{name:'Agregar complemento Plato B'}).click();
            const dialog=p.getByRole('dialog');
            await expect(dialog.getByRole('button',{name:'Quitar',exact:true})).toHaveCount(2);
            await dialog.getByRole('button',{name:'Quitar',exact:true}).last().click();
            await expect(suggested).toBeVisible();
        }
        await p.getByRole('button', { name: 'Enviar orden' }).click();
        await expect(p.getByText('Tu pedido fue recibido.')).toBeVisible();
        await p.getByRole('button', { name: 'Cerrar ventana' }).click();
    }
    await expect(k.getByRole('button', { name: /#1.*Mesa 01/ })).toBeVisible({ timeout: 15000 });
    for (const folio of [1, 2]) {
        await k.getByRole('button', { name: new RegExp(`#${folio}.*Mesa 01`) }).click();
        await k.getByRole('button', { name: 'Iniciar preparación' }).click();
        if ((options.viewport?.width || 1000) <= 700)
            await k.getByRole('button', { name: /En preparación \(/ }).click();
        await k.getByRole('button', { name: new RegExp(`#${folio}.*Mesa 01`) }).click();
        await k.getByRole('button', { name: 'Orden lista' }).click();
        if ((options.viewport?.width || 1000) <= 700)
            await k.getByRole('button', { name: /Nueva \(/ }).click();
    }
    await x.getByLabel('Fondo inicial').fill('100');
    await x.getByRole('button', { name: 'Abrir turno' }).click();
    await expect(x.getByRole('button', { name: /Lista para cobrar.*Mesa 01/ })).toBeVisible({ timeout: 15000 });
    await x.getByRole('button', { name: /Lista para cobrar.*Mesa 01/ }).click();
    await expect(x.getByRole('complementary',{name:'Cobro de cuenta'})).toBeVisible();
    if((options.viewport?.width||1000)<700){await expect(x.getByRole('region',{name:'Tablero de mesas'})).toBeHidden();await expect(x.getByRole('button',{name:'Volver a cuentas'})).toBeVisible();}
    expect(await x.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
    await expect(x.getByRole('dialog')).toHaveCount(0);
    await x.getByRole('button',{name:'Importe exacto'}).click();
    await expect(x.getByLabel('Monto recibido')).toHaveValue('245.00');
    await x.getByLabel('Monto recibido').fill('300');
    await expect(x.getByText(/55\.00/)).toBeVisible();
    await x.getByRole('button', { name: 'Confirmar cobro' }).click();
    await expect(x.getByRole('heading', { name: 'Comprobante de venta' })).toBeVisible();
    const ticketCode=await x.getByTestId('loyalty-ticket-code').innerText();
    await x.getByRole('button', { name: 'Cerrar ventana' }).click();
    await p.getByRole('navigation',{name:'Navegación del menú'}).getByRole('button',{name:'Perfil',exact:true}).click();
    await p.getByLabel('WhatsApp con código de país').fill('+525500000001');
    await p.getByLabel('Contraseña',{exact:true}).fill('Demo-loyalty-123');
    await p.getByRole('button',{name:'Consultar mis puntos'}).click();
    await p.getByLabel('Código del ticket').fill(ticketCode);await p.getByRole('button',{name:'Registrar compra',exact:true}).click();await expect(p.getByText('10 puntos',{exact:true})).toBeVisible();
    await p.getByRole('button',{name:'Generar código de canje'}).click();
    const rewardCode=await p.locator('dialog .notice b').innerText();
    await p.getByRole('button',{name:'Cerrar ventana'}).click();
    await x.getByRole('button',{name:'Canjear recompensa de lealtad'}).click();
    await x.getByLabel('Código de canje').fill(rewardCode);
    await x.getByRole('button',{name:'Confirmar canje'}).click();
    await expect(x.getByText(/Entregar: Postre de la casa/)).toBeVisible();
    await x.getByRole('button',{name:'Cerrar ventana'}).click();
    const manage=x.getByRole('button',{name:'Administrar turno'});if(await manage.isVisible())await manage.click();
    await x.getByLabel('Efectivo contado').fill('345');
    await x.getByRole('button', { name: 'Cerrar turno' }).click();
    await expect(x.getByRole('heading', { name: 'Cierre de caja' })).toBeVisible();
    await expect(x.getByText(/Diferencia:.*0\.00/)).toBeVisible();
    await expect(x.getByText('No hay cuentas activas que coincidan.')).toBeVisible();
    await expect(board.getByRole('button',{name:/Libre.*Mesa 01/})).toBeVisible();
}
finally {
    await Promise.all([customer.close(), kitchen.close(), cash.close()]);
    await db.$transaction(async (tx) => { await tx.audit.deleteMany({ where: { tenantId: t.id } }); await tx.payment.deleteMany({ where: { tenantId: t.id } }); await tx.shift.deleteMany({ where: { tenantId: t.id } }); await tx.orderItem.deleteMany({ where: { order: { tenantId: t.id } } }); await tx.order.deleteMany({ where: { tenantId: t.id } }); await tx.account.deleteMany({ where: { tenantId: t.id } }); await tx.product.deleteMany({ where: { tenantId: t.id } }); await tx.category.deleteMany({ where: { tenantId: t.id } }); await tx.diningTable.deleteMany({ where: { tenantId: t.id } }); await tx.user.deleteMany({ where: { tenantId: t.id } }); await tx.tenant.delete({ where: { id: t.id } }); });
} });
test('QR real, pedido para llevar con respuesta perdida y aislamiento HTTP', async ({ browser, baseURL }) => { const slug = `e2e-${randomUUID().slice(0, 8)}`, otherSlug = `e2e-${randomUUID().slice(0, 8)}`; const make = async (s: string) => db.tenant.create({ data: { slug: s, name: s, users: { create: { name: 'Admin', email: 'admin@test.test', passwordHash: hashPassword('TestGastro2026!'), role: 'ADMIN' } }, tables: { create: { name: 'Mesa 01' } } }, include: { tables: true } }); const t = await make(slug), other = await make(otherSlug); const c = await db.category.create({ data: { tenantId: t.id, name: 'Platos' } }); await db.product.create({ data: { tenantId: t.id, categoryId: c.id, name: 'Taco', price: 6500 } }); const o = test.info().project.use; const customer = await browser.newContext({ baseURL, viewport: o.viewport, isMobile: o.isMobile, hasTouch: o.hasTouch }); const staff = await browser.newContext({ baseURL, viewport: o.viewport, isMobile: o.isMobile, hasTouch: o.hasTouch }); try {
    const p = await customer.newPage(), a = await staff.newPage();
    await login(a, slug, 'admin@test.test');
    if(await a.getByLabel('Sección del negocio').isVisible())await a.getByLabel('Sección del negocio').selectOption('onboarding');else await a.getByRole('button',{name:'Inicio guiado',exact:true}).click();
    await expect(a.getByRole('heading',{name:'Tu restaurante, paso a paso'})).toBeVisible();
    await a.getByRole('button',{name:'Confirmar paso revisado'}).click();
    await expect(a.getByText('1/7',{exact:true})).toBeVisible();
    await a.reload();
    if(await a.getByLabel('Sección del negocio').isVisible())await a.getByLabel('Sección del negocio').selectOption('onboarding');else await a.getByRole('button',{name:'Inicio guiado',exact:true}).click();
    await expect(a.getByText('1/7',{exact:true})).toBeVisible();
    await expect(a.getByRole('heading',{name:'Crea tu menú',exact:true})).toBeVisible();
    expect((await a.request.get('/api/master/control')).status()).toBe(403);
    const ownQr = await a.request.get(`/api/admin/qr/${t.tables[0].id}`);
    expect(ownQr.ok()).toBeTruthy();
    expect(ownQr.headers()['content-type']).toContain('image/png');
    expect((await a.request.get(`/api/admin/qr/${other.tables[0].id}`)).status()).toBe(404);
    await p.goto(`/m/${slug}`);
    await p.getByRole('button', { name: 'Ver y agregar' }).click();
    await p.getByRole('button', { name: 'Agregar al pedido' }).click();
    await p.getByRole('button', { name: /Mi pedido ·/ }).click();
    await p.getByLabel('Nombre para recoger').fill('Ana');
    await p.route(`**/api/public/${slug}/orders`, async (route) => { const r = await route.fetch(); expect(r.status()).toBe(201); await route.abort(); }, { times: 1 });
    await p.getByRole('button', { name: 'Enviar orden' }).click();
    await expect(p.getByRole('button', { name: 'Reintentar pedido' })).toBeVisible();
    await p.reload();
    await p.getByRole('button', { name: /Mi pedido ·/ }).click();
    await p.getByRole('button', { name: 'Reintentar pedido' }).click();
    await expect(p.getByText('Tu pedido fue recibido.')).toBeVisible();
    const rows = await db.order.findMany({ where: { tenantId: t.id }, include: { account: true } });
    expect(rows).toHaveLength(1);
    expect(rows[0].account.reference).toBe('Ana');
    expect((await p.request.get(`/api/public/${otherSlug}/status/${rows[0].statusToken}`)).status()).toBe(404);
    expect((await p.request.get('/api/accounts')).status()).toBe(401);
    expect((await p.request.get(`/api/public/${slug}/status/${rows[0].statusToken}`)).ok()).toBeTruthy();
    await a.route('**/api/admin/menu-import',route=>route.fulfill({json:{configured:true,currency:'MXN'}}));
    await a.route('**/api/admin/menu-import/analyze',route=>route.fulfill({json:{currency:'MXN',warnings:[],items:[{category:'Tacos',name:'Pastor IA',description:'',price:2500,warning:''},{category:'Tacos',name:'Bistec IA',description:'',price:null,warning:'Precio ilegible'}]}}));
    if(await a.getByLabel('Sección del negocio').isVisible())await a.getByLabel('Sección del negocio').selectOption('import');else await a.getByRole('button',{name:'Importar con IA'}).click();
    await a.getByLabel('Foto de tu menú').setInputFiles({name:'carta.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=','base64')});
    await a.getByRole('button',{name:'Analizar foto con IA'}).click();
    await expect(a.getByLabel('Platillo',{exact:true}).first()).toHaveValue('Pastor IA');
    await expect(a.getByText('Precio ilegible',{exact:true})).toBeVisible();
    await a.getByLabel('Precio',{exact:true}).last().fill('30.00');
    await a.getByLabel(/Revisé los nombres/).check();
    await a.getByRole('button',{name:'Publicar 2 productos'}).click();
    await expect(a.getByText(/2 productos creados/)).toBeVisible();
    expect(await db.product.count({where:{tenantId:t.id,name:{in:['Pastor IA','Bistec IA']}}})).toBe(2);
    expect(await db.product.count({where:{tenantId:other.id,name:{in:['Pastor IA','Bistec IA']}}})).toBe(0);

}
finally {
    await Promise.all([customer.close(), staff.close()]);
    for (const tenantId of [t.id, other.id])
        await db.$transaction(async (tx) => { await tx.audit.deleteMany({where:{tenantId}}); await tx.orderItem.deleteMany({ where: { order: { tenantId } } }); await tx.order.deleteMany({ where: { tenantId } }); await tx.account.deleteMany({ where: { tenantId } }); await tx.product.deleteMany({ where: { tenantId } }); await tx.category.deleteMany({ where: { tenantId } }); await tx.diningTable.deleteMany({ where: { tenantId } }); await tx.user.deleteMany({ where: { tenantId } }); await tx.tenant.delete({ where: { id: tenantId } }); });
} });
