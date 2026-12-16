import {NextResponse} from 'next/server';
import {agentRequest} from '@/lib/printing';
import {limit} from '@/lib/auth';
import {AppError} from '@/lib/errors';
import {ZodError} from 'zod';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function POST(req:Request){try{
 const token=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]||'';if(!token)return NextResponse.json({error:'Estación no autorizada'},{status:401});limit('print-agent:'+token,120,60000);if(!req.headers.get('content-type')?.startsWith('application/json'))return NextResponse.json({error:'Se requiere JSON'},{status:415});return NextResponse.json(await agentRequest(token,await req.json()),{headers:{'Cache-Control':'no-store'}});
 }catch(e){return NextResponse.json({error:e instanceof AppError?e.message:e instanceof ZodError?'Datos inválidos':'Error de impresión'},{status:e instanceof AppError?e.status:e instanceof ZodError?400:500,headers:{'Cache-Control':'no-store'}})}
}
