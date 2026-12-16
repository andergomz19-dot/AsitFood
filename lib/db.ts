import { PrismaClient } from '@prisma/client';
const globalDb = globalThis as unknown as {
    gastroDb?: PrismaClient;
};
export const db = globalDb.gastroDb ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production')
    globalDb.gastroDb = db;
