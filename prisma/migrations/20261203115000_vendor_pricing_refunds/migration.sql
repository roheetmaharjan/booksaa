CREATE TYPE "ChargeCalculationType" AS ENUM ('PERCENTAGE', 'FIXED');
CREATE TYPE "ChargePaymentChannel" AS ENUM ('ONLINE', 'IN_PERSON', 'BOTH');
CREATE TYPE "PricingApplicationScope" AS ENUM ('ALL_SERVICES', 'SELECTED_SERVICES');
CREATE TYPE "TaxCalculationMethod" AS ENUM ('INCLUSIVE', 'EXCLUSIVE');
CREATE TYPE "ServicePricingMode" AS ENUM ('GLOBAL', 'CUSTOM', 'NONE');
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'MANUALLY_RECORDED');

ALTER TABLE "VendorSettings"
ADD COLUMN "refundPolicyEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allowServicePricingOptOut" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Service"
ADD COLUMN "pricingMode" "ServicePricingMode" NOT NULL DEFAULT 'GLOBAL';

ALTER TABLE "Bookings"
ADD COLUMN "pricingCurrencyCode" TEXT,
ADD COLUMN "pricingServiceAmount" DECIMAL(12,4),
ADD COLUMN "pricingChargeAmount" DECIMAL(12,4),
ADD COLUMN "pricingTaxAmount" DECIMAL(12,4),
ADD COLUMN "pricingTotalAmount" DECIMAL(12,4),
ADD COLUMN "pricingChannel" "ChargePaymentChannel",
ADD COLUMN "canceledAt" TIMESTAMP(3),
ADD COLUMN "cancellationReason" TEXT;

ALTER TABLE "Payment"
ADD COLUMN "refundedAmount" DECIMAL(12,4) NOT NULL DEFAULT 0;

CREATE TABLE "VendorServiceCharge" (
  "id" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "calculationType" "ChargeCalculationType" NOT NULL,
  "value" DECIMAL(12,4) NOT NULL,
  "applicationScope" "PricingApplicationScope" NOT NULL DEFAULT 'ALL_SERVICES',
  "paymentChannel" "ChargePaymentChannel" NOT NULL DEFAULT 'BOTH',
  "taxable" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VendorServiceCharge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VendorTax" (
  "id" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "rate" DECIMAL(8,4) NOT NULL,
  "calculationMethod" "TaxCalculationMethod" NOT NULL,
  "applicationScope" "PricingApplicationScope" NOT NULL DEFAULT 'ALL_SERVICES',
  "appliesToCharges" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VendorTax_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServiceChargeAssignment" (
  "serviceId" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  CONSTRAINT "ServiceChargeAssignment_pkey" PRIMARY KEY ("serviceId", "chargeId")
);

CREATE TABLE "ServiceTaxAssignment" (
  "serviceId" TEXT NOT NULL,
  "taxId" TEXT NOT NULL,
  CONSTRAINT "ServiceTaxAssignment_pkey" PRIMARY KEY ("serviceId", "taxId")
);

