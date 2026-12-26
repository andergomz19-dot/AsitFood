import { z } from 'zod';
import { MAX_CENTS } from './money';
export const id = z.string().min(1).max(100);
export const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,49}$/);
export const name = z.string().trim().min(1).max(100);
export const money = z.number().int().min(0).max(MAX_CENTS);
export const deliveryInput=z.object({phone:z.string().regex(/^\+[1-9]\d{7,14}$/),address:z.string().trim().min(8).max(400),instructions:z.string().trim().max(300),consent:z.literal(true),postalCode:z.string().regex(/^\d{5}$/).optional(),expectedFee:money.optional(),scheduledAt:z.string().datetime().optional()}).strict();
export const orderInput = z.object({ requestKey: z.string().uuid(), mode: z.enum(['TABLE', 'TAKEOUT']), tableToken: z.string().uuid().optional(), alias: z.string().trim().max(100).default(''), delivery:deliveryInput.optional(), items: z.array(z.object({ productId: id, quantity: z.number().int().min(1).max(99), note: z.string().trim().max(300).default(''), suggestedBy: id.optional() })).min(1).max(100) }).strict().superRefine((v, ctx) => { if (v.mode === 'TABLE' && !v.tableToken)
    ctx.addIssue({ code: 'custom', message: 'Mesa requerida' }); if (v.mode === 'TAKEOUT' && !v.alias)
    ctx.addIssue({ code: 'custom', message: 'Escribe un nombre para llevar' }); if(v.delivery&&v.mode!=='TAKEOUT')ctx.addIssue({code:'custom',message:'Entrega solo para pedidos externos'}); });
export const payInput = z.object({ accountId: id, method: z.enum(['CASH', 'CARD', 'TRANSFER']), received: money.optional(), expectedTotal: money.optional(), loyaltyCode: z.string().regex(/^[A-F0-9]{12}$/).optional() }).strict();
export const reason = z.string().trim().min(5).max(300);
export const role = z.enum(['ADMIN', 'KITCHEN', 'CASHIER','DRIVER']);
export const currency = z.enum(['MXN', 'USD', 'EUR', 'CAD', 'BRL', 'COP', 'ARS', 'PEN', 'GBP']);
export const assetPath = z.string().regex(/^\/api\/media\/[a-zA-Z0-9_-]+$/);
export const adminInput = z.discriminatedUnion('type', [
    z.object({ type: z.literal('business'), name, color: z.string().regex(/^#[0-9a-fA-F]{6}$/), currency, logo: assetPath.nullable(), menuAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), menuWelcome: z.string().trim().max(140).optional(), menuFeatured: z.boolean().optional() }),
    z.object({ type: z.literal('category'), id: id.optional(), name, position: z.number().int().min(0).max(999), active: z.boolean() }),
    z.object({ type: z.literal('table'), id: id.optional(), name, active: z.boolean() }),
    z.object({ type: z.literal('product'), id: id.optional(), categoryId: id, name, description: z.string().trim().max(2000), price: money, available: z.boolean(), photos: z.array(z.union([assetPath,z.string().regex(/^\/la-central\/(?:[1-9]|[1-3][0-9]|reposteria-[1-7])\.webp$/)])).max(8), video: assetPath.nullable(), recommendationIds: z.array(id).max(8).optional() }),
    z.object({ type: z.literal('user'), id: id.optional(), name, email: z.string().email().max(254).transform(v => v.toLowerCase()), role, active: z.boolean(), password: z.string().min(10).max(128).optional() })
]);
