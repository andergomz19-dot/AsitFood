import {inventory,changeInventory} from '@/lib/inventory';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ZodError, z } from 'zod';
import QRCode from 'qrcode';
import { db } from '@/lib/db';
import { actor, limit, masterActor } from '@/lib/auth';
import {deliveryBoard,deliveryChange,setDeliveryEnabled,setDeliveryPolicy} from '@/lib/delivery';
import {proofCode} from '@/lib/delivery-policy';
import {printingStatus,printingChange,thermalReceipt} from '@/lib/printing';
import {masterOverview,masterChange} from '@/lib/master';
import { AppError, requireThat } from '@/lib/errors';
import * as ops from '@/lib/operations';
import { id, money, reason, slug } from '@/lib/validation';
import { upload } from '@/lib/storage';
import * as loyalty from '@/lib/loyalty';
import {businessMetrics} from '@/lib/business';
import {analyzeMenu,publishMenu,menuImportStatus} from '@/lib/menu-import';
import {studioStatus,generateStudio,applyStudio} from '@/lib/ai-studio';
import {onboardingStatus,updateOnboarding} from '@/lib/onboarding';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function dates(url: URL) { const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/); const start = d.parse(url.searchParams.get('from')); const end = d.parse(url.searchParams.get('to')); const from = new Date(start + 'T00:00:00Z'); const to = new Date(end + 'T00:00:00Z'); requireThat(!isNaN(+from) && !isNaN(+to) && from.toISOString().slice(0, 10) === start && to.toISOString().slice(0, 10) === end && from <= to && +to - +from <= 366 * 86400000, 'Fechas inválidas (máximo 367 días)'); to.setUTCDate(to.getUTCDate() + 1); return { from, to }; }
function csvCell(value: unknown) { let s = String(value ?? ''); if (/^[\s]*[=+\-@\t\r]/.test(s))
    s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; }
