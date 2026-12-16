import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {db} from '../../lib/db';
import {hashPassword} from '../../lib/password';
test('Master: login separado, alta, licencia y suspensión',async({page})=>{
 const email=randomUUID()+'@test.test',slug='master-e2e-'+randomUUID().slice(0,8);
 const m=await db.masterOperator.create({data:{email,name:'Master QA',passwordHash:hashPassword('Master-test-only-2026!')}});
 try{
  await page.goto('/master/login');await page.getByLabel('Correo interno').fill(email);await page.getByLabel('Contraseña',{exact:true}).fill('Master-test-only-2026!');
  await page.getByRole('button',{name:'Entrar a Master Control'}).click();await expect(page).toHaveURL(/\/master$/);
  expect((await page.request.get('/api/me')).status()).toBe(401);
  await page.getByRole('button',{name:'Nuevo restaurante'}).click();
  await page.getByLabel('Nombre comercial').fill('Restaurante Master QA');
  await page.getByLabel('Identificador del negocio').fill(slug);
  await page.getByLabel('Correo del administrador').fill('admin@master.test');
  await page.getByLabel(/Contraseña inicial/).fill('Tenant-test-only-2026!');
  await page.getByRole('button',{name:'Crear restaurante',exact:true}).click();
  const card=page.locator('article').filter({hasText:slug});await expect(card).toBeVisible();
  await card.getByRole('button',{name:'Licencia y módulos'}).click();
  await page.getByLabel('Plan',{exact:true}).selectOption('PRO');await page.getByLabel('Permitir generación IA').check();
  await page.getByRole('button',{name:'Guardar licencia'}).click();await expect(card.getByText(/PRO/)).toBeVisible();
  await card.getByRole('button',{name:'Suspender negocio'}).click();await page.getByLabel('Motivo').fill('Prueba de suspensión');
  await page.getByRole('button',{name:'Confirmar suspensión'}).click();await expect(card.getByText('Suspendido',{exact:true})).toBeVisible();
  expect((await page.request.get('/api/public/'+slug+'/menu')).status()).toBe(403);
  await card.getByRole('button',{name:'Reactivar negocio'}).click();await page.getByLabel('Motivo').fill('Prueba de reactivación');
  await page.getByRole('button',{name:'Confirmar reactivación'}).click();await expect(card.getByText('Activo',{exact:true})).toBeVisible();
  expect((await page.request.get('/api/public/'+slug+'/menu')).ok()).toBeTruthy();
 }finally{
  await db.masterAudit.deleteMany({where:{operatorId:m.id}});await db.masterOperator.delete({where:{id:m.id}});
  const t=await db.tenant.findUnique({where:{slug}});if(t){await db.user.deleteMany({where:{tenantId:t.id}});await db.tenant.delete({where:{id:t.id}})}
 }
});
