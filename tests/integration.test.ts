import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../lib/db';
import { createOrder, advanceOrder, pay, openShift, closeShift, adminSave, accounts, kitchenOrders, kitchenMetrics, sales, suggestedSales, cancel, type Actor } from '../lib/operations';
import { hashPassword } from '../lib/password';
import {printingChange,printingStatus,agentRequest} from '../lib/printing';
import {deliveryBoard,deliveryChange,setDeliveryEnabled,setDeliveryPolicy} from '../lib/delivery';
import {proofCode} from '../lib/delivery-policy';
import {profileAction,redeem,loyaltySummary} from '../lib/loyalty';
import {locked} from '../lib/operations';
import {businessMetrics} from '../lib/business';
import {extractMenu,publishMenu,validatePhoto} from '../lib/menu-import';
import {requestStudio,applyStudio} from '../lib/ai-studio';
import {onboardingStatus,updateOnboarding} from '../lib/onboarding';
import {masterOverview,masterChange} from '../lib/master';
import {providerFailure} from '../lib/openai-errors';
async function fixture() { const slug = `test-${randomUUID().slice(0, 8)}`; const t = await db.tenant.create({ data: { slug, name: slug, users: { create: [{ name: 'Admin', email: 'a@test.test', passwordHash: hashPassword('test-password'), role: 'ADMIN' }, { name: 'Caja', email: 'c@test.test', passwordHash: hashPassword('test-password'), role: 'CASHIER' }, { name: 'Caja 2', email: 'c2@test.test', passwordHash: hashPassword('test-password'), role: 'CASHIER' }, { name: 'Cocina', email: 'k@test.test', passwordHash: hashPassword('test-password'), role: 'KITCHEN' }] }, tables: { create: { name: 'Mesa 01' } } }, include: { users: true, tables: true } }); const c = await db.category.create({ data: { tenantId: t.id, name: 'Comida' } }); const p = await db.product.create({ data: { tenantId: t.id, categoryId: c.id, name: 'Plato', price: 12000 } }); const q = await db.product.create({ data: { tenantId: t.id, categoryId: c.id, name: 'Postre', price: 12500 } }); const a = (email: string): Actor => { const u = t.users.find(x => x.email === email)!; return { id: u.id, tenantId: t.id, role: u.role }; }; return { t, c, p, q, table: t.tables[0], admin: a('a@test.test'), cash: a('c@test.test'), cash2: a('c2@test.test'), kitchen: a('k@test.test') }; }
const ids: string[] = [];
test.after(async () => { for (const tenantId of ids) {
    await db.$transaction(async (tx) => { await tx.audit.deleteMany({ where: { tenantId } }); await tx.payment.deleteMany({ where: { tenantId } }); await tx.shift.deleteMany({ where: { tenantId } }); await tx.orderItem.deleteMany({ where: { order: { tenantId } } }); await tx.order.deleteMany({ where: { tenantId } }); await tx.account.deleteMany({ where: { tenantId } }); await tx.product.deleteMany({ where: { tenantId } }); await tx.category.deleteMany({ where: { tenantId } }); await tx.diningTable.deleteMany({ where: { tenantId } }); await tx.user.deleteMany({ where: { tenantId } }); await tx.tenant.delete({ where: { id: tenantId } }); });
} await db.$disconnect(); });
async function setup() { const f = await fixture(); ids.push(f.t.id); return f; }
const item = (productId: string) => ({ productId, quantity: 1, note: 'Sin cebolla' });
const tableOrder = (f: Awaited<ReturnType<typeof fixture>>, productId: string) => ({ requestKey: randomUUID(), mode: 'TABLE', tableToken: f.table.qrToken, alias: 'Cliente', items: [item(productId)] });
async function finish(a: Actor) { for (const o of await kitchenOrders(a)) {
    if (o.state === 'NEW')
        await advanceOrder(a, o.id, 'PREPARING');
    if (o.state !== 'READY')
        await advanceOrder(a, o.id, 'READY');
} }
test('dos rondas, cambio exacto, precio histórico, concurrencia y cierre', async () => { const f = await setup(); const a = await createOrder(f.t.id, tableOrder(f, f.p.id)); const b = await createOrder(f.t.id, tableOrder(f, f.q.id)); assert.notEqual(a.folio, b.folio); const [account] = await accounts(f.cash); assert.equal(account.orders.length, 2); await openShift(f.cash, 10000); await openShift(f.cash2, 0); await assert.rejects(() => pay(f.cash, { accountId: account.id, method: 'CASH', received: 30000 }), /pendientes/); await adminSave(f.admin, { type: 'product', id: f.p.id, categoryId: f.c.id, name: f.p.name, description: '', price: 99000, available: true, photos: [], video: null }); await finish(f.kitchen); await assert.rejects(() => pay(f.cash, { accountId: account.id, method: 'CASH', received: 30000, expectedTotal: 24000 }), /cambió/); await assert.rejects(() => pay(f.cash, { accountId: account.id, method: 'CASH', received: 100 }), /insuficiente/); const both = await Promise.allSettled([pay(f.cash, { accountId: account.id, method: 'CASH', received: 30000 }), pay(f.cash2, { accountId: account.id, method: 'CASH', received: 30000 })]); assert.equal(both.filter(x => x.status === 'fulfilled').length, 1); const payment = await db.payment.findUniqueOrThrow({ where: { accountId: account.id } }); assert.equal(payment.total, 24500); assert.equal(payment.change, 5500); assert.equal((await accounts(f.cash)).length, 0); const winner = payment.userId === f.cash.id ? f.cash : f.cash2; const opening = winner.id === f.cash.id ? 10000 : 0; const closed = await closeShift(winner, opening + 24500); assert.equal(closed.expected, opening + 24500); assert.equal(closed.difference, 0); assert.equal((await sales(f.admin, new Date(0), new Date(Date.now() + 1000))).length, 1); await createOrder(f.t.id, tableOrder(f, f.q.id)); assert.notEqual((await accounts(f.cash))[0].id, account.id); });
test('para llevar, idempotencia concurrente y cancelación auditada', async () => { const f = await setup(); const input = { requestKey: randomUUID(), mode: 'TAKEOUT', alias: 'Ana', items: [item(f.p.id)] }; const [a, b] = await Promise.all([createOrder(f.t.id, input), createOrder(f.t.id, input)]); assert.deepEqual(a, b); await assert.rejects(() => createOrder(f.t.id, { ...input, alias: 'Otro' }), /clave/); assert.equal((await accounts(f.cash))[0].reference, 'Ana'); await finish(f.kitchen); await openShift(f.cash, 0); const [account] = await accounts(f.cash); const payment = await pay(f.cash, { accountId: account.id, method: 'CARD' }); await cancel(f.admin, 'payment', payment.id, 'Cliente solicitó cancelación'); assert.equal((await sales(f.admin, new Date(0), new Date(Date.now() + 1000))).length, 0); assert.equal(await db.audit.count({ where: { tenantId: f.t.id, action: 'CANCEL_PAYMENT' } }), 1); assert.equal(await db.payment.count({ where: { tenantId: f.t.id } }), 1); });
test('aislamiento entre restaurantes y permisos', async () => { const a = await setup(), b = await setup(); await createOrder(a.t.id, tableOrder(a, a.p.id)); const [order] = await kitchenOrders(a.kitchen); assert.equal((await kitchenOrders(b.kitchen)).length, 0); assert.equal((await accounts(b.cash)).length, 0); await assert.rejects(() => advanceOrder(b.kitchen, order.id, 'PREPARING'), /no encontrada/); await assert.rejects(() => accounts(a.kitchen), /denegado/); await assert.rejects(() => createOrder(a.t.id, tableOrder(b, b.p.id)), /Mesa/); await assert.rejects(() => createOrder(a.t.id, tableOrder(a, b.p.id)), /producto/); await assert.rejects(() => adminSave(b.admin, { type: 'product', id: a.p.id, categoryId: b.c.id, name: 'Ataque', description: '', price: 0, available: true, photos: [], video: null }), /no encontrado/); await assert.rejects(() => pay(b.cash, { accountId: order.accountId, method: 'CARD' }), /no encontrada/); await assert.rejects(() => pay(a.kitchen, { accountId: order.accountId, method: 'CARD' }), /denegado/); });

