import {consumeRecipe} from './inventory';
import { Prisma, Role } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { db } from './db';
import { AppError, requireThat } from './errors';
import { settlement, summarize, MAX_CENTS } from './money';
import { orderInput, payInput, adminInput } from './validation';
import { hashPassword } from './password';
import {awardVisit,reverseVisit,purchasePoints,newTicketCode} from './loyalty';
import {quoteDelivery,requestedTime,withDeliveryFee} from './delivery-policy';
import {enqueuePrint} from './thermal';
export type Actor = {
    id: string;
    tenantId: string;
    role: Role;
};
export type Tx = Prisma.TransactionClient;
export function permit(actor: Actor, roles: Role[]) { requireThat(roles.includes(actor.role), 'Acceso denegado', 403); }
// Serialize business mutations per tenant. PostgreSQL READ COMMITTED + row lock protects account lifecycle and cash operations across processes.
export async function locked<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, actor?: Actor): Promise<T> { return db.$transaction(async (tx) => { const row = await tx.$queryRaw<{
    id: string; suspendedAt: Date | null;
}[]> `SELECT id, "suspendedAt" FROM "Tenant" WHERE id=${tenantId} FOR UPDATE`; requireThat(row.length, 'Negocio no encontrado', 404); requireThat(!row[0].suspendedAt,'Negocio suspendido',403); if (actor) {
    const current = await tx.user.findFirst({ where: { id: actor.id, tenantId, active: true } });
    requireThat(current && current.role === actor.role, 'Sesión o permiso inválido', 403);
} return fn(tx); }, { maxWait: 10000, timeout: 20000 }); }
export async function createOrder(tenantId: string, raw: unknown, actor?: Actor) {
    const input = orderInput.parse(raw);
    if (actor) {
        permit(actor, ['ADMIN', 'CASHIER']);
        requireThat(actor.tenantId === tenantId, 'Acceso denegado', 403);
    }
    const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    return locked(tenantId, async (tx) => {
        const previous = await tx.order.findUnique({ where: { tenantId_requestKey: { tenantId, requestKey: input.requestKey } } });
        if (previous) {
            requireThat(previous.requestHash === hash, 'La clave ya corresponde a otro pedido', 409);
            return { folio: previous.folio, token: previous.statusToken };
        }
        const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
        if(input.delivery)requireThat(tenant.deliveryEnabled,'Entrega a domicilio no disponible',409);
        const table = input.mode === 'TABLE' ? await tx.diningTable.findFirst({ where: { tenantId, qrToken: input.tableToken, active: true } }) : null;
        requireThat(input.mode === 'TAKEOUT' || table, 'Mesa no disponible', 404);
        const products = await tx.product.findMany({ where: { tenantId, id: { in: input.items.map(i => i.productId) }, available: true, category: { tenantId, active: true } } });
        const items = input.items.map(i => { const p = products.find(p => p.id === i.productId); requireThat(p, 'Un producto ya no está disponible', 409); return { productId: p.id, name: p.name, unitPrice: p.price, quantity: i.quantity, note: i.note, suggestedBy: !actor && i.suggestedBy && i.suggestedBy !== p.id && input.items.some(x=>x.productId===i.suggestedBy) && products.some(source=>source.id===i.suggestedBy && source.recommendationIds.includes(p.id)) ? i.suggestedBy : null }; });
        let account = table ? await tx.account.findFirst({ where: { tenantId, tableId: table.id, state: 'OPEN' } }) : null;
        if (!account)
            account = await tx.account.create({ data: { tenantId, tableId: table?.id, reference: table?.name ?? input.alias, mode: input.mode, currency: tenant.currency } });
        const deliveryQuote=input.delivery?quoteDelivery(tenant.deliveryZones,input.delivery.postalCode,input.delivery.expectedFee):null;
        if(input.delivery&&deliveryQuote){const {phone,address,instructions,scheduledAt}=input.delivery;await tx.delivery.create({data:{accountId:account.id,phone,address,instructions,...deliveryQuote,scheduledAt:requestedTime(scheduledAt),proofRequired:tenant.deliveryProof}});}
        const existing = await tx.orderItem.findMany({ where: { order: { tenantId, accountId: account.id, state: { not: 'CANCELLED' } } }, select: { unitPrice: true, quantity: true } });
        try {
            withDeliveryFee([...existing, ...items],deliveryQuote?.fee);
        }
        catch {
            throw new AppError(400, 'Importe de cuenta fuera de rango');
        }
        const folio = tenant.nextFolio;
        await tx.tenant.update({ where: { id: tenantId }, data: { nextFolio: { increment: 1 } } });
        const order = await tx.order.create({ data: { tenantId, accountId: account.id, folio, alias: input.alias || null, requestKey: input.requestKey, requestHash: hash, items: { create: items } } });
        await enqueuePrint(tx,tenantId,tenant.printSettings,'KITCHEN',order.id,{business:tenant.name,reference:account.reference,folios:[folio],date:order.createdAt,currency:tenant.currency,items,mode:input.delivery?'A domicilio':input.mode==='TABLE'?'En mesa':'Para recoger',scheduled:input.delivery?.scheduledAt?new Date(input.delivery.scheduledAt):null});
        return { folio, token: order.statusToken };
    }, actor);
}
export async function kitchenOrders(actor: Actor) { permit(actor, ['ADMIN', 'KITCHEN']); return db.order.findMany({ where: { tenantId: actor.tenantId, state: { not: 'CANCELLED' }, account: { tenantId: actor.tenantId, state: 'OPEN' } }, select: { id: true, accountId: true, folio: true, alias: true, state: true, createdAt: true, preparingAt: true, readyAt: true, items: { select: { id: true, name: true, quantity: true, note: true } }, account: { select: { reference: true, mode: true,delivery:{select:{state:true,scheduledAt:true}} } } }, orderBy: { createdAt: 'asc' } }); }
export async function advanceOrder(actor: Actor, orderId: string, state: 'PREPARING' | 'READY') { permit(actor, ['ADMIN', 'KITCHEN']); return locked(actor.tenantId, async (tx) => { const order = await tx.order.findFirst({ where: { id: orderId, tenantId: actor.tenantId, account: { state: 'OPEN' } } }); requireThat(order, 'Orden no encontrada', 404); if (order.state === state)
    return { id: order.id, state: order.state }; requireThat((order.state === 'NEW' && state === 'PREPARING') || (order.state === 'PREPARING' && state === 'READY'), 'Transición no permitida', 409); if(state==='READY')await consumeRecipe(tx,actor,order.id,order.folio); return tx.order.update({ where: { id: order.id }, data: { state, ...(state === 'PREPARING' ? {preparingAt:new Date()} : {readyAt:new Date()}) }, select: { id: true, state: true } }); }, actor); }
