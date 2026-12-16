import {redirect} from 'next/navigation';
import {masterActor} from '@/lib/auth';
import {MasterControl} from '@/components/master-control';
export const dynamic='force-dynamic';
export default async function Page(){let user;try{user=await masterActor()}catch{redirect('/master/login')}return <MasterControl name={user.name}/>}
