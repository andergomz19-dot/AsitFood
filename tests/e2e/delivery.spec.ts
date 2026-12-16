import {test,expect,type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {db} from '../../lib/db';
import {hashPassword} from '../../lib/password';
const password='Delivery-test-only-2026!';
async function login(p:Page,slug:string,email:string){await p.goto('/login');await p.getByLabel('Identificador del negocio').fill(slug);await p.getByLabel('Correo electrónico').fill(email);await p.getByLabel('Contraseña').fill(password);await p.getByRole('button',{name:'Entrar',exact:true}).click();await expect(p).toHaveURL(/\/panel/)}
test('Domicilio móvil: pedido, despacho, repartidor y estado público',async({page,browser,baseURL})=>{
 const slug='delivery-'+randomUUID().slice(0,8);
 const t=await db.tenant.create({data:{slug,name:'Reparto prueba',deliveryEnabled:true,users:{create:[{name:'Admin',email:'admin@test.test',role:'ADMIN',passwordHash:hashPassword(password)},{name:'Repartidor Uno',email:'driver@test.test',role:'DRIVER',passwordHash:hashPassword(password)}]}}});
 const c=await db.category.create({data:{tenantId:t.id,name:'Comida'}});
 await db.product.create({data:{tenantId:t.id,categoryId:c.id,name:'Taco',price:2500}});
 const options=test.info().project.use;const staff=await browser.newContext({baseURL,viewport:options.viewport,isMobile:options.isMobile,hasTouch:options.hasTouch});
 const driver=await browser.newContext({baseURL,viewport:options.viewport,isMobile:options.isMobile,hasTouch:options.hasTouch});
 try{
  await page.goto('/m/'+slug);
  await page.getByRole('button',{name:'Ver y agregar'}).click();await page.getByRole('button',{name:'Agregar al pedido'}).click();
  await page.getByRole('button',{name:/Mi pedido ·/}).click();await page.getByLabel('Entrega a domicilio',{exact:true}).check();
  await page.getByLabel('WhatsApp o teléfono con código de país').fill('+525500000001');await page.getByLabel('Domicilio completo').fill('Calle prueba 123');await page.getByLabel(/Autorizo compartir/).check();await page.getByLabel('Nombre de quien recibe').fill('Ana');
  await page.getByRole('button',{name:'Enviar orden'}).click();await expect(page.getByText('Tu pedido fue recibido.')).toBeVisible();
  const order=await db.order.findFirstOrThrow({where:{tenantId:t.id}});const status=await page.request.get('/api/public/'+slug+'/status/'+order.statusToken);expect(status.ok()).toBeTruthy();expect(JSON.stringify(await status.json())).not.toContain('Calle prueba');
  const a=await staff.newPage(),d=await driver.newPage();await login(a,slug,'admin@test.test');await login(d,slug,'driver@test.test');
  await expect(d.getByRole('heading',{name:'Mis entregas'})).toBeVisible();await expect(d.getByText('No hay entregas activas.')).toBeVisible();
  await a.getByRole('button',{name:'Reparto',exact:true}).click();await a.getByLabel('Repartidor',{exact:true}).selectOption({label:'Repartidor Uno'});await a.getByRole('button',{name:'Asignar repartidor'}).click();
  await expect(d.getByText('Calle prueba 123',{exact:true})).toBeVisible();await expect(d.getByRole('button',{name:'Salir a entregar'})).toBeDisabled();
  for(const state of ['PREPARING','READY'])expect((await a.request.post('/api/kitchen/state',{headers:{origin:baseURL!},data:{id:order.id,state}})).ok()).toBeTruthy();
  await expect(d.getByRole('button',{name:'Salir a entregar'})).toBeEnabled();await d.getByRole('button',{name:'Salir a entregar'}).click();await d.getByRole('button',{name:'Confirmar entrega'}).click();
  await expect(page.getByText('Entrega: Entregado')).toBeVisible();expect((await d.request.get('/api/accounts')).status()).toBe(403);
 }finally{await Promise.all([staff.close(),driver.close()]);await db.$transaction(async tx=>{await tx.audit.deleteMany({where:{tenantId:t.id}});await tx.orderItem.deleteMany({where:{order:{tenantId:t.id}}});await tx.order.deleteMany({where:{tenantId:t.id}});await tx.account.deleteMany({where:{tenantId:t.id}});await tx.product.deleteMany({where:{tenantId:t.id}});await tx.category.deleteMany({where:{tenantId:t.id}});await tx.user.deleteMany({where:{tenantId:t.id}});await tx.tenant.delete({where:{id:t.id}})})}
});
