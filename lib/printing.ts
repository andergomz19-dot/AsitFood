import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db} from './db';
import {locked,permit,type Actor} from './operations';
import {requireThat} from './errors';
import {printSettingsSchema,ticketText} from './thermal';
const channel=z.enum(['POS','KITCHEN']);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function allowed(a:Actor,c:'POS'|'KITCHEN'){permit(a,c==='POS'?['ADMIN','CASHIER']:['ADMIN','KITCHEN'])}
export async function printingStatus(a:Actor){permit(a,['ADMIN','CASHIER','KITCHEN']);const channels=a.role==='ADMIN'?['POS','KITCHEN'] as const:a.role==='CASHIER'?['POS'] as const:['KITCHEN'] as const;const tenant=await db.tenant.findUniqueOrThrow({where:{id:a.tenantId},select:{printSettings:true}});const settings=printSettingsSchema.parse(tenant.printSettings);const [stations,jobs]=await Promise.all([db.printStation.findMany({where:{tenantId:a.tenantId,channel:{in:[...channels]}},select:{channel:true,lastSeen:true}}),db.printJob.findMany({where:{tenantId:a.tenantId,channel:{in:[...channels]}},select:{id:true,channel:true,sourceId:true,state:true,attempts:true,message:true,createdAt:true,updatedAt:true},orderBy:{createdAt:'desc'},take:50})]);return {settings,stations,jobs};}
const command=z.discriminatedUnion('action',[z.object({action:z.literal('save'),settings:printSettingsSchema}).strict(),z.object({action:z.literal('pair'),channel}).strict(),z.object({action:z.literal('test'),channel}).strict(),z.object({action:z.literal('retry'),id:z.string().min(1).max(100),confirm:z.literal(true)}).strict(),z.object({action:z.literal('cancel'),id:z.string().min(1).max(100)}).strict()]);
export async function printingChange(a:Actor,raw:unknown){const v=command.parse(raw);return locked(a.tenantId,async tx=>{
 const t=await tx.tenant.findUniqueOrThrow({where:{id:a.tenantId}});const settings=printSettingsSchema.parse(t.printSettings);
 if(v.action==='save'){permit(a,['ADMIN']);await tx.tenant.update({where:{id:a.tenantId},data:{printSettings:v.settings}});return {ok:true};}
 if(v.action==='pair'){permit(a,['ADMIN']);const token=randomBytes(32).toString('hex');await tx.printStation.upsert({where:{tenantId_channel:{tenantId:a.tenantId,channel:v.channel}},create:{tenantId:a.tenantId,channel:v.channel,tokenHash:hash(token)},update:{tokenHash:hash(token),lastSeen:null}});return {ok:true,token};}
 if(v.action==='test'){allowed(a,v.channel);const p=settings[v.channel];await tx.printJob.create({data:{tenantId:a.tenantId,channel:v.channel,sourceId:'test:'+randomUUID(),paper:p.paper,cut:p.cut,text:ticketText(v.channel,p,{business:t.name,reference:'PRUEBA - SIN VALOR',folios:[0],date:new Date(),currency:t.currency,items:[{name:'Producto de prueba',quantity:2,unitPrice:1250,note:'Nota de prueba'}],total:2500,method:'CASH',received:3000,change:500})}});return {ok:true};}
 const job=await tx.printJob.findFirst({where:{id:v.id,tenantId:a.tenantId}});requireThat(job,'Trabajo no encontrado',404);allowed(a,job.channel);
 if(v.action==='cancel'){requireThat(['PENDING','FAILED'].includes(job.state),'Solo se cancela impresión pendiente o fallida',409);await tx.printJob.update({where:{id:job.id},data:{state:'CANCELLED',claimId:null}});return {ok:true};}
 requireThat(job.state==='FAILED'||job.state==='SENT'||(job.state==='SENDING'&&+job.updatedAt<Date.now()-120000),'Trabajo todavía en proceso o no reimprimible',409);
 if(!job.sourceId.startsWith('test:')){if(job.channel==='POS')requireThat(await tx.payment.count({where:{id:job.sourceId,tenantId:a.tenantId,voidedAt:null}}),'Cobro anulado',409);else requireThat(await tx.order.count({where:{id:job.sourceId,tenantId:a.tenantId,state:{not:'CANCELLED'}}}),'Comanda cancelada',409);}
 await tx.printJob.update({where:{id:job.id},data:{state:'PENDING',claimId:null,message:'Reimpresión autorizada; puede duplicar papel'}});await tx.audit.create({data:{tenantId:a.tenantId,userId:a.id,action:'PRINT_RETRY',targetId:job.id,reason:'Reimpresión manual confirmada'}});return {ok:true};
 },a)}
