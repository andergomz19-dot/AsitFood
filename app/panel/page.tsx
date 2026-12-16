import { redirect } from 'next/navigation';
import { actor } from '@/lib/auth';
import { Panel } from '@/components/panel';
export const dynamic = 'force-dynamic';
export default async function Page() { let user; try {
    user = await actor();
}
catch {
    redirect('/login');
} return <Panel me={user}/>; }
