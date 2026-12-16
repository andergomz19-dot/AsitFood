import {z} from 'zod';
import {db} from './db';
import {requireThat} from './errors';
import {hashPassword} from './password';
import {slug,name,currency,id} from './validation';
import type {Prisma} from '@prisma/client';
type Tx=Prisma.TransactionClient;
const plan=z.enum(['DEMO','BASIC','PRO','ENTERPRISE']);
const create=z.object({action:z.literal('create'),slug,name,email:z.string().email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(14).max(128),currency,plan}).strict();
const settings=z.object({action:z.literal('settings'),tenantId:id,plan,licenseUntil:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),allowBusiness:z.boolean(),allowLoyalty:z.boolean(),allowAI:z.boolean()}).strict();
const status=z.object({action:z.literal('status'),tenantId:id,suspend:z.boolean(),reason:z.string().trim().min(5).max(300)}).strict();
const input=z.discriminatedUnion('action',[create,settings,status]);
async function authorized(tx:Tx,operatorId:string){const operator=await tx.masterOperator.findFirst({where:{id:operatorId,active:true},select:{id:true}});requireThat(operator,'Acceso exclusivo ASIT TECH',403);}
const tenantSelect={id:true,slug:true,name:true,currency:true,createdAt:true,suspendedAt:true,commercialPlan:true,licenseUntil:true,allowBusiness:true,allowLoyalty:true,allowAI:true,smartBusiness:true,loyaltyEnabled:true,onboardingChecks:true,onboardingCompletedAt:true,_count:{select:{users:true,products:true,tables:true}}} as const;
export async function masterOverview(operatorId:string){
 await authorized(db,operatorId);
 const day=new Date();day.setUTCHours(0,0,0,0);
 const [tenants,usage,logs]=await Promise.all([db.tenant.findMany({select:tenantSelect,orderBy:{createdAt:'desc'}}),db.audit.groupBy({by:['tenantId','action'],where:{createdAt:{gte:day},action:{in:['MENU_AI_ATTEMPT','STUDIO_TEXT_ATTEMPT','STUDIO_IMAGE_ATTEMPT']}},_count:{_all:true}}),db.masterAudit.findMany({orderBy:{createdAt:'desc'},take:30,select:{id:true,tenantId:true,action:true,detail:true,createdAt:true,operator:{select:{name:true}}}})]);
 return {tenants:tenants.map(t=>({...t,usage:usage.filter(x=>x.tenantId===t.id).map(x=>({action:x.action,count:x._count._all}))})),logs,aiConfigured:!!process.env.OPENAI_API_KEY};
}
export async function masterChange(operatorId:string,raw:unknown){
 const v=input.parse(raw);
 return db.$transaction(async tx=>{
  await authorized(tx,operatorId);
  if(v.action==='create'){
   const t=await tx.tenant.create({data:{slug:v.slug,name:v.name,currency:v.currency,commercialPlan:v.plan,allowAI:false,users:{create:{email:v.email,name:'Administrador',passwordHash:hashPassword(v.password),role:'ADMIN'}}},select:{id:true,slug:true,name:true}});
   await tx.masterAudit.create({data:{operatorId,tenantId:t.id,action:'CREATE_TENANT',detail:'Alta de '+t.slug}});return {ok:true,tenantId:t.id};
  }
  const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Tenant" WHERE id=${v.tenantId} FOR UPDATE`;
  requireThat(rows.length,'Negocio no encontrado',404);
  const t=await tx.tenant.findUniqueOrThrow({where:{id:v.tenantId}});
  if(v.action==='status'){
   if(v.suspend&&!t.suspendedAt){
    requireThat(!await tx.account.count({where:{tenantId:t.id,state:'OPEN'}})&&!await tx.shift.count({where:{tenantId:t.id,closedAt:null}}),'Cierra todas las cuentas y turnos antes de suspender',409);
   }
   await tx.tenant.update({where:{id:t.id},data:{suspendedAt:v.suspend?(t.suspendedAt||new Date()):null}});
   await tx.masterAudit.create({data:{operatorId,tenantId:t.id,action:v.suspend?'SUSPEND':'REACTIVATE',detail:v.reason}});
  }else{
   const expiry=v.licenseUntil?new Date(v.licenseUntil+'T23:59:59.999Z'):null;
   requireThat(!expiry||(!isNaN(+expiry)&&expiry.toISOString().slice(0,10)===v.licenseUntil),'Fecha inválida');
   await tx.tenant.update({where:{id:t.id},data:{commercialPlan:v.plan,licenseUntil:expiry,allowBusiness:v.allowBusiness,allowLoyalty:v.allowLoyalty,allowAI:v.allowAI,...(!v.allowBusiness?{smartBusiness:false}:{}),...(!v.allowLoyalty?{loyaltyEnabled:false}:{})}});
   await tx.masterAudit.create({data:{operatorId,tenantId:t.id,action:'LICENSE_MODULES',detail:JSON.stringify({plan:v.plan,licenseUntil:v.licenseUntil,allowBusiness:v.allowBusiness,allowLoyalty:v.allowLoyalty,allowAI:v.allowAI})}});
  }
  return {ok:true,tenantId:t.id};
 });
}
