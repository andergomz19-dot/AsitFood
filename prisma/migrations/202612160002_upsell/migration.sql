ALTER TABLE "Product" ADD COLUMN "recommendationIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "OrderItem" ADD COLUMN "suggestedBy" TEXT;
