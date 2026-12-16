import {createHash,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {db} from './db';
import {requireThat} from './errors';
import {hashPassword,verifyPassword} from './password';
import type {Prisma} from '@prisma/client';
type Tx=Prisma.TransactionClient;
export const settingsSelect={smartBusiness:true,loyaltyEnabled:true,loyaltyPoints:true,loyaltyCost:true,loyaltyReward:true} as const;
export const settingsInput=z.object({smartBusiness:z.boolean(),loyaltyEnabled:z.boolean(),loyaltyPoints:z.number().int().min(1).max(10),loyaltyCost:z.number().int().min(1).max(1000),loyaltyReward:z.string().trim().min(1).max(100)}).strict();
export const profileInput=z.object({action:z.enum(['register','earn','redeem','balance','claim']),phone:z.string().regex(/^\+[1-9]\d{7,14}$/),password:z.string().min(8).max(128),name:z.string().trim().min(1).max(80).optional(),consent:z.literal(true).optional(),ticketCode:z.string().regex(/^[A-F0-9]{16}$/).optional()}).strict();
export const codeInput=z.string().regex(/^[A-F0-9]{12}$/);
export function purchasePoints(total:number){return Math.max(0,Math.floor(total/10000)*5);}
export function newTicketCode(){return randomBytes(8).toString('hex').toUpperCase();}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const dummy=hashPassword('invalid-loyalty-password');
async function balance(tx:Tx,id:string){return (await tx.loyaltyEntry.aggregate({where:{profileId:id},_sum:{points:true}}))._sum.points||0;}
export async function profileAction(tx:Tx,tenantId:string,raw:unknown){
 const input=profileInput.parse(raw);const tenant=await tx.tenant.findUniqueOrThrow({where:{id:tenantId},select:settingsSelect});requireThat(tenant.loyaltyEnabled,'Programa no disponible',404);
 let p=await tx.loyaltyProfile.findUnique({where:{tenantId_phone:{tenantId,phone:input.phone}}});
 if(input.action==='register'){requireThat(input.consent&&input.name,'Acepta el uso de datos y escribe tu nombre');requireThat(!p,'No se pudo registrar. Si ya tienes perfil, entra con tu contraseña.',409);p=await tx.loyaltyProfile.create({data:{tenantId,phone:input.phone,name:input.name,passwordHash:hashPassword(input.password)}});}
 else {const valid=verifyPassword(input.password,p?.passwordHash||dummy);requireThat(p&&valid,'Datos de acceso incorrectos',401);}
 requireThat(p,'Perfil no disponible',404);let awarded:number|null=null;
 if(input.action==='claim'){
  requireThat(input.ticketCode,'Escribe el código del ticket');
  const payment=await tx.payment.findFirst({where:{tenantId,loyaltyTicketCode:input.ticketCode,voidedAt:null,account:{tenantId,state:'PAID'},loyaltyTicketPoints:{gt:0}},select:{id:true,loyaltyTicketPoints:true}});
  requireThat(payment,'Ticket inválido o compra no elegible',409);
  requireThat(!await tx.loyaltyEntry.findUnique({where:{eventKey:'PAY:'+payment.id}}),'Este ticket ya fue registrado',409);
  await tx.loyaltyEntry.create({data:{profileId:p.id,eventKey:'PAY:'+payment.id,points:payment.loyaltyTicketPoints,kind:'EARN',detail:'Compra registrada con ticket'}});awarded=payment.loyaltyTicketPoints;
 }
 const points=await balance(tx,p.id);
 let code:string|null=null;
 if(input.action==='earn'||input.action==='redeem'||input.action==='register'){
  const kind=input.action==='redeem'?'REDEEM':'EARN';
  if(kind==='REDEEM')requireThat(points>=tenant.loyaltyCost,'Aún no tienes puntos suficientes',409);
  code=randomBytes(6).toString('hex').toUpperCase();await tx.loyaltyProfile.update({where:{id:p.id},data:{codeHash:digest(code),codeKind:kind,codeExpires:new Date(Date.now()+600000)}});
 }
 const history=await tx.loyaltyEntry.findMany({where:{profileId:p.id},select:{id:true,points:true,kind:true,detail:true,createdAt:true},orderBy:{createdAt:'desc'},take:20});return {name:p.name,points,code,cost:tenant.loyaltyCost,reward:tenant.loyaltyReward,perVisit:5,awarded,history};
}
async function consume(tx:Tx,tenantId:string,code:string,kind:string){
 const p=await tx.loyaltyProfile.findFirst({where:{tenantId,codeHash:digest(codeInput.parse(code)),codeKind:kind,codeExpires:{gt:new Date()}}});
 requireThat(p,'Código inválido, usado o vencido',409);
 await tx.loyaltyProfile.update({where:{id:p.id},data:{codeHash:null,codeKind:null,codeExpires:null}});return p;
}
export async function awardVisit(tx:Tx,tenantId:string,paymentId:string,code:string,total:number){
 const t=await tx.tenant.findUniqueOrThrow({where:{id:tenantId},select:settingsSelect});requireThat(t.loyaltyEnabled&&total>0,'El programa requiere un consumo pagado',409);
 const p=await consume(tx,tenantId,code,'EARN');const points=purchasePoints(total);if(points)await tx.loyaltyEntry.create({data:{profileId:p.id,eventKey:'PAY:'+paymentId,points,kind:'EARN',detail:'Consumo pagado'}});return points;
}
export async function reverseVisit(tx:Tx,tenantId:string,paymentId:string){
 const e=await tx.loyaltyEntry.findFirst({where:{eventKey:'PAY:'+paymentId,profile:{tenantId}}});if(e)await tx.loyaltyEntry.create({data:{profileId:e.profileId,eventKey:'VOID:'+paymentId,points:-e.points,kind:'REVERSAL',detail:'Cobro anulado'}});
}
export async function redeem(tx:Tx,tenantId:string,code:string,userId:string){
 const t=await tx.tenant.findUniqueOrThrow({where:{id:tenantId},select:settingsSelect});requireThat(t.loyaltyEnabled,'Programa no disponible',404);
 const p=await consume(tx,tenantId,code,'REDEEM');requireThat(await balance(tx,p.id)>=t.loyaltyCost,'Saldo insuficiente',409);
 const entry=await tx.loyaltyEntry.create({data:{profileId:p.id,eventKey:'REDEEM:'+randomBytes(16).toString('hex'),points:-t.loyaltyCost,kind:'REDEEM',detail:t.loyaltyReward}});
 await tx.audit.create({data:{tenantId,userId,action:'LOYALTY_REDEEM',targetId:entry.id,reason:t.loyaltyReward}});
 return {reward:t.loyaltyReward,points:t.loyaltyCost,balance:await balance(tx,p.id),folio:entry.id};
}
export async function loyaltySummary(tenantId:string){const [profiles,earned,redeemed]=await Promise.all([db.loyaltyProfile.count({where:{tenantId}}),db.loyaltyEntry.aggregate({where:{profile:{tenantId},kind:{in:['EARN','REVERSAL']}},_sum:{points:true}}),db.loyaltyEntry.count({where:{profile:{tenantId},kind:'REDEEM'}})]);return {profiles,earned:earned._sum.points||0,redeemed};}
