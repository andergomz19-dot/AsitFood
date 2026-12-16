import { getServerSession, type NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { db } from './db';
import { verifyPassword, hashPassword } from './password';
import { AppError } from './errors';
import { z } from 'zod';
const dummy = hashPassword('invalid-password-placeholder');
const attempts = new Map<string, {
    count: number;
    until: number;
}>();
export function limit(key: string, max: number, windowMs: number) { const now = Date.now(); if (attempts.size > 10000) {
    for (const [k, v] of attempts)
        if (v.until < now)
            attempts.delete(k);
    if (attempts.size > 10000)
        throw new AppError(429, 'Demasiadas solicitudes');
} const previous = attempts.get(key); const entry = previous && previous.until > now ? previous : { count: 0, until: now + windowMs }; entry.count++; attempts.set(key, entry); if (entry.count > max)
    throw new AppError(429, 'Demasiados intentos, inténtalo más tarde'); }
const credentials = z.object({ slug: z.string().min(2).max(50), email: z.string().email().max(254), password: z.string().min(1).max(128) });
export const authOptions: NextAuthOptions = { secret: process.env.NEXTAUTH_SECRET, session: { strategy: 'jwt', maxAge: 8 * 60 * 60 }, pages: { signIn: '/login' }, providers: [CredentialsProvider({ name: 'Acceso del negocio', credentials: { slug: { label: 'Negocio', type: 'text' }, email: { label: 'Correo', type: 'email' }, password: { label: 'Contraseña', type: 'password' } }, async authorize(raw) { const parsed = credentials.safeParse(raw); if (!parsed.success)
                return null; const { slug, email, password } = parsed.data; try {
                limit(`login:${slug}:${email.toLowerCase()}`, 8, 60000);
            }
            catch {
                return null;
            } const u = await db.user.findFirst({ where: { email: email.toLowerCase(), tenant: { slug }, active: true } }); const valid = verifyPassword(password, u?.passwordHash ?? dummy); return u && valid ? { id: u.id, name: u.name, email: u.email } : null; } })], callbacks: { async jwt({ token, user }) { if (user)
            token.sub = user.id; return token; }, async session({ session, token }) { if (session.user && token.sub)
            Object.assign(session.user, { id: token.sub }); return session; } } };
export async function actor() { const session = await getServerSession(authOptions); const userId = (session?.user as {
    id?: string;
} | undefined)?.id; if (!userId)
    throw new AppError(401, 'Inicia sesión'); const u = await db.user.findFirst({ where: { id: userId, active: true }, select: { id: true, tenantId: true, role: true, name: true, tenant: { select: { name: true, slug: true, color: true, currency: true, menuAccent: true, menuWelcome: true, menuFeatured: true, logo: true } } } }); if (!u)
    throw new AppError(401, 'Sesión inválida'); return u; }
