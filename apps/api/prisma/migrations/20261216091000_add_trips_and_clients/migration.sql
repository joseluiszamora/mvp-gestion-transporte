DO $$ BEGIN
  CREATE TYPE "TripServiceType" AS ENUM ('CONTRACT', 'DISTRIBUTION', 'CRATE_PICKUP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TripMode" AS ENUM ('ONE_WAY', 'ROUND_TRIP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TripStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "clients" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "nit" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "clients_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "clients_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_clients_company_name" ON "clients"("company_id", "name");
CREATE INDEX IF NOT EXISTS "idx_clients_company_active" ON "clients"("company_id", "active");

CREATE TABLE IF NOT EXISTS "trips" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "service_type" "TripServiceType" NOT NULL,
  "trip_mode" "TripMode",
  "status" "TripStatus" NOT NULL DEFAULT 'SCHEDULED',
  "client_id" UUID,
  "vehicle_id" UUID NOT NULL,
  "driver_user_id" UUID NOT NULL,
  "helper_user_id" UUID,
  "departure_date" DATE NOT NULL,
  "return_date" DATE,
  "origin" TEXT,
  "destination" TEXT,
  "route_name" TEXT,
  "delivery_points_count" INTEGER,
  "collected_amount" DECIMAL(14, 2),
  "crate_count" INTEGER,
  "agreed_amount" DECIMAL(14, 2),
  "start_odometer_km" INTEGER,
  "end_odometer_km" INTEGER,
  "cargo_description" TEXT,
  "notes" TEXT,
  "cancel_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "trips_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "trips_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "trips_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT "trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "trips_driver_user_id_fkey" FOREIGN KEY ("driver_user_id") REFERENCES "company_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "trips_helper_user_id_fkey" FOREIGN KEY ("helper_user_id") REFERENCES "company_users"("id") ON DELETE SET NULL ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_trips_company_code" ON "trips"("company_id", "code");
CREATE INDEX IF NOT EXISTS "idx_trips_company_date_status" ON "trips"("company_id", "departure_date", "status");
CREATE INDEX IF NOT EXISTS "idx_trips_company_vehicle" ON "trips"("company_id", "vehicle_id");
CREATE INDEX IF NOT EXISTS "idx_trips_company_client" ON "trips"("company_id", "client_id");

ALTER TABLE "financial_movements"
  ADD COLUMN IF NOT EXISTS "trip_id" UUID;

DO $$ BEGIN
  ALTER TABLE "financial_movements"
    ADD CONSTRAINT "financial_movements_trip_id_fkey"
    FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "financial_movements_company_id_trip_id_idx"
  ON "financial_movements"("company_id", "trip_id");

-- Seed default clients (Proesa, Sofía) for existing companies
INSERT INTO "clients" ("company_id", "name")
SELECT c.id, v.name
FROM "companies" c
CROSS JOIN (VALUES ('Proesa'), ('Sofía')) AS v(name)
ON CONFLICT ("company_id", "name") DO NOTHING;
