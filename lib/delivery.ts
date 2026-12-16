import {z} from 'zod';
import {db} from './db';
import {locked,permit,type Actor} from './operations';
import {requireThat} from './errors';
import {id} from './validation';
import {zonesSchema,withDeliveryFee,proofCode} from './delivery-policy';
import {money} from './validation';
const command=z.discriminatedUnion('action',[z.object({action:z.literal('assign'),id,driverId:id}).strict(),z.object({action:z.literal('depart'),id}).strict(),z.object({action:z.literal('deliver'),id,code:z.string().regex(/^[A-F0-9]{8}$/).optional(),method:z.enum(['CASH','CARD','TRANSFER']).optional(),cash:money.optional()}).strict(),z.object({action:z.literal('location'),id,latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict(),z.object({action:z.literal('fail'),id,reason:z.string().trim().min(5).max(300)}).strict()]);
export async function deliveryBoard(a:Actor){
 permit(a,['ADMIN','CASHIER','DRIVER']);
 const driver=a.role==='DRIVER';
 const [tenant,drivers,rows]=await Promise.all([db.tenant.findUniqueOrThrow({where:{id:a.tenantId},select:{deliveryEnabled:true,deliveryZones:true,deliveryProof:true,currency:true}}),driver?Promise.resolve([]):db.user.findMany({where:{tenantId:a.tenantId,role:'DRIVER',active:true},select:{id:true,name:true},orderBy:{name:'asc'}}),db.delivery.findMany({where:{account:{tenantId:a.tenantId,state:'OPEN'},state:{not:'CANCELLED'},...(driver?{driverId:a.id}: {})},include:{account:{select:{id:true,reference:true,currency:true,createdAt:true,orders:{where:{state:{not:'CANCELLED'}},select:{folio:true,state:true,items:{select:{name:true,quantity:true,unitPrice:true}}}}}}},orderBy:{id:'desc'}})]);
 const since=new Date(Date.now()-86400000);const completed=await db.delivery.findMany({where:{account:{tenantId:a.tenantId,state:'PAID'},deliveredAt:{gte:since},...(driver?{driverId:a.id}:{})},select:{driverId:true,deliveredAt:true,departedAt:true}});const performance=drivers.map(u=>{const delivered=completed.filter(d=>d.driverId===u.id);const durations=delivered.flatMap(d=>d.departedAt&&d.deliveredAt?[+d.deliveredAt-+d.departedAt]:[]);return {id:u.id,name:u.name,completed:delivered.length,averageMinutes:durations.length?Math.round(durations.reduce((n,d)=>n+d,0)/durations.length/60000):null};});return {enabled:tenant.deliveryEnabled,zones:driver?[]:zonesSchema.parse(tenant.deliveryZones),proof:tenant.deliveryProof,currency:tenant.currency,drivers,performance,rows:rows.map(d=>({...d,total:withDeliveryFee(d.account.orders.flatMap(o=>o.items),d.fee),ready:d.account.orders.length>0&&d.account.orders.every(o=>o.state==='READY')}))};
}
export async function setDeliveryEnabled(a:Actor,enabled:boolean){permit(a,['ADMIN']);return locked(a.tenantId,async tx=>{await tx.tenant.update({where:{id:a.tenantId},data:{deliveryEnabled:enabled}});await tx.audit.create({data:{tenantId:a.tenantId,userId:a.id,action:'DELIVERY_SETTINGS',targetId:a.tenantId,reason:enabled?'Habilitado':'Deshabilitado para nuevos pedidos'}});return {ok:true}},a)}
export async function setDeliveryPolicy(a:Actor,raw:unknown){permit(a,['ADMIN']);const v=z.object({zones:zonesSchema,proof:z.boolean()}).strict().parse(raw);return locked(a.tenantId,async tx=>{await tx.tenant.update({where:{id:a.tenantId},data:{deliveryZones:v.zones,deliveryProof:v.proof}});await tx.audit.create({data:{tenantId:a.tenantId,userId:a.id,action:'DELIVERY_POLICY',targetId:a.tenantId,reason:'Zonas: '+v.zones.length+'; Código: '+v.proof}});return {ok:true}},a)}
export async function deliveryChange(a:Actor,raw:unknown){
 permit(a,['ADMIN','CASHIER','DRIVER']);const v=command.parse(raw);
 return locked(a.tenantId,async tx=>{
 const d=await tx.delivery.findFirst({where:{id:v.id,account:{tenantId:a.tenantId,state:'OPEN'}},include:{account:{include:{orders:{where:{state:{not:'CANCELLED'}},select:{state:true,statusToken:true,items:{select:{unitPrice:true,quantity:true}}}}}}}});
 requireThat(d,'Entrega no encontrada',404);
 const dispatch=a.role!=='DRIVER';
 requireThat(dispatch||d.driverId===a.id,'Entrega no asignada a tu usuario',403);
 if(v.action==='assign'){
  requireThat(dispatch,'Solo caja o administración asignan repartidores',403);
  requireThat(['WAITING','ASSIGNED','FAILED'].includes(d.state),'No se puede reasignar una entrega en camino o terminada',409);
  requireThat(await tx.user.findFirst({where:{id:v.driverId,tenantId:a.tenantId,role:'DRIVER',active:true}}),'Repartidor no disponible',404);
  await tx.delivery.update({where:{id:d.id},data:{state:'ASSIGNED',driverId:v.driverId,assignedAt:new Date(),departedAt:null,deliveredAt:null,failureReason:null,latitude:null,longitude:null,locationAt:null}});
 }else if(v.action==='depart'){
  requireThat(d.state==='ASSIGNED'&&d.driverId,'Asigna un repartidor primero',409);
  requireThat(d.account.orders.length&&d.account.orders.every(o=>o.state==='READY'),'La cocina debe terminar el pedido',409);
  await tx.delivery.update({where:{id:d.id},data:{state:'OUT',departedAt:new Date()}});
 }else if(v.action==='deliver'){
  requireThat(d.state==='OUT','El pedido debe estar en camino',409);
  requireThat(!d.proofRequired||v.method,'Indica el método recibido',400);const token=d.account.orders[0]?.statusToken;requireThat(!d.proofRequired||(token&&v.code===proofCode(token)),'Código de entrega incorrecto',409);
  const total=withDeliveryFee(d.account.orders.flatMap(o=>o.items),d.fee);requireThat(v.method!=='CASH'||v.cash===total,'El efectivo neto debe coincidir con el total del pedido',409);requireThat(v.cash===undefined||v.method==='CASH','Efectivo solo para método efectivo',400);
  await tx.delivery.update({where:{id:d.id},data:{state:'DELIVERED',deliveredAt:new Date(),proofVerifiedAt:d.proofRequired?new Date():null,declaredMethod:v.method??null,cashCollected:v.method==='CASH'?v.cash:null,latitude:null,longitude:null,locationAt:null}});
 }else if(v.action==='location'){
  requireThat(a.role==='DRIVER'&&d.state==='OUT','Ubicación solo para tu entrega en camino',403);await tx.delivery.update({where:{id:d.id},data:{latitude:v.latitude,longitude:v.longitude,locationAt:new Date()}});return {ok:true};
 }else{
  requireThat(d.state==='OUT','Solo se reportan incidencias en camino',409);
  await tx.delivery.update({where:{id:d.id},data:{state:'FAILED',failureReason:v.reason,latitude:null,longitude:null,locationAt:null}});
 }
 await tx.audit.create({data:{tenantId:a.tenantId,userId:a.id,action:'DELIVERY_'+v.action.toUpperCase(),targetId:d.id,reason:v.action==='fail'?v.reason:v.action==='assign'?v.driverId:'Cambio de estado'}});
 return {ok:true};
 },a);
}
