import {z} from 'zod';
import {createHash} from 'node:crypto';
import {requireThat} from './errors';
import {MAX_CENTS,totalOf} from './money';
const zone=z.object({name:z.string().trim().min(1).max(80),postalCodes:z.array(z.string().regex(/^\d{5}$/)).min(1).max(100),fee:z.number().int().min(0).max(100000)}).strict();
export const zonesSchema=z.array(zone).max(30).superRefine((rows,ctx)=>{const codes=new Set<string>();for(const row of rows)for(const code of row.postalCodes){if(codes.has(code))ctx.addIssue({code:'custom',message:'Código postal duplicado: '+code});codes.add(code)}});
export function quoteDelivery(raw:unknown,postalCode?:string,expectedFee?:number){
 const zones=zonesSchema.parse(raw);if(!zones.length){requireThat(expectedFee===undefined||expectedFee===0,'La tarifa cambió. Actualiza tu menú.',409);return {fee:0,zoneName:null,postalCode:postalCode||null};}
 const match=zones.find(z=>postalCode&&z.postalCodes.includes(postalCode));requireThat(match,'Código postal fuera de cobertura',409);requireThat(expectedFee===match.fee,'La tarifa cambió. Actualiza tu menú.',409);return {fee:match.fee,zoneName:match.name,postalCode:postalCode||null};
}
export function withDeliveryFee(items:{unitPrice:number;quantity:number}[],fee=0){const amount=totalOf(items)+fee;if(!Number.isSafeInteger(amount)||amount<0||amount>MAX_CENTS)throw Error('Total fuera de rango');return amount;}
export function requestedTime(value?:string){if(!value)return null;const date=new Date(value);const delta=+date-Date.now();requireThat(delta>=15*60000&&delta<=7*86400000,'Programa entre 15 minutos y 7 días de anticipación',409);return date;}
export function proofCode(token:string){return createHash('sha256').update('asit-food:delivery-proof:'+token).digest('hex').slice(0,8).toUpperCase();}
