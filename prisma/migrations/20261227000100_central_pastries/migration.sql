BEGIN;
INSERT INTO "Category" ("id","tenantId","name","position","active")
SELECT 'pastry-' || id,id,'Repostería',3,true FROM "Tenant"
WHERE slug IN ('la-central-ayuntamiento','la-central-iztacalco')
ON CONFLICT ("tenantId","name") DO NOTHING;

INSERT INTO "Product" (id,"tenantId","categoryId",name,description,price,available,photos,"aiPhotos")
SELECT 'pastry-' || t.id || '-' || i.n,t.id,c.id,i.name,i.description,0,false,
       ARRAY['/la-central/reposteria-' || i.n || '.webp'],
       ARRAY['/la-central/reposteria-' || i.n || '.webp']
FROM "Tenant" t JOIN "Category" c ON c."tenantId"=t.id AND c.name='Repostería'
CROSS JOIN (VALUES
  (1,'Cheesecake','Pastel de queso de textura cremosa.'),
  (2,'Pay de limón','Pay cremoso con un toque cítrico de limón.'),
  (3,'Pastel Matilda','Pastel de chocolate de sabor intenso.'),
  (4,'Oreja','Hojaldre crujiente en forma de corazón.'),
  (5,'Donitas','Donas en versión mini para acompañar tu café.'),
  (6,'Cubiletes','Pan dulce tradicional horneado en molde individual.'),
  (7,'Galletas','Un clásico para acompañar tu bebida favorita.')
) i(n,name,description)
WHERE t.slug IN ('la-central-ayuntamiento','la-central-iztacalco')
AND NOT EXISTS (SELECT 1 FROM "Product" p WHERE p."tenantId"=t.id AND lower(trim(p.name))=lower(i.name))
ON CONFLICT (id) DO NOTHING;
COMMIT;
