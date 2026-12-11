CREATE TABLE "AddOn" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "monthlyPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isFree" BOOLEAN NOT NULL DEFAULT false,
    "featureAvailable" BOOLEAN NOT NULL DEFAULT true,
    "availableForPurchase" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AddOn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VendorAddOn" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "addOnId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INACTIVE',
    "complimentary" BOOLEAN NOT NULL DEFAULT false,
    "monthlyPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "activationDate" TIMESTAMP(3),
    "nextBillingDate" TIMESTAMP(3),
    "stripePaymentIntentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VendorAddOn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AddOn_key_key" ON "AddOn"("key");
CREATE UNIQUE INDEX "VendorAddOn_stripePaymentIntentId_key" ON "VendorAddOn"("stripePaymentIntentId");
CREATE UNIQUE INDEX "VendorAddOn_vendorId_addOnId_key" ON "VendorAddOn"("vendorId", "addOnId");
CREATE INDEX "VendorAddOn_vendorId_status_idx" ON "VendorAddOn"("vendorId", "status");

ALTER TABLE "VendorAddOn" ADD CONSTRAINT "VendorAddOn_vendorId_fkey"
  FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorAddOn" ADD CONSTRAINT "VendorAddOn_addOnId_fkey"
  FOREIGN KEY ("addOnId") REFERENCES "AddOn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "AddOn" ("id", "key", "name", "monthlyPrice", "isFree", "featureAvailable", "availableForPurchase", "updatedAt")
VALUES ('forms-addon', 'forms', 'Forms', 25.00, false, true, true, CURRENT_TIMESTAMP);

ALTER TABLE "SubscriptionPaymentHistory" ADD COLUMN "vendorAddOnId" TEXT;
ALTER TABLE "SubscriptionPaymentHistory" ADD CONSTRAINT "SubscriptionPaymentHistory_vendorAddOnId_fkey"
  FOREIGN KEY ("vendorAddOnId") REFERENCES "VendorAddOn"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SubscriptionPaymentHistory_vendorAddOnId_idx" ON "SubscriptionPaymentHistory"("vendorAddOnId");
ALTER TABLE "SubscriptionPaymentHistory" ADD COLUMN "retryCount" INTEGER NOT NULL DEFAULT 0;