CREATE TABLE "BookingChargeSnapshot" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "chargeId" TEXT,
  "name" TEXT NOT NULL,
  "calculationType" "ChargeCalculationType" NOT NULL,
  "rateOrValue" DECIMAL(12,4) NOT NULL,
  "amount" DECIMAL(12,4) NOT NULL,
  "taxable" BOOLEAN NOT NULL DEFAULT false,
  "paymentChannel" "ChargePaymentChannel" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookingChargeSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BookingTaxSnapshot" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "taxId" TEXT,
  "name" TEXT NOT NULL,
  "rate" DECIMAL(8,4) NOT NULL,
  "calculationMethod" "TaxCalculationMethod" NOT NULL,
  "taxableServiceAmount" DECIMAL(12,4) NOT NULL,
  "taxableChargeAmount" DECIMAL(12,4) NOT NULL,
  "amount" DECIMAL(12,4) NOT NULL,
  "appliesToCharges" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookingTaxSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BookingPricingQuote" (
  "id" TEXT NOT NULL,
  "stripePaymentIntentId" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "professionalId" TEXT,
  "scheduledAt" TIMESTAMP(3) NOT NULL,
  "startTime" TEXT NOT NULL,
  "customerEmail" TEXT NOT NULL,
  "verificationId" TEXT NOT NULL,
  "currencyCode" TEXT NOT NULL,
  "paymentRequirement" TEXT NOT NULL,
  "paymentAmount" DECIMAL(12,4) NOT NULL,
  "depositAmount" DECIMAL(12,4) NOT NULL,
  "pricingServiceAmount" DECIMAL(12,4) NOT NULL,
  "pricingChargeAmount" DECIMAL(12,4) NOT NULL,
  "pricingTaxAmount" DECIMAL(12,4) NOT NULL,
  "pricingTotalAmount" DECIMAL(12,4) NOT NULL,
  "pricingChannel" "ChargePaymentChannel" NOT NULL,
  "pricingSnapshot" JSONB NOT NULL,
  "pricingFingerprint" TEXT NOT NULL,
  "bookingId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookingPricingQuote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RefundPolicyRule" (
  "id" TEXT NOT NULL,
  "vendorId" TEXT NOT NULL,
  "minimumHoursBefore" INTEGER NOT NULL,
  "refundPercentage" DECIMAL(5,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RefundPolicyRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentRefund" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "amount" DECIMAL(12,4) NOT NULL,
  "status" "RefundStatus" NOT NULL,
  "method" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "stripeRefundId" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VendorServiceCharge_vendorId_name_key" ON "VendorServiceCharge"("vendorId", "name");
CREATE INDEX "VendorServiceCharge_vendorId_active_idx" ON "VendorServiceCharge"("vendorId", "active");
CREATE INDEX "VendorServiceCharge_vendorId_applicationScope_paymentChannel_idx" ON "VendorServiceCharge"("vendorId", "applicationScope", "paymentChannel");
CREATE UNIQUE INDEX "VendorTax_vendorId_name_key" ON "VendorTax"("vendorId", "name");
CREATE INDEX "VendorTax_vendorId_active_idx" ON "VendorTax"("vendorId", "active");
CREATE INDEX "VendorTax_vendorId_applicationScope_idx" ON "VendorTax"("vendorId", "applicationScope");
CREATE INDEX "ServiceChargeAssignment_chargeId_idx" ON "ServiceChargeAssignment"("chargeId");
CREATE INDEX "ServiceTaxAssignment_taxId_idx" ON "ServiceTaxAssignment"("taxId");
CREATE INDEX "BookingChargeSnapshot_bookingId_idx" ON "BookingChargeSnapshot"("bookingId");
CREATE INDEX "BookingChargeSnapshot_chargeId_idx" ON "BookingChargeSnapshot"("chargeId");
CREATE INDEX "BookingTaxSnapshot_bookingId_idx" ON "BookingTaxSnapshot"("bookingId");
CREATE INDEX "BookingTaxSnapshot_taxId_idx" ON "BookingTaxSnapshot"("taxId");
CREATE UNIQUE INDEX "RefundPolicyRule_vendorId_minimumHoursBefore_key" ON "RefundPolicyRule"("vendorId", "minimumHoursBefore");
CREATE INDEX "RefundPolicyRule_vendorId_minimumHoursBefore_idx" ON "RefundPolicyRule"("vendorId", "minimumHoursBefore");
CREATE UNIQUE INDEX "PaymentRefund_stripeRefundId_key" ON "PaymentRefund"("stripeRefundId");
CREATE UNIQUE INDEX "PaymentRefund_idempotencyKey_key" ON "PaymentRefund"("idempotencyKey");
CREATE UNIQUE INDEX "BookingPricingQuote_stripePaymentIntentId_key" ON "BookingPricingQuote"("stripePaymentIntentId");
CREATE UNIQUE INDEX "BookingPricingQuote_bookingId_key" ON "BookingPricingQuote"("bookingId");
CREATE INDEX "BookingPricingQuote_vendorId_createdAt_idx" ON "BookingPricingQuote"("vendorId", "createdAt");
CREATE INDEX "BookingPricingQuote_serviceId_idx" ON "BookingPricingQuote"("serviceId");
CREATE INDEX "PaymentRefund_paymentId_createdAt_idx" ON "PaymentRefund"("paymentId", "createdAt");

ALTER TABLE "VendorServiceCharge" ADD CONSTRAINT "VendorServiceCharge_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorTax" ADD CONSTRAINT "VendorTax_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceChargeAssignment" ADD CONSTRAINT "ServiceChargeAssignment_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceChargeAssignment" ADD CONSTRAINT "ServiceChargeAssignment_chargeId_fkey"
FOREIGN KEY ("chargeId") REFERENCES "VendorServiceCharge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceTaxAssignment" ADD CONSTRAINT "ServiceTaxAssignment_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceTaxAssignment" ADD CONSTRAINT "ServiceTaxAssignment_taxId_fkey"
FOREIGN KEY ("taxId") REFERENCES "VendorTax"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingChargeSnapshot" ADD CONSTRAINT "BookingChargeSnapshot_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "Bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingChargeSnapshot" ADD CONSTRAINT "BookingChargeSnapshot_chargeId_fkey"
FOREIGN KEY ("chargeId") REFERENCES "VendorServiceCharge"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BookingTaxSnapshot" ADD CONSTRAINT "BookingTaxSnapshot_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "Bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingTaxSnapshot" ADD CONSTRAINT "BookingTaxSnapshot_taxId_fkey"
FOREIGN KEY ("taxId") REFERENCES "VendorTax"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RefundPolicyRule" ADD CONSTRAINT "RefundPolicyRule_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_paymentId_fkey"
FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_createdByUserId_fkey"
FOREIGN KEY ("createdByUserId") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BookingPricingQuote" ADD CONSTRAINT "BookingPricingQuote_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingPricingQuote" ADD CONSTRAINT "BookingPricingQuote_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingPricingQuote" ADD CONSTRAINT "BookingPricingQuote_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "Bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "RefundPolicyRule" ("id", "vendorId", "minimumHoursBefore", "refundPercentage", "updatedAt")
SELECT gen_random_uuid()::text, "id", rule."minimumHoursBefore", rule."refundPercentage", CURRENT_TIMESTAMP
FROM "Vendors"
CROSS JOIN (VALUES (24, 100.00), (6, 50.00), (0, 0.00)) AS rule("minimumHoursBefore", "refundPercentage");