test('Fire: preferencias persistentes y aisladas por negocio',async()=>{const a=await setup(),b=await setup();const before=await db.tenant.findUniqueOrThrow({where:{id:b.t.id}});const saved=await adminSave(a.admin,{type:'business',name:a.t.name,color:a.t.color,currency:a.t.currency,logo:null,menuAccent:'#FF7800',menuWelcome:'Bienvenido a nuestra mesa',menuFeatured:false});assert(saved);const current=await db.tenant.findUniqueOrThrow({where:{id:a.t.id}});assert.equal(current.menuAccent,'#FF7800');assert.equal(current.menuWelcome,'Bienvenido a nuestra mesa');assert.equal(current.menuFeatured,false);await adminSave(a.admin,{type:'business',name:a.t.name,color:a.t.color,currency:a.t.currency,logo:null});assert.equal((await db.tenant.findUniqueOrThrow({where:{id:a.t.id}})).menuFeatured,false);assert.deepEqual(await db.tenant.findUniqueOrThrow({where:{id:b.t.id}}),before);await assert.rejects(()=>adminSave(a.kitchen,{type:'business',name:a.t.name,color:a.t.color,currency:a.t.currency,logo:null,menuFeatured:true}),/denegado/);});

test('venta sugerida: relaciones por negocio, atribución histórica, cobro y anulación',async()=>{
    const f=await setup(),other=await setup();
    const edit={type:'product',id:f.p.id,categoryId:f.c.id,name:f.p.name,description:'',price:f.p.price,available:true,photos:[],video:null};
    await assert.rejects(()=>adminSave(f.admin,{...edit,recommendationIds:[other.q.id]}),/no pertenece/);
    await assert.rejects(()=>adminSave(f.admin,{...edit,recommendationIds:[f.p.id]}),/mismo producto/);
    await adminSave(f.admin,{...edit,recommendationIds:[f.q.id]});
    const payload={...tableOrder(f,f.p.id),items:[item(f.p.id),{...item(f.q.id),suggestedBy:f.p.id}]};
    const order=await createOrder(f.t.id,payload);
    assert.deepEqual(await createOrder(f.t.id,payload),order);
    const direct=await createOrder(f.t.id,{requestKey:randomUUID(),mode:'TAKEOUT',alias:'Directo',items:[{...item(f.q.id),suggestedBy:f.p.id}]});
    const directItem=await db.orderItem.findFirstOrThrow({where:{order:{tenantId:f.t.id,folio:direct.folio}}});
    assert.equal(directItem.suggestedBy,null);
    const stored=await db.orderItem.findFirstOrThrow({where:{order:{tenantId:f.t.id,folio:order.folio},productId:f.q.id}});
    assert.equal(stored.suggestedBy,f.p.id);
    const from=new Date(0),to=new Date(Date.now()+60000);
    assert.deepEqual(await suggestedSales(f.admin,from,to),[]);
    await adminSave(f.admin,{type:'product',id:f.q.id,categoryId:f.c.id,name:f.q.name,description:'',price:99900,available:true,photos:[],video:null});
    await adminSave(f.admin,{...edit,recommendationIds:[]});
    await finish(f.kitchen);await openShift(f.cash,0);
    const account=(await accounts(f.cash)).find(a=>a.orders.some(o=>o.folio===order.folio));assert(account);
    const payment=await pay(f.cash,{accountId:account.id,method:'CARD',expectedTotal:24500});
    assert.deepEqual(await suggestedSales(f.admin,from,to),[{currency:'MXN',total:12500,units:1,accounts:1}]);
    assert.deepEqual(await suggestedSales(other.admin,from,to),[]);
    await assert.rejects(()=>suggestedSales(f.kitchen,from,to),/denegado/);
    await cancel(f.admin,'payment',payment.id,'Anulación de prueba');
    assert.deepEqual(await suggestedSales(f.admin,from,to),[]);
});

