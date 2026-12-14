-- Centralized odometer control: source, replacement, anomaly detection, notes, and void reason
CREATE TYPE "OdometerSource" AS ENUM (
  'FUEL',
  'TRIP_START',
  'TRIP_END',
  'INSPECTION',
  'WORKSHOP_ENTRY',
  'WORKSHOP_EXIT',
  'MANUAL',
  'GPS'
);

ALTER TABLE "vehicle_odometer_logs"
  ADD COLUMN "source" "OdometerSource" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "is_replacement" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "anomaly_flag" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "void_reason" TEXT;

UPDATE "vehicle_odometer_logs"
  SET "source" = 'FUEL'
  WHERE "source_movement_id" IS NOT NULL;
