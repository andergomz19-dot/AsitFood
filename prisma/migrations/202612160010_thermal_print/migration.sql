ALTER TABLE "Tenant" ADD COLUMN "printSettings" JSONB NOT NULL DEFAULT '{}';
CREATE TYPE "PrintChannel" AS ENUM ('POS','KITCHEN');
CREATE TYPE "PrintState" AS ENUM ('PENDING','SENDING','SENT','FAILED','CANCELLED');
CREATE TABLE "PrintStation" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,"channel" "PrintChannel" NOT NULL,"tokenHash" TEXT NOT NULL UNIQUE,"lastSeen" TIMESTAMP(3),UNIQUE("tenantId","channel"));
CREATE TABLE "PrintJob" ("id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,"channel" "PrintChannel" NOT NULL,"sourceId" TEXT NOT NULL,"text" TEXT NOT NULL,"paper" INTEGER NOT NULL,"cut" BOOLEAN NOT NULL DEFAULT false,"state" "PrintState" NOT NULL DEFAULT 'PENDING',"claimId" TEXT,"attempts" INTEGER NOT NULL DEFAULT 0,"message" TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,UNIQUE("tenantId","channel","sourceId"));
CREATE INDEX "PrintJob_tenantId_channel_state_createdAt_idx" ON "PrintJob"("tenantId","channel","state","createdAt");