const agentCommand=z.discriminatedUnion('action',[z.object({action:z.literal('claim')}).strict(),z.object({action:z.literal('ack'),id:z.string().min(1).max(100),claimId:z.string().uuid(),ok:z.boolean(),message:z.string().max(200).optional()}).strict()]);
export async function agentRequest(token:string,raw:unknown){
 requireThat(/^[a-f0-9]{64}$/.test(token),'Estación no autorizada',401);
 const tokenHash=hash(token);const first=await db.printStation.findUnique({where:{tokenHash},select:{tenantId:true}});requireThat(first,'Estación no autorizada',401);
 const v=agentCommand.parse(raw);
 return locked(first.tenantId,async tx=>{
 const station=await tx.printStation.findUnique({where:{tokenHash}});requireThat(station,'Estación no autorizada',401);
 await tx.printStation.update({where:{id:station.id},data:{lastSeen:new Date()}});
 if(v.action==='ack'){const n=await tx.printJob.updateMany({where:{id:v.id,tenantId:station.tenantId,channel:station.channel,claimId:v.claimId,state:'SENDING'},data:{state:v.ok?'SENT':'FAILED',message:v.ok?'Enviado al dispositivo o spooler; no confirma papel':(v.message||'Fallo de envío; verificar antes de reimprimir')}});requireThat(n.count===1,'Trabajo no asignado',409);return {ok:true};}
 const job=await tx.printJob.findFirst({where:{tenantId:station.tenantId,channel:station.channel,state:'PENDING'},orderBy:{createdAt:'asc'}});if(!job)return {job:null};
 const claimId=randomUUID();await tx.printJob.update({where:{id:job.id},data:{state:'SENDING',claimId,attempts:{increment:1}}});return {job:{id:job.id,claimId,text:job.text,paper:job.paper,cut:job.cut}};
 });
}

export async function thermalReceipt(a:Actor,id:string){
 allowed(a,'POS');
 const p=await db.payment.findFirst({where:{id,tenantId:a.tenantId},include:{user:{select:{name:true}},tenant:{select:{name:true,printSettings:true}},account:{include:{delivery:{select:{fee:true}},orders:{where:{state:{not:'CANCELLED'}},include:{items:true}}}}}});
 requireThat(p,'Comprobante no encontrado',404);
 const existing=await db.printJob.findUnique({where:{tenantId_channel_sourceId:{tenantId:a.tenantId,channel:'POS',sourceId:p.id}}});
 const profile=printSettingsSchema.parse(p.tenant.printSettings).POS;
 const text=existing?.text||ticketText('POS',profile,{business:p.tenant.name,reference:p.account.reference,folios:p.account.orders.map(o=>o.folio),date:p.createdAt,currency:p.currency,items:p.account.orders.flatMap(o=>o.items),fee:p.account.delivery?.fee,total:p.total,method:p.method,received:p.received,change:p.change,cashier:p.user.name,loyaltyTicketCode:p.loyaltyTicketCode,loyaltyTicketPoints:p.loyaltyTicketPoints});
 return {text:(p.voidedAt?'*** COBRO ANULADO ***\n':'')+text,paper:existing?.paper||profile.paper,queued:!!existing};
}
