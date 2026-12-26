import {PrismaClient} from '@prisma/client';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const catalog=JSON.parse(readFileSync(new URL('./central.json',import.meta.url),'utf8'));
assert.equal(new Set(catalog.map(p=>p.name)).size,71);
const db = new PrismaClient();
try {
 await db.$transaction(async tx=>{
  for(const slug of ['la-central-ayuntamiento','la-central-iztacalco']){
   const tenant=await tx.tenant.findUniqueOrThrow({where:{slug}});
   assert(tenant.name.startsWith('La Central Café') && !tenant.suspendedAt);
   const tenantId=tenant.id;
   const rows=await tx.product.findMany({where:{tenantId}});
   for(const item of catalog){
    const matches=rows.filter(p=>p.name===item.name);
    assert.equal(matches.length,1);
    const p=matches[0];
    const data={};
    if(!p.photos.length){data.photos=[item.photo];data.aiPhotos=[item.photo];}
    if(p.description===item.before)data.description=item.description;
    if(Object.keys(data).length)await tx.product.update({where:{id:p.id,tenantId},data});
   }
   const saved=await tx.product.findMany({where:{tenantId}});
   assert(catalog.every(i=>saved.some(p=>p.name===i.name&&p.photos.length&&p.description)));
  }
 },{isolationLevel:'Serializable',timeout:60000});
 console.log('La Central: contenido de ambas sucursales verificado');
}finally{await db.$disconnect()}
