import {z} from 'zod';
import {db} from './db';
import {locked,permit,type Actor,type Tx} from './operations';
import {requireThat} from './errors';
const keys=['identity','menu','presentation','tables','staff','addons','verify'] as const;
type Step=typeof keys[number];
const command=z.discriminatedUnion('action',[z.object({action:z.literal('check'),step:z.enum(keys),checked:z.boolean()}).strict(),z.object({action:z.literal('mode'),takeoutOnly:z.boolean()}).strict(),z.object({action:z.literal('complete')}).strict()]);
async function snapshot(tx:Tx,tenantId:string){
 const t=await tx.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true,slug:true,logo:true,currency:true,onboardingChecks:true,onboardingTakeoutOnly:true,onboardingCompletedAt:true,loyaltyEnabled:true,smartBusiness:true,allowAI:true}});
 const [categories,products,photos,tables,admins,kitchen,cash]=await Promise.all([
 tx.category.count({where:{tenantId,active:true}}),
 tx.product.count({where:{tenantId,available:true,category:{tenantId,active:true}}}),
 tx.product.count({where:{tenantId,available:true,category:{tenantId,active:true},NOT:{photos:{isEmpty:true}}}}),
 tx.diningTable.findMany({where:{tenantId,active:true},select:{id:true,name:true,qrToken:true},orderBy:{name:'asc'}}),
 tx.user.count({where:{tenantId,active:true,role:'ADMIN'}}),
 tx.user.count({where:{tenantId,active:true,role:'KITCHEN'}}),
 tx.user.count({where:{tenantId,active:true,role:'CASHIER'}})]);
 const eligible:Record<Step,boolean>={identity:!!t.name.trim(),menu:categories>0&&products>0,presentation:true,tables:t.onboardingTakeoutOnly||tables.length>0,staff:admins>0,addons:true,verify:products>0&&(t.onboardingTakeoutOnly||tables.length>0)};
 const steps=keys.map(key=>({key,eligible:eligible[key],done:eligible[key]&&t.onboardingChecks.includes(key)}));
 return {name:t.name,slug:t.slug,currency:t.currency,logo:!!t.logo,steps,ready:steps.every(s=>s.done),completedAt:t.onboardingCompletedAt,takeoutOnly:t.onboardingTakeoutOnly,counts:{categories,products,photos,tables:tables.length,admins,kitchen,cash},tables,loyalty:t.loyaltyEnabled,business:t.smartBusiness,aiConfigured:t.allowAI&&!!process.env.OPENAI_API_KEY};
}
export async function onboardingStatus(a:Actor){permit(a,['ADMIN']);return snapshot(db,a.tenantId)}
export async function updateOnboarding(a:Actor,raw:unknown){
 permit(a,['ADMIN']);const v=command.parse(raw);
 return locked(a.tenantId,async tx=>{
  const s=await snapshot(tx,a.tenantId);
  if(v.action==='complete'){
   requireThat(s.ready,'Completa todos los pasos antes de finalizar',409);
   if(!s.completedAt){await tx.tenant.update({where:{id:a.tenantId},data:{onboardingCompletedAt:new Date()}});await tx.audit.create({data:{tenantId:a.tenantId,userId:a.id,action:'ONBOARDING_COMPLETE',targetId:a.tenantId,reason:'Configuración inicial revisada por administrador'}});}
  }else if(v.action==='mode'){
   if(s.takeoutOnly!==v.takeoutOnly){await tx.tenant.update({where:{id:a.tenantId},data:{onboardingTakeoutOnly:v.takeoutOnly,onboardingChecks:s.steps.filter(x=>x.done&&x.key!=='tables'&&x.key!=='verify').map(x=>x.key),onboardingCompletedAt:null}});}
  }else{
   const step=s.steps.find(x=>x.key===v.step);requireThat(step&&(!v.checked||step.eligible),'Completa los datos de este paso primero',409);
   const checks=s.steps.filter(x=>x.done&&x.key!==v.step).map(x=>x.key);if(v.checked)checks.push(v.step);
   await tx.tenant.update({where:{id:a.tenantId},data:{onboardingChecks:checks,onboardingCompletedAt:null}});
  }
  return snapshot(tx,a.tenantId);
 },a);
}
