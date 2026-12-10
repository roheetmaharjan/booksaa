-- Professional Portal, step 1: login link, custom access levels, services, working hours, time off.
-- See documentation/PROFESSIONAL_PORTAL_PLAN.md.

-- Role row for professional logins (data, not an enum).
INSERT INTO "Role" ("id", "name")
VALUES (gen_random_uuid()::text, 'PROFESSIONAL')
ON CONFLICT ("name") DO NOTHING;

-- AlterTable
ALTER TABLE "Users" ADD COLUMN     "inviteAcceptedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Professional" ADD COLUMN     "accessLevelId" TEXT,
ADD COLUMN     "userId" TEXT;

-- ---------------------------------------------------------------------------
-- VendorAccessLevel: from "one optional override row per built-in level"
-- to "every level a business has, built-in and custom".
-- ---------------------------------------------------------------------------

-- DropIndex
DROP INDEX "VendorAccessLevel_vendorId_level_key";

-- "name" starts nullable so existing rows can be filled in first.
ALTER TABLE "VendorAccessLevel" ADD COLUMN     "description" TEXT,
ADD COLUMN     "isSystem" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "name" TEXT;

-- Existing rows are permission overrides of built-in levels: they become the built-in rows,
-- so customised permissions are kept.
UPDATE "VendorAccessLevel"
SET "isSystem" = true,
    "name" = CASE "level"
      WHEN 'OWNER' THEN 'Owner'
      WHEN 'MANAGER' THEN 'Manager'
      WHEN 'ADMIN' THEN 'Admin'
      WHEN 'PROFESSIONAL' THEN 'Professionals'
    END;

-- Create the built-in rows every business is missing. Empty permissions mean
-- "use the defaults"; resolvePermissions fills them in when read.
INSERT INTO "VendorAccessLevel" ("id", "vendorId", "name", "isSystem", "level", "permissions", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, v."id", t."name", true, t."level"::"AccessLevel", '{}'::jsonb, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Vendors" v
CROSS JOIN (VALUES
  ('OWNER', 'Owner'),
  ('MANAGER', 'Manager'),
  ('ADMIN', 'Admin'),
  ('PROFESSIONAL', 'Professionals')
) AS t("level", "name")
WHERE NOT EXISTS (
  SELECT 1 FROM "VendorAccessLevel" a
  WHERE a."vendorId" = v."id" AND a."level" = t."level"::"AccessLevel"
);

ALTER TABLE "VendorAccessLevel" ALTER COLUMN "name" SET NOT NULL;

-- CreateIndex
CREATE INDEX "VendorAccessLevel_vendorId_level_idx" ON "VendorAccessLevel"("vendorId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "VendorAccessLevel_vendorId_name_key" ON "VendorAccessLevel"("vendorId", "name");

-- Point every professional at the built-in row matching its current access level.
UPDATE "Professional" p
SET "accessLevelId" = a."id"
FROM "VendorAccessLevel" a
WHERE a."vendorId" = p."vendorId"
  AND a."level" = p."accessLevel"
  AND a."isSystem" = true;

-- ---------------------------------------------------------------------------
-- New tables
-- ---------------------------------------------------------------------------

-- CreateTable
CREATE TABLE "ProfessionalWorkingHour" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "isWorking" BOOLEAN NOT NULL DEFAULT false,
    "startTime" TEXT,
    "endTime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfessionalWorkingHour_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfessionalTimeOff" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfessionalTimeOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ProfessionalToService" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProfessionalToService_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProfessionalWorkingHour_professionalId_day_key" ON "ProfessionalWorkingHour"("professionalId", "day");

-- CreateIndex
CREATE INDEX "ProfessionalTimeOff_professionalId_startsAt_idx" ON "ProfessionalTimeOff"("professionalId", "startsAt");

-- CreateIndex
CREATE INDEX "ProfessionalTimeOff_vendorId_idx" ON "ProfessionalTimeOff"("vendorId");

-- CreateIndex
CREATE INDEX "_ProfessionalToService_B_index" ON "_ProfessionalToService"("B");

-- CreateIndex
CREATE UNIQUE INDEX "Professional_userId_key" ON "Professional"("userId");

-- CreateIndex
CREATE INDEX "Professional_accessLevelId_idx" ON "Professional"("accessLevelId");

-- AddForeignKey
ALTER TABLE "Professional" ADD CONSTRAINT "Professional_accessLevelId_fkey" FOREIGN KEY ("accessLevelId") REFERENCES "VendorAccessLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Professional" ADD CONSTRAINT "Professional_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfessionalWorkingHour" ADD CONSTRAINT "ProfessionalWorkingHour_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfessionalTimeOff" ADD CONSTRAINT "ProfessionalTimeOff_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfessionalTimeOff" ADD CONSTRAINT "ProfessionalTimeOff_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProfessionalToService" ADD CONSTRAINT "_ProfessionalToService_A_fkey" FOREIGN KEY ("A") REFERENCES "Professional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProfessionalToService" ADD CONSTRAINT "_ProfessionalToService_B_fkey" FOREIGN KEY ("B") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
