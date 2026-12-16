import {z} from 'zod';
import type {Prisma,PrintChannel} from '@prisma/client';
const profile=z.object({enabled:z.boolean().default(false),paper:z.union([z.literal(58),z.literal(80)]).default(80),cut:z.boolean().default(false),header:z.string().trim().max(100).default(''),footer:z.string().trim().max(200).default(''),address:z.string().trim().max(200).default(''),taxId:z.string().trim().max(30).default(''),phone:z.string().trim().max(40).default('')}).strict();
export const printSettingsSchema=z.object({POS:profile.default({}),KITCHEN:profile.default({})}).strict();
export type PrintSettings=z.output<typeof printSettingsSchema>;
type Line={name:string;quantity:number;note?:string;unitPrice:number};
type Ticket={business:string;reference:string;folios:number[];date:Date;currency:string;items:Line[];mode?:string;scheduled?:Date|null;cashier?:string;total?:number;fee?:number;method?:string;received?:number;change?:number;loyaltyTicketCode?:string|null;loyaltyTicketPoints?:number};
export function clean(s:string){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7E\n]/g,' ').replace(/\r/g,'');}
export function ticketText(channel:PrintChannel,p:PrintSettings[PrintChannel],d:Ticket){
 const width=p.paper===58?32:42,lines:string[]=[];
 function add(s:string){for(const paragraph of clean(s).split('\n')){let v=paragraph.trim();while(v.length>width){let i=v.lastIndexOf(' ',width);if(i<=0)i=width;lines.push(v.slice(0,i));v=v.slice(i).trimStart()}lines.push(v)}}
 const divider=()=>lines.push('-'.repeat(width));const cash=(n:number)=>d.currency+' '+(n/100).toFixed(2);
 add(d.business.toUpperCase());if(p.header)add(p.header);
 add(channel==='POS'?'COMPROBANTE DE VENTA':'COMANDA DE COCINA');if(channel==='POS'){if(p.address)add(p.address);if(p.taxId)add('RFC: '+p.taxId);if(p.phone)add('Tel: '+p.phone);}
 divider();add('Folio: '+d.folios.map(f=>'#'+f).join(', '));add(d.reference);if(d.mode)add(d.mode);add(d.date.toISOString().replace('T',' ').slice(0,16)+' UTC');if(d.scheduled)add('Entrega solicitada: '+d.scheduled.toISOString().replace('T',' ').slice(0,16)+' UTC');if(d.cashier)add('Caja: '+d.cashier);divider();
 for(const i of d.items){add(i.quantity+' x '+i.name);if(channel==='POS')add('  '+cash(i.quantity*i.unitPrice));if(i.note)add('NOTA: '+i.note);}
 divider();if(channel==='POS'){if(d.fee)add('Envio: '+cash(d.fee));add('TOTAL: '+cash(d.total||0));add('Pago: '+({CASH:'Efectivo',CARD:'Tarjeta',TRANSFER:'Transferencia'}[d.method as 'CASH'|'CARD'|'TRANSFER']||''));add('Recibido: '+cash(d.received||0));add('Cambio: '+cash(d.change||0));add('Comprobante no fiscal');if(d.loyaltyTicketCode){divider();add('CLUB DE LEALTAD');add('Puntos disponibles: '+d.loyaltyTicketPoints);add('Codigo: '+d.loyaltyTicketCode);add('Registra en Mi perfil del menu.');add('Un solo uso. Conserva tu ticket.');}}
 if(p.footer)add(p.footer);return lines.join('\n')+'\n';
}
export async function enqueuePrint(tx:Prisma.TransactionClient,tenantId:string,raw:unknown,channel:PrintChannel,sourceId:string,d:Ticket){
 const parsed=printSettingsSchema.safeParse(raw);if(!parsed.success)return;
 const p=parsed.data[channel];if(!p.enabled)return;
 await tx.printJob.create({data:{tenantId,channel,sourceId,text:ticketText(channel,p,d),paper:p.paper,cut:p.cut}});
}