test('SMART KITCHEN: timestamps persistentes, métricas y aislamiento',async()=>{
 const a=await setup(),b=await setup();const r=await createOrder(a.t.id,tableOrder(a,a.p.id));
 const order=await db.order.findFirstOrThrow({where:{tenantId:a.t.id,folio:r.folio}});
 await advanceOrder(a.kitchen,order.id,'PREPARING');
 const start=await db.order.findUniqueOrThrow({where:{id:order.id}});assert(start.preparingAt);assert.equal(start.readyAt,null);
 await advanceOrder(a.kitchen,order.id,'PREPARING');
 assert.deepEqual((await db.order.findUniqueOrThrow({where:{id:order.id}})).preparingAt,start.preparingAt);
 await advanceOrder(a.kitchen,order.id,'READY');
 const done=await db.order.findUniqueOrThrow({where:{id:order.id}});assert(done.readyAt);assert(done.readyAt>=start.preparingAt);
 assert.equal((await kitchenMetrics(a.kitchen)).completed,1);assert.equal((await kitchenMetrics(a.kitchen)).measured,1);
 assert.equal((await kitchenMetrics(b.admin)).completed,0);await assert.rejects(()=>kitchenMetrics(a.cash),/denegado/);
 await openShift(a.cash,0);await pay(a.cash,{accountId:order.accountId,method:'CARD'});
 assert.equal((await kitchenMetrics(a.kitchen)).completed,1);assert.equal((await kitchenOrders(a.kitchen)).length,0);
});

