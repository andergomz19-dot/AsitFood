import {db} from '../lib/db';
import {locked} from '../lib/operations';
async function main(){
 if(process.env.RAILWAY_PROJECT_NAME!=='ASIT FOOD'||process.env.RAILWAY_ENVIRONMENT_NAME!=='QA')throw Error('Solo ASIT FOOD QA');
 const t=await db.tenant.findUniqueOrThrow({where:{slug:'los-papuchos'}});
 const u=await db.user.findFirstOrThrow({where:{tenantId:t.id,role:'ADMIN',active:true}});
 await locked(t.id,async tx=>{
 if(await tx.audit.count({where:{tenantId:t.id,action:'QA_LOYALTY_SEEDED'}}))return;
 await tx.tenant.update({where:{id:t.id},data:{smartBusiness:true,loyaltyEnabled:true,loyaltyPoints:1,loyaltyCost:5,loyaltyReward:'Flan casero'}});
 await tx.audit.create({data:{tenantId:t.id,userId:u.id,action:'QA_LOYALTY_SEEDED',targetId:t.id,reason:'Activación inicial de lealtad QA'}});
 console.log('PAPUCHOS LOYALTY OK: 1 punto por cuenta, 5 por flan');
 },{id:u.id,tenantId:t.id,role:u.role});
}
main().catch(e=>{console.error(e instanceof Error?e.message:e);process.exitCode=1}).finally(()=>db.$disconnect());
