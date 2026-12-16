ALTER TABLE "Payment" ADD COLUMN "loyaltyTicketCode" TEXT, ADD COLUMN "loyaltyTicketPoints" INTEGER NOT NULL DEFAULT 0 CHECK ("loyaltyTicketPoints" >= 0);
CREATE UNIQUE INDEX "Payment_loyaltyTicketCode_key" ON "Payment"("loyaltyTicketCode");