test('lealtad: visita pagada única, canje y reversión, aislamiento',async()=>{
 const a=await setup(),b=await setup();await db.tenant.update({where:{id:a.t.id},data:{loyaltyEnabled:true,loyaltyPoints:1,loyaltyCost:1,loyaltyReward:'Flan'}});
 const credentials={phone:'+525500000001',password:'Prueba-segura-123'};
 const run=(action:string)=>locked(a.t.id,tx=>profileAction(tx,a.t.id,{...credentials,action,...(action==='register'?{name:'Cliente prueba',consent:true}:{})}));
 const p=await run('register');assert(p.code);assert.equal(p.points,0);
 await assert.rejects(()=>locked(b.t.id,tx=>profileAction(tx,b.t.id,{...credentials,action:'balance'})),/no disponible/);
 await createOrder(a.t.id,tableOrder(a,a.p.id));await finish(a.kitchen);await openShift(a.cash,0);
 const account=(await accounts(a.cash))[0];const payment=await pay(a.cash,{accountId:account.id,method:'CARD',loyaltyCode:p.code});
 assert.equal((await run('balance')).points,5);await assert.rejects(()=>pay(a.cash,{accountId:account.id,method:'CARD',loyaltyCode:p.code}),/cerrada/);
 const r=await run('redeem');assert(r.code);const code=r.code;
 const attempts=await Promise.allSettled([locked(a.t.id,tx=>redeem(tx,a.t.id,code,a.cash.id),a.cash),locked(a.t.id,tx=>redeem(tx,a.t.id,code,a.cash.id),a.cash)]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);assert.equal((await run('balance')).points,4);
 const report=await businessMetrics(a.admin,new Date(0),new Date(Date.now()+60000));assert.equal(report.currencies[0].total,12000);
 await cancel(a.admin,'payment',payment.id,'Anulación de prueba');assert.equal((await run('balance')).points,-1);assert.equal((await loyaltySummary(a.t.id)).redeemed,1);
 assert.equal((await businessMetrics(a.admin,new Date(0),new Date(Date.now()+60000))).currencies.length,0);
});

test('importar menú: extracción simulada, revisión, duplicados y aislamiento',async()=>{
 const a=await setup(),b=await setup();
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0]);
 const fake:typeof fetch=async(_url,init)=>{const req=JSON.parse(String(init?.body));assert.equal(req.store,false);assert.equal(req.input[0].content[1].type,'input_image');return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({items:[{category:'Tacos',name:'Pastor',price:2500,description:'',warning:''},{category:'Tacos',name:'Bistec',price:null,description:'',warning:'Precio ilegible'}],warnings:[]})}]}]}),{status:200})};
 const d=await extractMenu(png,'image/png','MXN','test-only',fake);assert.equal(d.items[0].price,2500);assert.equal(d.items[1].price,null);
 assert.throws(()=>validatePhoto(png,'image/jpeg'),/válida/);
 const data={currency:'MXN',items:[{category:'Tacos',name:'Pastor',description:'',price:2500}]};
 assert.equal((await publishMenu(a.admin,data)).added,1);assert.equal((await publishMenu(a.admin,data)).skipped,1);
 assert.equal((await publishMenu(a.admin,{...data,items:[{...data.items[0],price:9999}]})).skipped,1);
 assert.equal((await db.product.findFirstOrThrow({where:{tenantId:a.t.id,name:'Pastor'}})).price,2500);
 assert.equal(await db.product.count({where:{tenantId:b.t.id,name:'Pastor'}}),0);
 await assert.rejects(()=>publishMenu(a.cash,data),/denegado/);await assert.rejects(()=>publishMenu(a.admin,{...data,currency:'USD'}),/moneda/);
 await assert.rejects(()=>publishMenu(a.admin,{...data,items:[{...data.items[0],price:null}]}));
});

