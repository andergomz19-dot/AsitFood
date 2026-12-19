import assert from 'node:assert/strict';
import test from 'node:test';
import {extractMenu} from '../lib/menu-import';
import {requestStudio} from '../lib/ai-studio';

test('Model contract: Terra default, Luna override, and image model preserved (offline)',async()=>{
 const keys=['OPENAI_MENU_MODEL','OPENAI_STUDIO_IMAGE_MODEL'];
 const original=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0]);
 const product={name:'Taco de prueba',description:'',category:'Comida',price:2500,currency:'MXN'};
 try{
  for(const k of keys)delete process.env[k];
  for(const model of ['gpt-6.1-terra','gpt-6-luna']){
   if(model==='gpt-6-luna')process.env.OPENAI_MENU_MODEL=model;
   const menu:typeof fetch=async(url,init)=>{
    const request=JSON.parse(String(init?.body));
    assert(String(url).endsWith('/responses'));assert.equal(request.model,model);
    assert.equal(request.store,false);assert.equal(request.reasoning.effort,'low');
    assert.equal(request.text.format.strict,true);assert.equal(request.input[0].content[1].type,'input_image');
    return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({items:[{category:'Comida',name:'Taco',description:'',price:2500,warning:''},{category:'Comida',name:'Agua',description:'',price:null,warning:'Precio dudoso'}],warnings:[]})}]}]}));
   };
   const result=await extractMenu(png,'image/png','MXN','test-only',menu);
   assert.equal(result.items[0].price,2500);assert.equal(result.items[1].price,null);
   const studio:typeof fetch=async(url,init)=>{
    const request=JSON.parse(String(init?.body));
    assert(String(url).endsWith('/responses'));assert.equal(request.model,model);
    assert.equal(request.store,false);assert.equal(request.text.format.strict,true);
    return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({description:'Taco de prueba.',promotion:'',notes:'Revisar'})}]}]}));
   };
   const copy=await requestStudio('description',product,'test-only',studio);
   assert('description' in copy);assert.equal(copy.description,'Taco de prueba.');
  }
  const image:typeof fetch=async(url,init)=>{
   const request=JSON.parse(String(init?.body));
   assert(String(url).endsWith('/images/generations'));
   assert.equal(request.model,'gpt-image-2.5-flare');assert.equal(request.n,1);
   return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}));
  };
  const photo=await requestStudio('image',product,'test-only',image);
  assert('image' in photo);assert(photo.image.startsWith('data:image/png;base64,'));
 }finally{for(const k of keys){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k];}}
});
