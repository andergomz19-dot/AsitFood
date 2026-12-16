import {AppError} from './errors';
// Never log provider error messages, headers with credentials, request bodies or customer images.
export async function providerFailure(response:Response,operation:string):Promise<never>{
 let code='unknown';try{const body=await response.json() as {error?:{code?:unknown;type?:unknown}};const v=body.error?.code||body.error?.type;if(typeof v==='string'&&/^[a-z0-9_]{1,80}$/i.test(v))code=v;}catch{}
 console.warn(JSON.stringify({event:'openai_failure',operation,status:response.status,code}));
 if(code==='insufficient_quota'||code==='billing_hard_limit_reached')throw new AppError(503,'OpenAI: saldo o cuota insuficiente. Revisa Billing del proyecto ASIT FOOD.');
 if(response.status===401)throw new AppError(503,'OpenAI rechazó la clave API. Verifica la credencial privada de Railway.');
 if(response.status===403||code==='model_not_found'||response.status===404)throw new AppError(503,'OpenAI: el proyecto no tiene acceso al modelo o a la operación configurada.');
 if(response.status===429)throw new AppError(429,'OpenAI: límite de solicitudes alcanzado. Intenta más tarde.');
 if(response.status===400)throw new AppError(502,'OpenAI rechazó los parámetros del análisis. Contacta a ASIT TECH.');
 throw new AppError(502,'OpenAI no pudo completar la solicitud. Contacta a ASIT TECH.');
}
