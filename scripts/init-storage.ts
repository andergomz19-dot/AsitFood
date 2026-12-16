import { initBucket } from '../lib/storage';
initBucket().then(() => console.log('Bucket listo')).catch(e => { console.error(e.message); process.exitCode = 1; });
