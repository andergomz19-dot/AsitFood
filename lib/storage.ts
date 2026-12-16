import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { db } from './db';
import { requireThat } from './errors';
export function s3() { return new S3Client({ region: process.env.S3_REGION || 'us-east-1', endpoint: process.env.S3_ENDPOINT || undefined, forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true', credentials: process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY ? { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY } : undefined }); }
export const bucket = () => process.env.S3_BUCKET || 'gastro';
export function sniff(b: Buffer) { if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png'; if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255)
    return 'image/jpeg'; if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp'; if (b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp' && ['isom', 'mp41', 'mp42', 'avc1', 'iso2'].includes(b.toString('ascii', 8, 12)))
    return 'video/mp4'; return null; }
export async function upload(tenantId: string, file: File) { requireThat(file.size > 0 && file.size <= 20 * 1024 * 1024, 'Archivo máximo 20 MB', 413); const bytes = Buffer.from(await file.arrayBuffer()); const mime = sniff(bytes); requireThat(mime && mime === file.type, 'Formato inválido. Usa JPG, PNG, WebP o MP4'); requireThat(mime.startsWith('video/') || bytes.length <= 5 * 1024 * 1024, 'Imagen máximo 5 MB', 413); const key = `${tenantId}/${randomUUID()}`; await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: bytes, ContentType: mime })); const asset = await db.asset.create({ data: { tenantId, key, mime, size: bytes.length } }); return { url: `/api/media/${asset.id}` }; }
export async function getAsset(key: string, range?: string) { return s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: range })); }
export async function initBucket() { const client = s3(); try {
    await client.send(new HeadBucketCommand({ Bucket: bucket() }));
}
catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket() }));
} }
