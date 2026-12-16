import { db } from '../lib/db';
import { hashPassword } from '../lib/password';
import { z } from 'zod';
import { slug, name } from '../lib/validation';
async function main() { const [rawSlug, rawName, rawEmail] = process.argv.slice(2); const s = slug.parse(rawSlug), n = name.parse(rawName), email = z.string().email().parse(rawEmail).toLowerCase(); const password = z.string().min(12).max(128).parse(process.env.NEW_ADMIN_PASSWORD); const t = await db.tenant.create({ data: { slug: s, name: n, users: { create: { name: 'Administrador', email, passwordHash: hashPassword(password), role: 'ADMIN' } } }, select: { slug: true, name: true } }); console.log('Negocio creado:', t.slug, t.name); }
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
