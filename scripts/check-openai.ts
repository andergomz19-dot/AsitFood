// Read-only provider access check. No generation, no image, no secrets printed.
async function main(){
 const key=process.env.OPENAI_API_KEY;if(!key){console.log('OPENAI CHECK: not configured');return;}
 const model=process.env.OPENAI_MENU_MODEL||'gpt-6.1-terra';
 try{
 const r=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(model),{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});
 let code='unknown';if(!r.ok){try{const d=await r.json() as {error?:{code?:unknown}};if(typeof d.error?.code==='string'&&/^[a-z0-9_]{1,80}$/i.test(d.error.code))code=d.error.code;}catch{}}
 console.log('OPENAI CHECK: '+JSON.stringify({status:r.status,accessible:r.ok,code:r.ok?'ok':code}));
 }catch{console.log('OPENAI CHECK: network or timeout');}
}
void main();
