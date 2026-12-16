import {db} from '../lib/db';
import {hashPassword} from '../lib/password';
import {z} from 'zod';
async function main(){
 const email=z.string().email().max(254).parse(process.env.MASTER_ADMIN_EMAIL).toLowerCase();
 const name=z.string().trim().min(1).max(100).parse(process.env.MASTER_ADMIN_NAME||'ASIT TECH');
 const password=z.string().min(16).max(128).parse(process.env.MASTER_ADMIN_PASSWORD);
 const u=await db.masterOperator.findUnique({where:{email}});
 if(u){console.log('Operador existente, no se cambió su contraseña');return;}
 await db.masterOperator.create({data:{email,name,passwordHash:hashPassword(password)}});console.log('Operador MASTER creado');
}
main().catch(()=>{console.error('No se pudo crear operador. Revisa variables privadas y migraciones.');process.exitCode=1}).finally(()=>db.$disconnect());