test('AI Studio: proveedor simulado, aprobación, protección de precios y aislamiento',async()=>{
 const a=await setup(),b=await setup();const context={name:a.p.name,description:'',category:'Comida',price:a.p.price,currency:'MXN'};
 const fake:typeof fetch=async(url,init)=>{assert(String(url).endsWith('/responses'));assert.equal(JSON.parse(String(init?.body)).store,false);return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({description:'Disfruta este platillo.',promotion:'',notes:'Revisar presentación'})}]}]}))};
 const result=await requestStudio('description',context,'test-only',fake);assert('description' in result);assert.equal(result.description,'Disfruta este platillo.');
 assert.equal((await db.product.findUniqueOrThrow({where:{id:a.p.id}})).description,'');
 await applyStudio(a.admin,{kind:'description',productId:a.p.id,previous:'',description:'Disfruta este platillo.'});
 const saved=await db.product.findUniqueOrThrow({where:{id:a.p.id}});assert.equal(saved.price,a.p.price);assert.equal(saved.description,'Disfruta este platillo.');
 await assert.rejects(()=>applyStudio(a.admin,{kind:'description',productId:a.p.id,previous:'',description:'Cambio'}),/cambió/);
 await assert.rejects(()=>applyStudio(b.admin,{kind:'description',productId:a.p.id,previous:saved.description,description:'Ajeno'}),/no encontrado/);
 await assert.rejects(()=>applyStudio(a.cash,{kind:'description',productId:a.p.id,previous:saved.description,description:'Caja'}),/denegado/);
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0]);const fakeImage:typeof fetch=async(url,init)=>{assert(String(url).endsWith('/images/generations'));assert.equal(JSON.parse(String(init?.body)).n,1);return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}))};
 const image=await requestStudio('image',context,'test-only',fakeImage);assert('image' in image);assert(image.image.startsWith('data:image/png;base64,'));
 const asset=await db.asset.create({data:{tenantId:a.t.id,key:'test/'+randomUUID(),mime:'image/png',size:png.length}});
 try{const path='/api/media/'+asset.id;await applyStudio(a.admin,{kind:'image',productId:a.p.id,asset:path});await applyStudio(a.admin,{kind:'image',productId:a.p.id,asset:path});const withPhoto=await db.product.findUniqueOrThrow({where:{id:a.p.id}});assert.deepEqual(withPhoto.photos,[path]);assert.deepEqual(withPhoto.aiPhotos,[path]);await assert.rejects(()=>applyStudio(b.admin,{kind:'image',productId:b.p.id,asset:path}),/no pertenece/);}finally{await db.asset.delete({where:{id:asset.id}})}
});

test('onboarding: revisión persistente, requisitos y aislamiento',async()=>{
 const a=await setup(),b=await setup();const start=await onboardingStatus(a.admin);assert.equal(start.steps.filter(s=>s.done).length,0);
 await assert.rejects(()=>updateOnboarding(a.admin,{action:'complete'}),/Completa/);
 await assert.rejects(()=>updateOnboarding(a.cash,{action:'check',step:'identity',checked:true}),/denegado/);
 await db.diningTable.update({where:{id:a.table.id},data:{active:false}});
 await assert.rejects(()=>updateOnboarding(a.admin,{action:'check',step:'tables',checked:true}),/Completa/);
 await updateOnboarding(a.admin,{action:'mode',takeoutOnly:true});
 for(const step of start.steps)await updateOnboarding(a.admin,{action:'check',step:step.key,checked:true});
 const complete=await updateOnboarding(a.admin,{action:'complete'});assert(complete.completedAt);assert(complete.ready);
 assert.equal((await onboardingStatus(b.admin)).steps.filter(s=>s.done).length,0);
 assert.equal(await db.order.count({where:{tenantId:a.t.id}}),0);
 await db.product.updateMany({where:{tenantId:a.t.id},data:{available:false}});
 assert.equal((await onboardingStatus(a.admin)).ready,false);
 await assert.rejects(()=>updateOnboarding(a.admin,{action:'complete'}),/Completa/);
});

