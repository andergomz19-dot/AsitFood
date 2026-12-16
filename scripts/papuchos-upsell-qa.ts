import {db} from '../lib/db';
import {locked} from '../lib/operations';
async function main(){
 if(process.env.RAILWAY_PROJECT_NAME!=='ASIT FOOD'||process.env.RAILWAY_ENVIRONMENT_NAME!=='QA')throw Error('Solo ASIT FOOD QA');
 const tenant=await db.tenant.findUniqueOrThrow({where:{slug:'los-papuchos'}});
 const user=await db.user.findFirstOrThrow({where:{tenantId:tenant.id,role:'ADMIN',active:true}});
 await locked(tenant.id,async tx=>{
   if(await tx.audit.count({where:{tenantId:tenant.id,action:'QA_UPSELL_SEEDED'}})){console.log('PAPUCHOS UPSELL: configuración inicial ya realizada');return;}
   const products=await tx.product.findMany({where:{tenantId:tenant.id},include:{category:true}});
   let count=0;
   for(const p of products){
     if(p.recommendationIds.length)continue;
     const names=p.category.name==='Tacos'?['Agua de horchata','Agua de jamaica','Guacamole','Cebollitas asadas']:p.category.name==='Especialidades'?['Refresco','Agua de horchata','Flan casero']:p.category.name==='Combos'?['Flan casero','Arroz con leche']:[];
     const ids=products.filter(x=>names.includes(x.name)&&x.id!==p.id).map(x=>x.id);
     if(!ids.length)continue;
     await tx.product.update({where:{id:p.id},data:{recommendationIds:ids}});count++;
   }
   await tx.audit.create({data:{tenantId:tenant.id,userId:user.id,action:'QA_UPSELL_SEEDED',targetId:tenant.id,reason:'Reglas ficticias iniciales para demostración QA'}});
   console.log('PAPUCHOS UPSELL OK: '+count+' productos con reglas iniciales');
 },{id:user.id,tenantId:tenant.id,role:user.role});
}
main().catch(e=>{console.error(e instanceof Error?e.message:e);process.exitCode=1;}).finally(()=>db.$disconnect());
