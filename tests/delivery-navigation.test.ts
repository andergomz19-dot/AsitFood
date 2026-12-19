import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryNavigationUrl } from '../lib/delivery-navigation.ts';
test('opens navigation for a motorcycle from the device position',()=>{
  const url=new URL(deliveryNavigationUrl('Av. Prueba 10, Centro','06000')!);
  assert.equal(url.origin,'https://www.google.com');
  assert.equal(url.pathname,'/maps/dir/');
  assert.equal(url.searchParams.get('api'),'1');
  assert.equal(url.searchParams.get('travelmode'),'two-wheeler');
  assert.equal(url.searchParams.get('dir_action'),'navigate');
  assert.equal(url.searchParams.get('destination'),'Av. Prueba 10, Centro, CP 06000, México');
  assert.equal(url.searchParams.has('origin'),false);
});
test('encodes address text and does not add external parameters',()=>{
  const url=new URL(deliveryNavigationUrl('Calle A & origin=otro #2','01234')!);
  assert.equal(url.searchParams.get('destination'),'Calle A & origin=otro #2, CP 01234, México');
  assert.equal(url.searchParams.has('origin'),false);
});
test('does not duplicate postal code or include invalid postal code',()=>{
  assert.equal(new URL(deliveryNavigationUrl('Calle A, 06000','06000')!).searchParams.get('destination'),'Calle A, 06000, México');
  assert.equal(new URL(deliveryNavigationUrl('Calle A','invalid')!).searchParams.get('destination'),'Calle A, México');
});
test('rejects empty or overlong addresses',()=>{
  assert.equal(deliveryNavigationUrl('   '),null);
  assert.equal(deliveryNavigationUrl('á'.repeat(1000)),null);
});