test('MASTER CONTROL: alta, permisos, suspensión segura y auditoría',async()=>{
 const a=await setup(),other=await setup();
 const m=await db.masterOperator.create({data:{email:randomUUID()+'@test.test',name:'Operador prueba',passwordHash:hashPassword('Test-only-password')}});
 try{
 await assert.rejects(()=>masterOverview(a.admin.id),/exclusivo/);
 const newSlug='master-'+randomUUID().slice(0,8);
 const created=await masterChange(m.id,{action:'create',slug:newSlug,name:'Nuevo negocio',email:'admin@new.test',password:'Prueba-segura-1234',currency:'MXN',plan:'DEMO'});ids.push(created.tenantId);
 const overview=await masterOverview(m.id);assert(overview.tenants.some(t=>t.id===created.tenantId&&!t.allowAI));
 await masterChange(m.id,{action:'settings',tenantId:a.t.id,plan:'PRO',licenseUntil:'2027-01-01',allowBusiness:false,allowLoyalty:false,allowAI:false});
 assert.equal((await db.tenant.findUniqueOrThrow({where:{id:a.t.id}})).smartBusiness,false);
 assert.equal((await db.tenant.findUniqueOrThrow({where:{id:other.t.id}})).allowAI,true);
 await createOrder(a.t.id,tableOrder(a,a.p.id));await openShift(a.cash,0);
 await assert.rejects(()=>masterChange(m.id,{action:'status',tenantId:a.t.id,suspend:true,reason:'Prueba bloqueo'}),/Cierra/);
 await finish(a.kitchen);const account=(await accounts(a.cash))[0];await pay(a.cash,{accountId:account.id,method:'CARD'});await closeShift(a.cash,0);
 await masterChange(m.id,{action:'status',tenantId:a.t.id,suspend:true,reason:'Prueba suspensión'});
 await assert.rejects(()=>createOrder(a.t.id,tableOrder(a,a.p.id)),/suspendido/);
 await masterChange(m.id,{action:'status',tenantId:a.t.id,suspend:false,reason:'Prueba reactivación'});
 assert.equal((await db.tenant.findUniqueOrThrow({where:{id:a.t.id}})).suspendedAt,null);
 assert.equal(await db.masterAudit.count({where:{operatorId:m.id}}),4);
 }finally{await db.masterAudit.deleteMany({where:{operatorId:m.id}});await db.masterOperator.delete({where:{id:m.id}})}
});

test('OpenAI: diagnóstico seguro de credencial, cuota y modelo',async()=>{
 for(const [status,code,pattern] of [[401,'invalid_api_key',/rechazó la clave/],[429,'insufficient_quota',/saldo o cuota/],[404,'model_not_found',/no tiene acceso/],[400,'invalid_request_error',/parámetros/]] as const){
  await assert.rejects(()=>providerFailure(new Response(JSON.stringify({error:{code,message:'NEVER_SHOW_SECRET'}}),{status}),'test'),e=>e instanceof Error&&pattern.test(e.message)&&!e.message.includes('NEVER_SHOW_SECRET'));
 }
});