async function handle(req: Request, { params }: {
    params: Promise<{
        path: string[];
    }>;
}) {
    try {
        const { path } = await params;
        const route = path.join('/');
        const url = new URL(req.url);
        const post = req.method === 'POST';
        if (post) {
            const origin = req.headers.get('origin');
            const allowed = new URL(process.env.NEXTAUTH_URL || url.origin).origin;
            requireThat(origin === allowed, 'Origen no autorizado', 403);
            if (!route.startsWith('admin/upload') && route!=='admin/menu-import/analyze')
                requireThat(req.headers.get('content-type')?.startsWith('application/json'), 'Se requiere JSON', 415);
        }
        if(route==='master/control'){const m=await masterActor();if(!post)return json(await masterOverview(m.id));limit('master-write:'+m.id,20,60000);return json(await masterChange(m.id,await req.json()));}
        if (path[0] === 'public') {
            const business = await db.tenant.findUnique({ where: { slug: slug.parse(path[1]) }, select: { id: true, slug: true, name: true, logo: true, color: true, currency: true, menuAccent: true, menuWelcome: true, menuFeatured: true, loyaltyEnabled:true, deliveryEnabled:true, deliveryZones:true, suspendedAt:true } });
            requireThat(business, 'Restaurante no encontrado', 404);
            requireThat(!business.suspendedAt,'Restaurante temporalmente no disponible',403);
            if (!post && path[2] === 'menu' && path.length === 3) {
                const token = url.searchParams.get('table');
                const table = token ? await db.diningTable.findFirst({ where: { tenantId: business.id, qrToken: token, active: true }, select: { name: true, qrToken: true } }) : null;
                requireThat(!token || table, 'Mesa no disponible', 404);
                const categories = await db.category.findMany({ where: { tenantId: business.id, active: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }], select: { id: true, name: true, products: { where: { tenantId: business.id }, orderBy: { name: 'asc' }, select: { id: true, name: true, description: true, price: true, available: true, photos: true, video: true, recommendationIds: true, aiPhotos:true } } } });
                return json({ business, table, categories });
            }
            if(post && path[2]==='loyalty' && path.length===3){const input=loyalty.profileInput.parse(await req.json());limit('loyalty:'+business.id+':'+input.phone,6,60000);limit('loyalty-ip:'+business.id+':'+(req.headers.get('x-forwarded-for')?.split(',')[0]||'local'),30,60000);return json(await ops.locked(business.id,tx=>loyalty.profileAction(tx,business.id,input)));}
            if (post && path[2] === 'orders' && path.length === 3) {
                limit(`order:${business.id}:${req.headers.get('x-forwarded-for')?.split(',')[0] || 'local'}`, 60, 60000);
                return json(await ops.createOrder(business.id, await req.json()), 201);
            }
            if (!post && path[2] === 'status' && path.length === 4) {
                const token = z.string().uuid().parse(path[3]);
                const order = await db.order.findFirst({ where: { tenantId: business.id, statusToken: token }, select: { folio: true, state: true, createdAt: true, account:{select:{delivery:{select:{state:true,fee:true,scheduledAt:true,proofRequired:true}}}}, items: { select: { name: true, quantity: true, note: true } } } });
                requireThat(order, 'Orden no encontrada', 404);
                return json({...order,deliveryCode:order.account.delivery?.proofRequired&&order.account.delivery.state==='OUT'?proofCode(token):null});
            }
            throw new AppError(404, 'Ruta no encontrada');
        }
        const a = await actor();
        const tenantId = a.tenantId;
        if (route==='inventory') {
            if (!post) return json(await inventory(a, Number(url.searchParams.get('days') || 7)));
            const input=await req.json();
            return json(await ops.locked(tenantId, tx=>changeInventory(tx,a,input),a));
        }
        if(!post&&path[0]==='printing'&&path[1]==='receipt'&&path.length===3)return json(await thermalReceipt(a,id.parse(path[2])));
        if(!post&&route==='printing')return json(await printingStatus(a));
        if(post&&route==='printing'){limit('printing:'+a.id,30,60000);return json(await printingChange(a,await req.json()));}
        if(!post&&route==='delivery/board')return json(await deliveryBoard(a));
        if(post&&route==='delivery/change'){limit('delivery-change:'+a.id,40,60000);return json(await deliveryChange(a,await req.json()));}
        if(post&&route==='delivery/policy')return json(await setDeliveryPolicy(a,await req.json()));
        if(post&&route==='delivery/settings'){const v=z.object({enabled:z.boolean()}).strict().parse(await req.json());return json(await setDeliveryEnabled(a,v.enabled));}
        if (!post && route === 'me')
            return json(a);
        if (!post && route === 'kitchen')
            return json(await ops.kitchenOrders(a));
        if (!post && route === 'kitchen/metrics') return json(await ops.kitchenMetrics(a));
        if (post && route === 'kitchen/state') {
            const v = z.object({ id, state: z.enum(['PREPARING', 'READY']) }).parse(await req.json());
            return json(await ops.advanceOrder(a, v.id, v.state));
        }
        if (!post && route === 'accounts')
            return json(await ops.accounts(a));
        if (!post && route === 'cash/board') {
            ops.permit(a,['ADMIN','CASHIER']);
            const [tables,accounts]=await db.$transaction([
                db.diningTable.findMany({where:{tenantId,active:true},select:{id:true,name:true,qrToken:true,active:true},orderBy:{name:'asc'}}),
                db.account.findMany({where:{tenantId,state:'OPEN'},include:{delivery:{select:{state:true,fee:true,declaredMethod:true,cashCollected:true}},orders:{select:{id:true,folio:true,alias:true,state:true,createdAt:true,items:true},orderBy:{folio:'asc'}}},orderBy:{createdAt:'asc'}})
            ],{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
            const config=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:{loyaltyEnabled:true}});return json({tables,accounts,loyaltyEnabled:config.loyaltyEnabled});
        }
        if (!post && route === 'cash/catalog') {
            ops.permit(a, ['ADMIN', 'CASHIER']);
            const [tables, categories] = await Promise.all([db.diningTable.findMany({ where: { tenantId, active: true }, select: { name: true, qrToken: true } }), db.category.findMany({ where: { tenantId, active: true }, include: { products: { where: { tenantId, available: true } } } })]);
            return json({ tables, categories });
        }
        if (post && route === 'cash/order')
            return json(await ops.createOrder(tenantId, await req.json(), a), 201);
        if (!post && route === 'cash/shift')
            return json(await ops.currentShift(a));
        if (post && route === 'cash/open') {
            const v = z.object({ opening: money }).parse(await req.json());
            return json(await ops.openShift(a, v.opening));
        }
        if (post && route === 'cash/close') {
            const v = z.object({ counted: money }).parse(await req.json());
            return json(await ops.closeShift(a, v.counted));
        }
        if(post && route==='cash/loyalty/redeem'){ops.permit(a,['ADMIN','CASHIER']);limit('redeem:'+a.id,20,60000);const v=z.object({code:loyalty.codeInput}).parse(await req.json());return json(await ops.locked(tenantId,tx=>loyalty.redeem(tx,tenantId,v.code,a.id),a));}
        if (post && route === 'cash/pay')
            return json(await ops.pay(a, await req.json()), 201);
        if (!post && path[0] === 'cash' && path[1] === 'receipt' && path.length === 3) {
            ops.permit(a, ['ADMIN', 'CASHIER']);
            const p = await db.payment.findFirst({ where: { id: path[2], tenantId }, include: { account: { include: { delivery:{select:{fee:true}},orders: { where: { state: { not: 'CANCELLED' } }, select: { id: true, folio: true, alias: true, state: true, createdAt: true, items: true } } } }, user: { select: { name: true } } } });
            requireThat(p, 'Comprobante no encontrado', 404);
            return json(p);
        }
        if (path[0] === 'admin') {
            ops.permit(a, ['ADMIN']);
            if(!post&&route==='admin/onboarding')return json(await onboardingStatus(a));
            if(post&&route==='admin/onboarding')return json(await updateOnboarding(a,await req.json()));
            if(!post&&route==='admin/studio')return json(await studioStatus(a));
            if(post&&route==='admin/studio/generate'){limit('studio:'+tenantId,3,60000);return json(await generateStudio(a,await req.json()));}
            if(post&&route==='admin/studio/apply')return json(await applyStudio(a,await req.json()));
            if(!post&&route==='admin/menu-import')return json(await menuImportStatus(a));
            if(post&&route==='admin/menu-import/analyze'){requireThat(req.headers.get('content-type')?.startsWith('multipart/form-data'),'Se requiere una imagen',415);requireThat(Number(req.headers.get('content-length')||0)<=6*1024*1024,'Archivo demasiado grande',413);limit('menu-ai:'+tenantId,3,60000);const body=await req.formData();const file=body.get('file');requireThat(file instanceof File,'Selecciona una foto');return json(await analyzeMenu(a,file));}
            if(post&&route==='admin/menu-import/publish')return json(await publishMenu(a,await req.json()),201);
            if(!post && route==='admin/addons'){const config=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:loyalty.settingsSelect});const permissions=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:{allowBusiness:true,allowLoyalty:true}});return json({config,permissions,loyalty:await loyalty.loyaltySummary(tenantId)});}
            if(post && route==='admin/addons'){const data=loyalty.settingsInput.parse(await req.json());return json(await ops.locked(tenantId,async tx=>{const t=await tx.tenant.findUniqueOrThrow({where:{id:tenantId},select:{allowBusiness:true,allowLoyalty:true}});requireThat((!data.smartBusiness||t.allowBusiness)&&(!data.loyaltyEnabled||t.allowLoyalty),'Módulo no incluido en tu licencia',403);return tx.tenant.update({where:{id:tenantId},data,select:loyalty.settingsSelect})},a));}
            if(!post && route==='admin/business'){const {from,to}=dates(url);return json(await businessMetrics(a,from,to));}
            if (!post && route === 'admin/data') {
                const [business, categories, products, tables, users] = await Promise.all([db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true, slug: true, color: true, currency: true, menuAccent: true, menuWelcome: true, menuFeatured: true, logo: true } }), db.category.findMany({ where: { tenantId }, orderBy: { position: 'asc' } }), db.product.findMany({ where: { tenantId }, orderBy: { name: 'asc' } }), db.diningTable.findMany({ where: { tenantId }, orderBy: { name: 'asc' } }), db.user.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, role: true, active: true } })]);
                return json({ business, categories, products, tables, users });
            }
            if (post && route === 'admin/save')
                return json(await ops.adminSave(a, await req.json()));
            if (post && route === 'admin/upload') {
                requireThat(Number(req.headers.get('content-length') || 0) <= 22 * 1024 * 1024, 'Archivo demasiado grande', 413);
                const data = await req.formData();
                const file = data.get('file');
                requireThat(file instanceof File, 'Archivo requerido');
                return json(await upload(tenantId, file), 201);
            }
            if (!post && path[1] === 'qr' && path.length === 3) {
                const table = await db.diningTable.findFirst({ where: { id: path[2], tenantId } });
                requireThat(table, 'Mesa no encontrada', 404);
                const base = process.env.PUBLIC_BASE_URL || process.env.NEXTAUTH_URL || url.origin;
                const link = new URL(`/m/${a.tenant.slug}`, base);
                link.searchParams.set('table', table.qrToken);
                const png = await QRCode.toBuffer(link.toString(), { width: 600, margin: 3, errorCorrectionLevel: 'M' });
                return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', ...(url.searchParams.has('download') ? { 'Content-Disposition': `attachment; filename="mesa-${table.id}.png"` } : {}) } });
            }
            if (post && route === 'admin/cancel') {
                const v = z.object({ kind: z.enum(['order', 'payment']), targetId: id, reason }).parse(await req.json());
                return json(await ops.cancel(a, v.kind, v.targetId, v.reason));
            }
            if (!post && route === 'admin/suggested-sales') { const {from,to}=dates(url); return json(await ops.suggestedSales(a,from,to)); }
            if (!post && (route === 'admin/sales' || route === 'admin/sales.csv')) {
                const { from, to } = dates(url);
                const rows = await ops.sales(a, from, to);
                if (route.endsWith('.csv')) {
                    const records = [['Fecha UTC', 'Cuenta', 'Cajero', 'Método', 'Moneda', 'Total', 'Recibido', 'Cambio'], ...rows.map(p => [p.createdAt.toISOString(), p.account.reference, p.user.name, p.method, p.currency, (p.total / 100).toFixed(2), (p.received / 100).toFixed(2), (p.change / 100).toFixed(2)])];
                    return new Response('\uFEFF' + records.map(r => r.map(csvCell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="ventas.csv"', 'Cache-Control': 'no-store' } });
                }
                return json(rows);
            }
            if (!post && route === 'admin/shifts') {
                const { from, to } = dates(url);
                return json(await db.shift.findMany({ where: { tenantId, closedAt: { gte: from, lt: to } }, include: { user: { select: { name: true } } }, orderBy: { closedAt: 'desc' } }));
            }
            if (!post && route === 'admin/audit') {
                return json(await db.audit.findMany({ where: { tenantId, action: {in:['CANCEL_ORDER','CANCEL_PAYMENT']} }, include: { user: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }));
            }
        }
        throw new AppError(404, 'Ruta no encontrada');
    }
    catch (e) {
        if (e instanceof AppError)
            return json({ error: e.message }, e.status);
        if (e instanceof ZodError)
            return json({ error: e.issues.map(i => i.message).join('; ') }, 400);
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
            return json({ error: 'El registro ya existe o la operación se completó' }, 409);
        if (e instanceof SyntaxError)
            return json({ error: 'Solicitud inválida' }, 400);
        console.error('API error', e instanceof Error ? e.message : 'unknown');
        return json({ error: 'No fue posible completar la operación. Intenta de nuevo.' }, 500);
    }
}
export { handle as GET, handle as POST };

