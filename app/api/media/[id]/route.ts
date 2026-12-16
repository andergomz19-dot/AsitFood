import { db } from '@/lib/db';
import { getAsset } from '@/lib/storage';
import { actor } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: {
    params: Promise<{
        id: string;
    }>;
}) { const { id } = await params; const asset = await db.asset.findUnique({ where: { id } }); if (!asset)
    return new Response(null, { status: 404 }); const path = `/api/media/${id}`; const [logo, product] = await Promise.all([db.tenant.count({ where: { id: asset.tenantId, suspendedAt:null, logo: path } }), db.product.count({ where: { tenantId: asset.tenantId, tenant:{suspendedAt:null}, category: { active: true }, OR: [{ photos: { has: path } }, { video: path }] } })]); if (!logo && !product) {
    try {
        const a = await actor();
        if (a.tenantId !== asset.tenantId)
            return new Response(null, { status: 404 });
    }
    catch {
        return new Response(null, { status: 404 });
    }
} const range = req.headers.get('range') ?? undefined; if (range && !/^bytes=\d*-\d*$/.test(range))
    return new Response(null, { status: 416 }); try {
    const object = await getAsset(asset.key, range);
    if (!object.Body)
        return new Response(null, { status: 404 });
    const headers = new Headers({ 'Content-Type': asset.mime, 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' });
    if (object.ContentLength !== undefined)
        headers.set('Content-Length', String(object.ContentLength));
    if (object.ContentRange)
        headers.set('Content-Range', object.ContentRange);
    return new Response(object.Body.transformToWebStream() as ReadableStream<Uint8Array>, { headers, status: object.ContentRange ? 206 : 200 });
}
catch {
    return new Response(null, { status: range ? 416 : 502 });
} }
