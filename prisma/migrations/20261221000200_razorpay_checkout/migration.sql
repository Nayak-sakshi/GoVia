ALTER TYPE "PaymentStatus" ADD VALUE 'PAID';
ALTER TABLE "Payment" ADD COLUMN "orderId" TEXT;
CREATE UNIQUE INDEX "Payment_orderId_key" ON "Payment"("orderId");
