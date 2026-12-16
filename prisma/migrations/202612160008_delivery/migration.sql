ALTER TYPE "Role" ADD VALUE 'DRIVER';
ALTER TABLE "Tenant" ADD COLUMN "deliveryEnabled" BOOLEAN NOT NULL DEFAULT false;
CREATE TYPE "DeliveryState" AS ENUM ('WAITING','ASSIGNED','OUT','DELIVERED','FAILED','CANCELLED');
CREATE TABLE "Delivery" ("id" TEXT NOT NULL PRIMARY KEY,"accountId" TEXT NOT NULL UNIQUE REFERENCES "Account"("id") ON DELETE CASCADE,"phone" TEXT NOT NULL,"address" TEXT NOT NULL,"instructions" TEXT NOT NULL DEFAULT '',"state" "DeliveryState" NOT NULL DEFAULT 'WAITING',"driverId" TEXT,"assignedAt" TIMESTAMP(3),"departedAt" TIMESTAMP(3),"deliveredAt" TIMESTAMP(3),"failureReason" TEXT);
CREATE INDEX "Delivery_driverId_state_idx" ON "Delivery"("driverId","state");
