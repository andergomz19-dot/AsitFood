import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { db } from '../lib/db';
import { hashPassword } from '../lib/password';
import { upload } from '../lib/storage';
import { accounts, adminSave, advanceOrder, cancel, closeShift, createOrder, kitchenOrders, openShift, pay, sales, type Actor } from '../lib/operations';

const catalog: { name: string; items: [string, number, string][] }[] = [
  {name:'Tacos',items:[
    ['Taco al pastor',2500,'Cerdo marinado, piña, cebolla y cilantro.'],
    ['Taco de bistec',3000,'Res a la plancha con cebolla y cilantro.'],
    ['Taco de suadero',2800,'Suadero dorado con tortilla de maíz.'],
    ['Taco de longaniza',2800,'Longaniza dorada y salsa de la casa.'],
    ['Taco campechano',3500,'Bistec y longaniza en tortilla de maíz.'],
    ['Taco de lengua',4200,'Lengua de res con cilantro y cebolla.'],
    ['Taco de tripa',3800,'Tripa dorada con salsa al gusto.']]},
  {name:'Especialidades',items:[
    ['Gringa al pastor',6000,'Tortilla de harina, queso fundido y pastor.'],
    ['Quesadilla',4500,'Tortilla de maíz con queso fundido.'],
    ['Volcán de bistec',5000,'Tostada crujiente con bistec y queso.'],
    ['Alambre Papuchos',14500,'Bistec, tocino, pimientos, cebolla y queso.'],
    ['Torta de pastor',8500,'Telera con pastor, aguacate y cebolla.'],
    ['Papas con queso',6500,'Papas asadas con queso y crema.']]},
  {name:'Combos',items:[
    ['Combo taquero',12500,'Cinco tacos al pastor.'],
    ['Combo individual',14500,'Tres tacos de bistec, agua y quesadilla.'],
    ['Paquete familiar',39900,'Diez tacos variados, dos gringas y dos aguas.']]},
  {name:'Bebidas',items:[
    ['Agua de horchata',3000,'Agua fresca de arroz y canela, 500 ml.'],
    ['Agua de jamaica',3000,'Agua fresca de jamaica, 500 ml.'],
    ['Refresco',2500,'Refresco de 355 ml.'],
    ['Agua natural',2000,'Botella de agua de 600 ml.']]},
  {name:'Extras y postres',items:[
    ['Guacamole',4000,'Aguacate, limón y pico de gallo.'],
    ['Cebollitas asadas',3000,'Orden de cebollitas con limón.'],
    ['Flan casero',4500,'Flan de vainilla con caramelo.'],
    ['Arroz con leche',4000,'Postre de arroz con canela.']]}
];
const slug = 'los-papuchos';
const password = process.env.DEMO_PASSWORD;
const key = (n: number) => 'df16f00d-2026-4000-8000-' + String(n).padStart(12,'0');

