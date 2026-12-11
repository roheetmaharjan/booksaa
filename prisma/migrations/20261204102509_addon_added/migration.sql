-- DropIndex
DROP INDEX "SubscriptionPaymentHistory_vendorAddOnId_idx";

-- RenameIndex
ALTER INDEX "VendorServiceCharge_vendorId_applicationScope_paymentChannel_id" RENAME TO "VendorServiceCharge_vendorId_applicationScope_paymentChanne_idx";
