BEGIN;
-- CreateTable
CREATE TABLE "Supply" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "minimum" DECIMAL(18,3),
    "unitCost" DECIMAL(18,4),
    "stock" DECIMAL(24,3) NOT NULL DEFAULT 0,
    "openingDay" TEXT,
    "openingQty" DECIMAL(24,3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Supply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ingredient" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "variant" TEXT NOT NULL DEFAULT '',
    "qty" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "Ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplyEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "delta" DECIMAL(24,3) NOT NULL,
    "balance" DECIMAL(24,3) NOT NULL,
    "cost" DECIMAL(18,4),
    "minimum" DECIMAL(18,3),
    "orderId" TEXT,
    "detail" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Supply_tenantId_name_key" ON "Supply"("tenantId", "name");

-- CreateIndex
CREATE INDEX "Ingredient_tenantId_productId_idx" ON "Ingredient"("tenantId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "Ingredient_productId_supplyId_variant_key" ON "Ingredient"("productId", "supplyId", "variant");

-- CreateIndex
CREATE INDEX "SupplyEvent_tenantId_day_idx" ON "SupplyEvent"("tenantId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyEvent_supplyId_orderId_key" ON "SupplyEvent"("supplyId", "orderId");

-- AddForeignKey
ALTER TABLE "Supply" ADD CONSTRAINT "Supply_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ingredient" ADD CONSTRAINT "Ingredient_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ingredient" ADD CONSTRAINT "Ingredient_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "Supply"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplyEvent" ADD CONSTRAINT "SupplyEvent_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "Supply"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Supply" ("id","tenantId","name","unit")
SELECT 'base-' || t.id || '-' || i.n, t.id, i.label, i.unit
FROM "Tenant" t CROSS JOIN (VALUES
(1,'Vaso chico','pza'),(2,'Vaso grande','pza'),(3,'Tapa chica','pza'),(4,'Tapa grande','pza'),
(5,'Hielo','g'),(6,'Crema batida','g'),(7,'Leche entera','ml'),(8,'Leche deslactosada','ml'),
(9,'Oreo','pza'),(10,'Mazapán','pza'),(11,'Yogur griego','g')
) AS i(n,label,unit)
WHERE t.slug IN ('la-central-ayuntamiento','la-central-iztacalco');
COMMIT;
