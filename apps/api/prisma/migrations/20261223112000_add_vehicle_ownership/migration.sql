-- CreateEnum
CREATE TYPE "VehicleOwnership" AS ENUM ('OWN', 'ASSOCIATED');

-- AlterTable
ALTER TABLE "vehicles"
  ADD COLUMN "ownership_type" "VehicleOwnership" NOT NULL DEFAULT 'OWN',
  ADD COLUMN "owner_name" TEXT,
  ADD COLUMN "owner_contact" TEXT;