export async function kitchenMetrics(actor: Actor) {
    permit(actor,['ADMIN','KITCHEN']);
    const since=new Date(Date.now()-86400000);
    const rows=await db.order.findMany({where:{tenantId:actor.tenantId,state:'READY',readyAt:{gte:since},account:{tenantId:actor.tenantId,state:{not:'CANCELLED'}}},select:{createdAt:true,preparingAt:true,readyAt:true}});
    const durations=rows.flatMap(o=>o.preparingAt&&o.readyAt&&o.readyAt>=o.preparingAt?[o.readyAt.getTime()-o.preparingAt.getTime()]:[]);
    return {completed:rows.length,measured:durations.length,averageMinutes:durations.length?Math.round(durations.reduce((a,b)=>a+b,0)/durations.length/6000)/10:null};
}
export async function accounts(actor: Actor) { permit(actor, ['ADMIN', 'CASHIER']); return db.account.findMany({ where: { tenantId: actor.tenantId, state: 'OPEN' }, include: { orders: { select: { id: true, folio: true, alias: true, state: true, createdAt: true, items: true }, orderBy: { folio: 'asc' } } }, orderBy: { createdAt: 'asc' } }); }
export async function openShift(actor: Actor, opening: number) { permit(actor, ['ADMIN', 'CASHIER']); requireThat(Number.isInteger(opening) && opening >= 0 && opening <= MAX_CENTS, 'Fondo inválido'); return locked(actor.tenantId, async (tx) => { const previous = await tx.shift.findFirst({ where: { tenantId: actor.tenantId, userId: actor.id, closedAt: null } }); requireThat(!previous, 'Ya tienes un turno abierto', 409); const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } }); return tx.shift.create({ data: { tenantId: actor.tenantId, userId: actor.id, opening, currency: tenant.currency } }); }, actor); }
export async function pay(actor: Actor, raw: unknown) { permit(actor, ['ADMIN', 'CASHIER']); const input = payInput.parse(raw); return locked(actor.tenantId, async (tx) => { const account = await tx.account.findFirst({ where: { id: input.accountId, tenantId: actor.tenantId }, include: { delivery:true,orders: { include: { items: true } } } }); requireThat(account, 'Cuenta no encontrada', 404); requireThat(account.state === 'OPEN', 'La cuenta ya está cerrada', 409); requireThat(!account.delivery||account.delivery.state==='DELIVERED','Confirma la entrega antes de registrar el cobro',409); const orders = account.orders.filter(o => o.state !== 'CANCELLED'); requireThat(orders.length && orders.every(o => o.state === 'READY'), 'Hay comandas pendientes o no hay productos', 409); const shift = await tx.shift.findFirst({ where: { tenantId: actor.tenantId, userId: actor.id, closedAt: null } }); requireThat(shift, 'Abre un turno antes de cobrar', 409); requireThat(shift.currency === account.currency, 'Moneda incompatible', 409); const total = withDeliveryFee(orders.flatMap(o => o.items),account.delivery?.fee);
 requireThat(!account.delivery?.declaredMethod||account.delivery.declaredMethod===input.method,'El método debe coincidir con lo declarado en reparto',409);
 if(account.delivery?.declaredMethod==='CASH')requireThat(account.delivery.cashCollected===total&&input.received===total,'Confirma el efectivo neto recibido del repartidor, sin registrar cambio adicional',409); requireThat(input.expectedTotal === undefined || input.expectedTotal === total, 'El importe de la cuenta cambió. Revisa el nuevo total.', 409); let amounts; try {
    amounts = settlement(total, input.method, input.received);
}
catch {
    throw new AppError(400, 'Importe recibido insuficiente o inválido');
} ; const tenant=await tx.tenant.findUniqueOrThrow({where:{id:actor.tenantId},select:{name:true,printSettings:true,loyaltyEnabled:true}});const eligible=tenant.loyaltyEnabled?purchasePoints(total-(account.delivery?.fee||0)):0;const loyaltyTicketCode=eligible&&!input.loyaltyCode?newTicketCode():null; const payment = await tx.payment.create({ data: { tenantId: actor.tenantId, accountId: account.id, shiftId: shift.id, userId: actor.id, method: input.method, total, currency: account.currency, loyaltyTicketCode,loyaltyTicketPoints:eligible,...amounts } }); await tx.account.update({ where: { id: account.id }, data: { state: 'PAID', closedAt: new Date() } }); if(input.loyaltyCode)await awardVisit(tx,actor.tenantId,payment.id,input.loyaltyCode,total-(account.delivery?.fee||0));const cashier=await tx.user.findUniqueOrThrow({where:{id:actor.id},select:{name:true}});await enqueuePrint(tx,actor.tenantId,tenant.printSettings,'POS',payment.id,{business:tenant.name,reference:account.reference,folios:orders.map(o=>o.folio),date:payment.createdAt,currency:payment.currency,items:orders.flatMap(o=>o.items),total,fee:account.delivery?.fee,method:payment.method,received:payment.received,change:payment.change,cashier:cashier.name,loyaltyTicketCode:payment.loyaltyTicketCode,loyaltyTicketPoints:payment.loyaltyTicketPoints}); return payment; }, actor); }
export async function currentShift(actor: Actor) { permit(actor, ['ADMIN', 'CASHIER']); const shift = await db.shift.findFirst({ where: { tenantId: actor.tenantId, userId: actor.id, closedAt: null }, include: { payments: true } }); return shift ? { ...shift, totals: summarize(shift.payments, shift.opening) } : null; }
export async function closeShift(actor: Actor, counted: number) { permit(actor, ['ADMIN', 'CASHIER']); requireThat(Number.isInteger(counted) && counted >= 0 && counted <= MAX_CENTS, 'Efectivo inválido'); return locked(actor.tenantId, async (tx) => { const shift = await tx.shift.findFirst({ where: { tenantId: actor.tenantId, userId: actor.id, closedAt: null }, include: { payments: true } }); requireThat(shift, 'No hay turno abierto', 409); const t = summarize(shift.payments, shift.opening); requireThat(t.expected <= 2147483647 && Object.values(t).every(v => v <= 2147483647), 'Turno supera límite contable'); return tx.shift.update({ where: { id: shift.id }, data: { closedAt: new Date(), counted, expected: t.expected, difference: counted - t.expected, cashTotal: t.CASH, cardTotal: t.CARD, transferTotal: t.TRANSFER } }); }, actor); }
export async function cancel(actor: Actor, kind: 'order' | 'payment', targetId: string, reason: string) { permit(actor, ['ADMIN']); requireThat(reason.trim().length >= 5 && reason.length <= 300, 'Motivo requerido'); return locked(actor.tenantId, async (tx) => { if (kind === 'order') {
    const o = await tx.order.findFirst({ where: { id: targetId, tenantId: actor.tenantId, account: { state: 'OPEN' } } });
    requireThat(o && o.state !== 'CANCELLED', 'Orden no cancelable', 409);
    const delivery=await tx.delivery.findUnique({where:{accountId:o.accountId}});requireThat(!delivery||!['OUT','DELIVERED'].includes(delivery.state),'Resuelve la entrega antes de cancelar',409);if(delivery)await tx.delivery.update({where:{id:delivery.id},data:{state:'CANCELLED'}});
    await tx.order.update({ where: { id: o.id }, data: { state: 'CANCELLED' } });await tx.printJob.updateMany({where:{tenantId:actor.tenantId,channel:'KITCHEN',sourceId:o.id,state:{in:['PENDING','FAILED']}},data:{state:'CANCELLED'}});
    const remaining = await tx.order.count({ where: { tenantId: actor.tenantId, accountId: o.accountId, state: { not: 'CANCELLED' } } });
    if (!remaining)
        await tx.account.update({ where: { id: o.accountId }, data: { state: 'CANCELLED', closedAt: new Date() } });
}
else {
    const p = await tx.payment.findFirst({ where: { id: targetId, tenantId: actor.tenantId, voidedAt: null, shift: { closedAt: null } } });
    requireThat(p, 'Solo se anulan cobros del turno aún abierto', 409);
    await tx.payment.update({ where: { id: p.id }, data: { voidedAt: new Date() } });await tx.printJob.updateMany({where:{tenantId:actor.tenantId,channel:'POS',sourceId:p.id,state:{in:['PENDING','FAILED']}},data:{state:'CANCELLED'}});
    await reverseVisit(tx,actor.tenantId,p.id);
    await tx.account.update({ where: { id: p.accountId }, data: { state: 'CANCELLED' } });
} await tx.audit.create({ data: { tenantId: actor.tenantId, userId: actor.id, action: `CANCEL_${kind.toUpperCase()}`, targetId, reason: reason.trim() } }); return { ok: true }; }, actor); }
export async function adminSave(actor: Actor, raw: unknown) {
    permit(actor, ['ADMIN']);
    const input = adminInput.parse(raw);
    const tenantId = actor.tenantId;
    return locked(tenantId, async (tx) => {
        async function assets(paths: (string | null)[]) { for (const path of paths) {
            if (!path)
                continue;
            const asset = await tx.asset.findFirst({ where: { id: path.split('/').pop(), tenantId } });
            requireThat(asset, 'Archivo no pertenece al negocio', 403);
        } }
        switch (input.type) {
            case 'business': {
                await assets([input.logo]);
                if (input.logo) {
                    const asset = await tx.asset.findFirst({ where: { id: input.logo.split('/').pop(), tenantId } });
                    requireThat(asset?.mime.startsWith('image/'), 'El logo debe ser una imagen');
                }
                const t = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
                if (t.currency !== input.currency) {
                    requireThat(!await tx.account.count({ where: { tenantId, state: 'OPEN' } }) && !await tx.shift.count({ where: { tenantId, closedAt: null } }), 'Cierra cuentas y turnos antes de cambiar moneda', 409);
                }
                return tx.tenant.update({ where: { id: tenantId }, data: { name: input.name, color: input.color, currency: input.currency, logo: input.logo, ...(input.menuAccent !== undefined ? {menuAccent:input.menuAccent}:{}), ...(input.menuWelcome !== undefined ? {menuWelcome:input.menuWelcome}:{}), ...(input.menuFeatured !== undefined ? {menuFeatured:input.menuFeatured}:{}) } });
            }
            case 'category': {
                const { id, ...data } = input;
                const values = { name: data.name, position: data.position, active: data.active };
                if (id) {
                    requireThat(await tx.category.findFirst({ where: { id, tenantId } }), 'Categoría no encontrada', 404);
                    return tx.category.update({ where: { id }, data: values });
                }
                return tx.category.create({ data: { tenantId, ...values } });
            }
            case 'table': {
                const values = { name: input.name, active: input.active };
                if (input.id) {
                    requireThat(await tx.diningTable.findFirst({ where: { id: input.id, tenantId } }), 'Mesa no encontrada', 404);
                    if (!input.active)
                        requireThat(!await tx.account.count({ where: { tenantId, tableId: input.id, state: 'OPEN' } }), 'La mesa tiene una cuenta activa', 409);
                    return tx.diningTable.update({ where: { id: input.id }, data: values });
                }
                return tx.diningTable.create({ data: { tenantId, ...values } });
            }
            case 'product': {
                requireThat(await tx.category.findFirst({ where: { id: input.categoryId, tenantId } }), 'Categoría no encontrada', 404);
                const packaged = input.photos.filter(path=>path.startsWith('/la-central/'));
                if (packaged.length) {
                    const current = input.id ? await tx.product.findFirst({where:{tenantId,id:input.id},select:{photos:true}}) : null;
                    requireThat(current && packaged.every(path=>current.photos.includes(path)), 'Imagen ajena al producto',403);
                }
                if (input.id?.startsWith('pastry-') && input.available)
                    requireThat(input.price > 0, 'Define el precio del postre antes de habilitarlo');
                await assets([...input.photos.filter(path=>!packaged.includes(path)), input.video]);
                for (const path of input.photos) {
                    if(packaged.includes(path))continue;
                    requireThat(await tx.asset.findFirst({ where: { tenantId, id: path.split('/').pop(), mime: { startsWith: 'image/' } } }), 'Foto inválida');
                }
                if (input.video)
                    requireThat(await tx.asset.findFirst({ where: { tenantId, id: input.video.split('/').pop(), mime: { startsWith: 'video/' } } }), 'Video inválido');
                const { type: _, id, ...values } = input;
                void _;
                if(input.recommendationIds !== undefined){const ids=[...new Set(input.recommendationIds)];requireThat(!id || !ids.includes(id),'No puedes recomendar el mismo producto');requireThat(await tx.product.count({where:{tenantId,id:{in:ids}}})===ids.length,'Complemento no pertenece al negocio',403);values.recommendationIds=ids;}
                if (id) {
                    requireThat(await tx.product.findFirst({ where: { id, tenantId } }), 'Producto no encontrado', 404);
                    return tx.product.update({ where: { id }, data: values });
                }
                return tx.product.create({ data: { tenantId, ...values } });
            }
            case 'user': {
                const { id, password } = input;
                const values = { name: input.name, email: input.email, role: input.role, active: input.active };
                if (id) {
                    requireThat(await tx.user.findFirst({ where: { id, tenantId } }), 'Usuario no encontrado', 404);
                    requireThat(id !== actor.id || (input.active && input.role === 'ADMIN'), 'No puedes desactivar tu propio acceso');
                    if(!input.active||input.role!=='DRIVER')requireThat(!await tx.delivery.count({where:{driverId:id,account:{tenantId,state:'OPEN'},state:{in:['ASSIGNED','OUT']}}}),'El repartidor tiene entregas activas',409);
                    if (!input.active || input.role === 'KITCHEN' || input.role==='DRIVER')
                        requireThat(!await tx.shift.count({ where: { tenantId, userId: id, closedAt: null } }), 'El usuario tiene turno abierto');
                    const u = await tx.user.update({ where: { id }, data: { ...values, ...(password ? { passwordHash: hashPassword(password) } : {}) }, select: { id: true, name: true, email: true, role: true, active: true } });
                    return u;
                }
                requireThat(password, 'Contraseña inicial requerida');
                return tx.user.create({ data: { tenantId, ...values, passwordHash: hashPassword(password) }, select: { id: true, name: true, email: true, role: true, active: true } });
            }
        }
    }, actor);
}
export async function sales(actor: Actor, from: Date, to: Date) { permit(actor, ['ADMIN']); return db.payment.findMany({ where: { tenantId: actor.tenantId, voidedAt: null, account: { state: 'PAID' }, createdAt: { gte: from, lt: to } }, include: { account: { select: { reference: true } }, user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }); }
export async function suggestedSales(actor: Actor, from: Date, to: Date) { permit(actor,['ADMIN']); const rows=await db.payment.findMany({where:{tenantId:actor.tenantId,voidedAt:null,account:{tenantId:actor.tenantId,state:'PAID'},createdAt:{gte:from,lt:to}},select:{currency:true,account:{select:{orders:{where:{tenantId:actor.tenantId,state:'READY'},select:{items:{where:{suggestedBy:{not:null}},select:{name:true,unitPrice:true,quantity:true}}}}}}}}); const totals=new Map<string,{currency:string;total:number;units:number;accounts:number}>(); for(const row of rows){const items=row.account.orders.flatMap(o=>o.items);if(!items.length)continue;const t=totals.get(row.currency) || {currency:row.currency,total:0,units:0,accounts:0};t.total+=items.reduce((n,i)=>n+i.unitPrice*i.quantity,0);t.units+=items.reduce((n,i)=>n+i.quantity,0);t.accounts++;totals.set(row.currency,t);}return [...totals.values()]; }
export type OrderInput = z.infer<typeof orderInput>;