test('reparto propio: aislamiento, cocina, entrega y cobro',async()=>{
 const a=await setup(),b=await setup();
 const make=async(t:string)=>{const u=await db.user.create({data:{tenantId:t,email:randomUUID()+'@test.test',name:'Repartidor prueba',role:'DRIVER',passwordHash:hashPassword('test-password')}});return {id:u.id,tenantId:t,role:u.role}};
 const driver=await make(a.t.id),other=await make(a.t.id),foreign=await make(b.t.id);
 const payload={requestKey:randomUUID(),mode:'TAKEOUT',alias:'Cliente',items:[item(a.p.id)],delivery:{phone:'+525500000001',address:'Calle prueba 123',instructions:'',consent:true}};
 await assert.rejects(()=>createOrder(a.t.id,payload),/no disponible/);await setDeliveryEnabled(a.admin,true);
 const result=await createOrder(a.t.id,payload);assert.deepEqual(await createOrder(a.t.id,payload),result);
 const d=(await deliveryBoard(a.cash)).rows[0];assert(d);assert.equal((await deliveryBoard(driver)).rows.length,0);
 await assert.rejects(()=>deliveryChange(a.admin,{action:'assign',id:d.id,driverId:foreign.id}),/no disponible/);
 await deliveryChange(a.admin,{action:'assign',id:d.id,driverId:driver.id});
 assert.equal((await deliveryBoard(driver)).rows.length,1);assert.equal((await deliveryBoard(other)).rows.length,0);
 await assert.rejects(()=>deliveryChange(other,{action:'depart',id:d.id}),/no asignada/);
 await assert.rejects(()=>deliveryChange(driver,{action:'depart',id:d.id}),/cocina/);
 await finish(a.kitchen);await openShift(a.cash,0);
 await assert.rejects(()=>pay(a.cash,{accountId:d.accountId,method:'CARD'}),/entrega/);
 await deliveryChange(driver,{action:'depart',id:d.id});await deliveryChange(driver,{action:'fail',id:d.id,reason:'No localizado'});
 await deliveryChange(a.cash,{action:'assign',id:d.id,driverId:other.id});await deliveryChange(other,{action:'depart',id:d.id});await deliveryChange(other,{action:'deliver',id:d.id});
 await assert.rejects(()=>pay(other,{accountId:d.accountId,method:'CARD'}),/denegado/);
 assert.equal((await pay(a.cash,{accountId:d.accountId,method:'CARD'})).total,12000);
 assert.equal((await deliveryBoard(a.cash)).rows.length,0);
});

test('delivery plus: cobertura, tarifa histórica, código y liquidación',async()=>{
 const a=await setup();const u=await db.user.create({data:{tenantId:a.t.id,email:randomUUID()+'@test.test',name:'Repartidor',role:'DRIVER',passwordHash:hashPassword('test-password')}});const driver={id:u.id,tenantId:a.t.id,role:u.role};
 await setDeliveryEnabled(a.admin,true);await setDeliveryPolicy(a.admin,{zones:[{name:'Centro',postalCodes:['06000'],fee:3000}],proof:true});
 const payload={requestKey:randomUUID(),mode:'TAKEOUT',alias:'Prueba',items:[item(a.p.id)],delivery:{phone:'+525500000001',address:'Calle prueba 123',instructions:'',consent:true,postalCode:'06000',expectedFee:3000}};
 await assert.rejects(()=>createOrder(a.t.id,{...payload,delivery:{...payload.delivery,postalCode:'99999'}}),/cobertura/);
 await assert.rejects(()=>createOrder(a.t.id,{...payload,delivery:{...payload.delivery,expectedFee:0}}),/tarifa/);
 const o=await createOrder(a.t.id,payload);const d=(await deliveryBoard(a.cash)).rows[0];assert.equal(d.total,15000);
 await setDeliveryPolicy(a.admin,{zones:[{name:'Centro',postalCodes:['06000'],fee:5000}],proof:false});
 await deliveryChange(a.admin,{action:'assign',id:d.id,driverId:driver.id});await finish(a.kitchen);await deliveryChange(driver,{action:'depart',id:d.id});
 await deliveryChange(driver,{action:'location',id:d.id,latitude:19.4,longitude:-99.1});
 await assert.rejects(()=>deliveryChange(driver,{action:'deliver',id:d.id,code:'00000000',method:'CASH',cash:15000}),/Código/);
 await deliveryChange(driver,{action:'deliver',id:d.id,code:proofCode(o.token),method:'CASH',cash:15000});
 await openShift(a.cash,0);await assert.rejects(()=>pay(a.cash,{accountId:d.accountId,method:'CARD'}),/método/);
 await assert.rejects(()=>pay(a.cash,{accountId:d.accountId,method:'CASH',received:16000}),/efectivo neto/);
 assert.equal((await pay(a.cash,{accountId:d.accountId,method:'CASH',received:15000})).total,15000);
 assert.equal((await db.delivery.findUniqueOrThrow({where:{id:d.id}})).latitude,null);
});

