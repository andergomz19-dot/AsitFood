import {db} from './db';
import {permit,kitchenMetrics,type Actor} from './operations';
import {requireThat} from './errors';
export async function businessMetrics(a:Actor,from:Date,to:Date){
 permit(a,['ADMIN']);const tenantId=a.tenantId;const t=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:{smartBusiness:true}});requireThat(t.smartBusiness,'Módulo desactivado',403);
 const [payments,tables,occupied,kitchen]=await Promise.all([db.payment.findMany({where:{tenantId,voidedAt:null,account:{tenantId,state:'PAID'},createdAt:{gte:from,lt:to}},select:{total:true,currency:true,createdAt:true,account:{select:{orders:{where:{tenantId,state:'READY'},select:{items:{select:{productId:true,name:true,quantity:true,unitPrice:true}}}}}}}}),db.diningTable.count({where:{tenantId,active:true}}),db.account.count({where:{tenantId,state:'OPEN',table:{active:true}}}),kitchenMetrics(a)]);
 const currencies=new Map<string,{currency:string;total:number;count:number;days:Record<string,number>;hours:number[]}>();const products=new Map<string,{name:string;units:number}>();const catalog=await db.product.findMany({where:{tenantId,available:true,category:{active:true}},select:{id:true,name:true}});for(const p of catalog)products.set(p.id,{name:p.name,units:0});
 for(const p of payments){const c=currencies.get(p.currency)||{currency:p.currency,total:0,count:0,days:{},hours:Array<number>(24).fill(0)};c.total+=p.total;c.count++;const day=p.createdAt.toISOString().slice(0,10);c.days[day]=(c.days[day]||0)+p.total;c.hours[p.createdAt.getUTCHours()]++;currencies.set(p.currency,c);for(const i of p.account.orders.flatMap(o=>o.items)){const x=products.get(i.productId)||{name:i.name,units:0};x.units+=i.quantity;products.set(i.productId,x);}}
 const ranking=[...products.values()].sort((a,b)=>b.units-a.units||a.name.localeCompare(b.name));
 return {currencies:[...currencies.values()],top:ranking.slice(0,5),bottom:[...ranking].reverse().slice(0,5),tables,occupied,kitchen};
}
