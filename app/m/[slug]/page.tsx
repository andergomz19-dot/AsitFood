import { Menu } from '@/components/menu';
export default async function Page({ params, searchParams }: {
    params: Promise<{
        slug: string;
    }>;
    searchParams: Promise<{
        table?: string;
    }>;
}) { const { slug } = await params; const { table } = await searchParams; return <Menu slug={slug} tableToken={typeof table === 'string' ? table : undefined}/>; }