test('impresion termica: dos destinos, transaccion, idempotencia, aislamiento y confirmacion',async()=>{
 const a=await setup(),b=await setup();
 await printingChange(a.admin,{action:'save',settings:{POS:{enabled:true,paper:58},KITCHEN:{enabled:true,paper:80}}});
 const p=await printingChange(a.admin,{action:'pair',channel:'POS'}),k=await printingChange(a.admin,{action:'pair',channel:'KITCHEN'});
 assert(p.token&&k.token);const input=tableOrder(a,a.p.id);await createOrder(a.t.id,input);await createOrder(a.t.id,input);
 const jobs=(await printingStatus(a.admin)).jobs;assert.equal(jobs.length,1);assert.equal(jobs[0].channel,'KITCHEN');assert.equal((await printingStatus(b.admin)).jobs.length,0);
 const kitchen=await agentRequest(k.token,{action:'claim'});assert(kitchen.job);assert.match(kitchen.job.text,/COMANDA DE COCINA/);assert.equal(kitchen.job.paper,80);
 assert.equal((await agentRequest(p.token,{action:'claim'})).job,null);
 await assert.rejects(()=>agentRequest(p.token!,{action:'ack',id:kitchen.job!.id,claimId:kitchen.job!.claimId,ok:true}),/no asignado/);
 await agentRequest(k.token,{action:'ack',id:kitchen.job.id,claimId:kitchen.job.claimId,ok:true});
 await finish(a.kitchen);await openShift(a.cash,0);const account=(await accounts(a.cash))[0];await pay(a.cash,{accountId:account.id,method:'CASH',received:15000});
 const pos=await agentRequest(p.token,{action:'claim'});assert(pos.job);assert.match(pos.job.text,/TOTAL: MXN 120.00/);assert.match(pos.job.text,/Cambio: MXN 30.00/);assert.equal(pos.job.paper,58);
 await agentRequest(p.token,{action:'ack',id:pos.job.id,claimId:pos.job.claimId,ok:true});assert.equal((await agentRequest(p.token,{action:'claim'})).job,null);
 await assert.rejects(()=>printingChange(a.kitchen,{action:'retry',id:pos.job!.id,confirm:true}),/denegado/);
});

test('lealtad por ticket: cinco puntos por cada cien, un uso, aislamiento y anulacion',async()=>{
 const a=await setup(),b=await setup();await db.tenant.updateMany({where:{id:{in:[a.t.id,b.t.id]}},data:{loyaltyEnabled:true}});
 const credentials={phone:'+525500000009',password:'Prueba-segura-ticket-123'};
 const run=(tenantId:string,action:string,extra:object={})=>locked(tenantId,tx=>profileAction(tx,tenantId,{...credentials,action,...extra}));
 await run(a.t.id,'register',{name:'Cliente A',consent:true});await run(b.t.id,'register',{name:'Cliente B',consent:true});
 await printingChange(a.admin,{action:'save',settings:{POS:{enabled:true},KITCHEN:{enabled:false}}});
 await createOrder(a.t.id,tableOrder(a,a.p.id));await finish(a.kitchen);await openShift(a.cash,0);
 const account=(await accounts(a.cash))[0];const p=await pay(a.cash,{accountId:account.id,method:'CARD'});assert(p.loyaltyTicketCode);assert.equal(p.loyaltyTicketPoints,5);
 const job=await db.printJob.findFirstOrThrow({where:{tenantId:a.t.id,sourceId:p.id,channel:'POS'}});assert(job.text.includes(p.loyaltyTicketCode));
 await assert.rejects(()=>run(b.t.id,'claim',{ticketCode:p.loyaltyTicketCode}),/inválido/);
 const results=await Promise.allSettled([run(a.t.id,'claim',{ticketCode:p.loyaltyTicketCode}),run(a.t.id,'claim',{ticketCode:p.loyaltyTicketCode})]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal((await run(a.t.id,'balance')).points,5);
 await cancel(a.admin,'payment',p.id,'Anulación de prueba');assert.equal((await run(a.t.id,'balance')).points,0);await assert.rejects(()=>run(a.t.id,'claim',{ticketCode:p.loyaltyTicketCode}),/inválido/);
});
