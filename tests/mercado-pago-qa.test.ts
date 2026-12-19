import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSandboxSeller, createSandboxGateway, verifySandboxPayment } from '../lib/mercado-pago-qa.ts';
const seller={id:123456,site_id:'MLM',tags:['test_user']};
const expected={paymentId:'999',sellerId:'123456',reference:'qa-example123',totalCents:24550};
const payment={id:999,collector_id:123456,live_mode:false,external_reference:expected.reference,currency_id:'MXN',transaction_amount:245.5,status:'approved'};
const config={enabled:true,accessToken:'mock-not-a-secret',testSellerId:'123456'};
test('validates only the configured Mexican test seller',()=>{
  assert.doesNotThrow(()=>assertSandboxSeller(seller,'123456'));
  for(const wrong of [{...seller,tags:[]},{...seller,id:654321},{...seller,site_id:'MLA'}]) assert.throws(()=>assertSandboxSeller(wrong,'123456'));
});
test('rejects mismatched seller, reference, amount, currency, live mode, id',()=>{
  for(const invalid of [{...payment,collector_id:1},{...payment,external_reference:'qa-other123'},{...payment,transaction_amount:245.51},{...payment,currency_id:'USD'},{...payment,live_mode:true},{...payment,id:111}]) assert.throws(()=>verifySandboxPayment(invalid,expected));
});
test('does not treat pending or rejected as approved',()=>{
  for(const status of ['pending','rejected','refunded']) assert.equal(verifySandboxPayment({...payment,status},expected).approved,false);
  assert.equal(verifySandboxPayment(payment,expected).approved,true);
});
test('disabled gateway makes no network requests',async()=>{
  let calls=0; const mock:typeof fetch=async()=>{calls++;throw new Error('unexpected')};
  await assert.rejects(createSandboxGateway({...config,enabled:false},mock).validateSeller());
  assert.equal(calls,0);
});
test('unverified seller never creates a preference',async()=>{
  const calls:string[]=[];const mock:typeof fetch=async(input)=>{calls.push(String(input));return Response.json({...seller,tags:[]});};
  await assert.rejects(createSandboxGateway(config,mock).createPreference({reference:expected.reference,totalCents:24550}));
  assert.equal(calls.length,1);
});
test('preference is generated for server-side amount and approved host',async()=>{
  let body:unknown;const mock:typeof fetch=async(input,init)=>{
    if(String(input).endsWith('/users/me'))return Response.json(seller);
    body=JSON.parse(String(init?.body));
    return Response.json({id:'pref-qa',sandbox_init_point:'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=mock'});
  };
  const result=await createSandboxGateway(config,mock).createPreference({reference:expected.reference,totalCents:24550});
  assert.equal(result.preferenceId,'pref-qa');
  assert.deepEqual(body,{items:[{id:expected.reference,title:'ASIT FOOD · prueba QA',currency_id:'MXN',quantity:1,unit_price:245.5}],external_reference:expected.reference});
});
test('rejects untrusted checkout redirect',async()=>{
  const mock:typeof fetch=async(input)=>Response.json(String(input).endsWith('/users/me')?seller:{id:'pref-qa',init_point:'https://mercadopago.com.mx.attacker.test/'});
  await assert.rejects(createSandboxGateway(config,mock).createPreference({reference:expected.reference,totalCents:24550}));
});
test('lookup consults the provider with the verified seller before accepting payment',async()=>{
  const mock:typeof fetch=async(input)=>Response.json(String(input).endsWith('/users/me')?seller:payment);
  assert.deepEqual(await createSandboxGateway(config,mock).lookupPayment({paymentId:'999',reference:expected.reference,totalCents:24550}),{id:'999',totalCents:24550,approved:true});
});