async function main() {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'QA' || process.env.RAILWAY_PROJECT_NAME !== 'ASIT FOOD') throw new Error('Simulación exclusiva de ASIT FOOD QA');
  assert(password && password.length >= 16, 'DEMO_PASSWORD requerido');
  let tenant = await db.tenant.findUnique({where:{slug}});
  if (!tenant) {
    tenant = await db.$transaction(async tx => {
      const t = await tx.tenant.create({data:{slug,name:'Taquería Los Papuchos',color:'#202020',currency:'MXN',
        tables:{create:Array.from({length:10},(_,i)=>({name:'Mesa '+String(i+1).padStart(2,'0')}))},
        users:{create:[
          {name:'Administrador Papuchos',email:'admin@papuchos.demo.test',role:'ADMIN',passwordHash:hashPassword(password)},
          {name:'Cocina Papuchos',email:'cocina@papuchos.demo.test',role:'KITCHEN',passwordHash:hashPassword(password)},
          {name:'Caja Papuchos',email:'caja@papuchos.demo.test',role:'CASHIER',passwordHash:hashPassword(password)},
          {name:'Caja 2 Papuchos',email:'caja2@papuchos.demo.test',role:'CASHIER',passwordHash:hashPassword(password)}
        ]}}});
      for (const [position,group] of catalog.entries()) {
        const c = await tx.category.create({data:{tenantId:t.id,name:group.name,position}});
        await tx.product.createMany({data:group.items.map(([name,price,description])=>({tenantId:t.id,categoryId:c.id,name,price,description,available:name!=='Taco de lengua'}))});
      }
      return t;
    });
  }
  const t = tenant;
  const users = await db.user.findMany({where:{tenantId:t.id}});
  const actor = (email:string):Actor => {const u=users.find(u=>u.email===email);assert(u);return {id:u.id,tenantId:t.id,role:u.role};};
  const admin=actor('admin@papuchos.demo.test'), kitchen=actor('cocina@papuchos.demo.test'), cash=actor('caja@papuchos.demo.test'), cash2=actor('caja2@papuchos.demo.test');
  if (!t.logo) {
    const bytes = await readFile('scripts/fixtures/papuchos-logo.webp');
    const asset = await upload(t.id,new File([new Uint8Array(bytes)],'papuchos-logo.webp',{type:'image/webp'}));
    await adminSave(admin,{type:'business',name:t.name,color:t.color,currency:t.currency,logo:asset.url});
    console.log('PAPUCHOS: logo cargado en S3 y vinculado');
  }
  if(await db.order.count({where:{tenantId:t.id}})) {
    console.log('PAPUCHOS: ya hay comandas; no se duplican datos ni se modifican ventas existentes');
    return;
  }
  const products=await db.product.findMany({where:{tenantId:t.id}});
  const tables=await db.diningTable.findMany({where:{tenantId:t.id},orderBy:{name:'asc'}});
  const product=(name:string)=>{const p=products.find(p=>p.name===name);assert(p);return p;};
  const line=(name:string,quantity:number,note='')=>({productId:product(name).id,quantity,note});
  const tableOrder=(n:number,idx:number,items:ReturnType<typeof line>[],alias='')=>({requestKey:key(n),mode:'TABLE',tableToken:tables[idx].qrToken,alias,items});
  const takeout=(n:number,alias:string,items:ReturnType<typeof line>[])=>({requestKey:key(n),mode:'TAKEOUT',alias,items});
  async function finish(folio:number) {
    const o=await db.order.findFirstOrThrow({where:{tenantId:t.id,folio}});
    await advanceOrder(kitchen,o.id,'PREPARING');await advanceOrder(kitchen,o.id,'READY');
  }
  async function accountFor(folio:number){const a=(await accounts(cash)).find(a=>a.orders.some(o=>o.folio===folio));assert(a);return a;}
  const r1=await createOrder(t.id,tableOrder(1,0,[line('Taco al pastor',5,'Sin cebolla')],'Familia demo'));
  const r2=await createOrder(t.id,tableOrder(2,0,[line('Gringa al pastor',1),line('Agua de horchata',2)],'Familia demo'));
  const a=await accountFor(r1.folio);assert.equal(a.orders.length,2);
  await openShift(cash,10000);await openShift(cash2,10000);
  await assert.rejects(()=>pay(cash,{accountId:a.id,method:'CASH',received:30000}),/pendientes/);
  const pastor=product('Taco al pastor');
  const edit=(price:number)=>({type:'product',id:pastor.id,categoryId:pastor.categoryId,name:pastor.name,description:pastor.description,price,available:true,photos:pastor.photos,video:pastor.video});
  await adminSave(admin,edit(2700));
  await finish(r1.folio);await finish(r2.folio);
  const race=await Promise.allSettled([pay(cash,{accountId:a.id,method:'CASH',received:30000,expectedTotal:24500}),pay(cash2,{accountId:a.id,method:'CASH',received:30000,expectedTotal:24500})]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  const payment=await db.payment.findUniqueOrThrow({where:{accountId:a.id}});assert.equal(payment.total,24500);assert.equal(payment.change,5500);
  await adminSave(admin,edit(2500));
  assert(!(await accounts(cash)).some(x=>x.id===a.id));
  const winner=payment.userId===cash.id?cash:cash2;
  const loser=winner.id===cash.id?cash2:cash;
  const input=takeout(3,'Ana demo',[line('Taco de bistec',3),line('Agua de jamaica',1)]);
  const [r3,retry]=await Promise.all([createOrder(t.id,input),createOrder(t.id,input)]);assert.deepEqual(r3,retry);
  await finish(r3.folio);await pay(winner,{accountId:(await accountFor(r3.folio)).id,method:'CARD'});
  const r4=await createOrder(t.id,tableOrder(4,1,[line('Quesadilla',2),line('Refresco',1)],'Visita demo'));
  await finish(r4.folio);await pay(winner,{accountId:(await accountFor(r4.folio)).id,method:'TRANSFER'});
  const r5=await createOrder(t.id,takeout(5,'Cancelación demo',[line('Flan casero',1)]));
  const o5=await db.order.findFirstOrThrow({where:{tenantId:t.id,folio:r5.folio}});await cancel(admin,'order',o5.id,'Simulación QA de cancelación');
  const close=await closeShift(winner,34500);assert.equal(close.difference,0);assert.equal(close.expected,34500);assert.equal(close.cardTotal,12000);assert.equal(close.transferTotal,11500);
  await closeShift(loser,10000);await openShift(cash,50000);
  const sale=await sales(admin,new Date(0),new Date(Date.now()+60000));assert.equal(sale.length,3);assert.equal(sale.reduce((s,p)=>s+p.total,0),48000);
  const r6=await createOrder(t.id,tableOrder(6,2,[line('Taco campechano',4),line('Agua de horchata',2,'Sin hielo')],'Mesa de amigos demo'));
  const r7=await createOrder(t.id,tableOrder(7,3,[line('Alambre Papuchos',1),line('Refresco',2)],'Familia demo'));
  const o7=await db.order.findFirstOrThrow({where:{tenantId:t.id,folio:r7.folio}});await advanceOrder(kitchen,o7.id,'PREPARING');
  const r8=await createOrder(t.id,takeout(8,'Luis demo',[line('Torta de pastor',2),line('Guacamole',1)]));await finish(r8.folio);
  assert.equal((await kitchenOrders(kitchen)).length,3);
  const other=await db.user.findFirst({where:{tenantId:{not:t.id},role:'ADMIN',active:true}});
  if(other){const foreign={id:other.id,tenantId:other.tenantId,role:other.role};const order=await db.order.findFirstOrThrow({where:{tenantId:t.id,folio:r6.folio}});await assert.rejects(()=>advanceOrder(foreign,order.id,'PREPARING'),/no encontrada/);}
  console.log('PAPUCHOS QA OK: 24 productos, 10 mesas, 4 usuarios; 3 ventas MXN 480, cambio MXN 55, cierre MXN 345 diferencia 0; reintento, concurrencia, precios históricos, cancelación, 3 comandas activas y aislamiento comprobados');
}
main().catch(e=>{console.error('PAPUCHOS QA ERROR:',e instanceof Error?e.message:e);process.exitCode=1;}).finally(()=>db.$disconnect());
