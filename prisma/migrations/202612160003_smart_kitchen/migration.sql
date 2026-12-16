ALTER TABLE "Order" ADD COLUMN "preparingAt" TIMESTAMP(3), ADD COLUMN "readyAt" TIMESTAMP(3);
CREATE INDEX "Order_tenantId_readyAt_idx" ON "Order"("tenantId","readyAt");
