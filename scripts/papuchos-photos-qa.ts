import { readFile } from 'node:fs/promises';
import { db } from '../lib/db';
import { upload, getAsset } from '../lib/storage';
import { adminSave } from '../lib/operations';
const images = [
  ['Agua de horchata','agua-de-horchata.webp'],
  ['Alambre Papuchos','alambre-papuchos.webp'],
  ['Flan casero','flan-casero.webp'],
  ['Gringa al pastor','gringa-al-pastor.webp'],
  ['Taco al pastor','taco-al-pastor.webp'],
  ['Taco de bistec','taco-de-bistec.webp'],
  ['Taco de suadero','taco-de-suadero.webp'],
  ['Torta de pastor','torta-de-pastor.webp']
,
  ["Taco de longaniza","taco-de-longaniza.webp"],
  ["Taco campechano","taco-campechano.webp"],
  ["Taco de lengua","taco-de-lengua.webp"],
  ["Taco de tripa","taco-de-tripa.webp"],
  ["Quesadilla","quesadilla.webp"],
  ["Volcán de bistec","volcan-de-bistec.webp"],
  ["Papas con queso","papas-con-queso.webp"],
  ["Combo taquero","combo-taquero.webp"],
  ["Combo individual","combo-individual.webp"],
  ["Paquete familiar","paquete-familiar.webp"],
  ["Agua de jamaica","agua-de-jamaica.webp"],
  ["Refresco","refresco.webp"],
  ["Agua natural","agua-natural.webp"],
  ["Guacamole","guacamole.webp"],
  ["Cebollitas asadas","cebollitas-asadas.webp"],
  ["Arroz con leche","arroz-con-leche.webp"]
] as const;
async function main(){
  if(process.env.RAILWAY_ENVIRONMENT_NAME !== 'QA' || process.env.RAILWAY_PROJECT_NAME !== 'ASIT FOOD') throw new Error('Fotos ficticias exclusivas de ASIT FOOD QA');
  const tenant = await db.tenant.findUniqueOrThrow({where:{slug:'los-papuchos'}});
  const admin = await db.user.findFirstOrThrow({where:{tenantId:tenant.id,role:'ADMIN',active:true}});
  const actor = {id:admin.id,tenantId:tenant.id,role:admin.role};
  let uploaded=0, kept=0;
  for(const [name,filename] of images){
    const p=await db.product.findFirst({where:{tenantId:tenant.id,name}});
    if(!p){console.log('PAPUCHOS PHOTO SKIP: '+name+' no existe');continue;}
    if(p.photos.length){kept++;continue;}
    const bytes=await readFile('scripts/fixtures/papuchos-photos/'+filename);
    const result=await upload(tenant.id,new File([new Uint8Array(bytes)],filename,{type:'image/webp'}));
    const asset=await db.asset.findFirstOrThrow({where:{id:result.url.split('/').pop(),tenantId:tenant.id}});
    const stored=await getAsset(asset.key);
    if(!stored.Body || stored.ContentLength!==bytes.length)throw new Error('S3 no confirmó archivo '+filename);
    await adminSave(actor,{type:'product',id:p.id,categoryId:p.categoryId,name:p.name,description:p.description,price:p.price,available:p.available,photos:[result.url],video:p.video});
    uploaded++;
    console.log('PAPUCHOS PHOTO OK: '+name+' / '+bytes.length+' bytes');
  }
  console.log('PAPUCHOS PHOTOS OK: '+uploaded+' nuevas, '+kept+' conservadas de '+images.length+' productos');
}
main().catch(e=>{console.error('PAPUCHOS PHOTOS ERROR:',e instanceof Error?e.message:e);process.exitCode=1;}).finally(()=>db.$disconnect());
