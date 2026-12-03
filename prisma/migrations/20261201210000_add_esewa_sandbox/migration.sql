ALTER TABLE "Vendors"
ADD COLUMN "esewaProductCode" TEXT,
ADD COLUMN "esewaSecretKey" TEXT;

ALTER TABLE "Bookings"
ADD COLUMN "esewaTransactionUuid" TEXT,
ADD COLUMN "esewaReferenceId" TEXT;

CREATE UNIQUE INDEX "Bookings_esewaTransactionUuid_key"
ON "Bookings"("esewaTransactionUuid");
