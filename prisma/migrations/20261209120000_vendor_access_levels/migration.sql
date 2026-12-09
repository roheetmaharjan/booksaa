-- CreateEnum
CREATE TYPE "AccessLevel" AS ENUM ('OWNER', 'MANAGER', 'ADMIN', 'PROFESSIONAL');

-- CreateTable
CREATE TABLE "VendorAccessLevel" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "level" "AccessLevel" NOT NULL,
    "permissions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorAccessLevel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VendorAccessLevel_vendorId_level_key" ON "VendorAccessLevel"("vendorId", "level");

-- AddForeignKey
ALTER TABLE "VendorAccessLevel" ADD CONSTRAINT "VendorAccessLevel_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
