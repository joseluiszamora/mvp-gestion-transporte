BEGIN;

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE', 'OUT_OF_SERVICE');

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "vehicle_type_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER,
    "color" TEXT,
    "chassis" TEXT,
    "engine" TEXT,
    "capacity_kg" DECIMAL(14,2),
    "purchased_on" DATE,
    "purchase_amount" DECIMAL(14,2),
    "status" "VehicleStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "vehicle_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_fuel_types" (
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "fuel_type_id" UUID NOT NULL,

    CONSTRAINT "vehicle_fuel_types_pkey" PRIMARY KEY ("company_id","vehicle_id","fuel_type_id")
);

-- CreateTable
CREATE TABLE "vehicle_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "document_type_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "issued_on" DATE,
    "expires_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_odometer_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "km" INTEGER NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),

    CONSTRAINT "vehicle_odometer_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicles_company_id_status_id_idx" ON "vehicles"("company_id", "status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_company_id_id_key" ON "vehicles"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_company_id_code_key" ON "vehicles"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_company_id_plate_key" ON "vehicles"("company_id", "plate");

-- CreateIndex
CREATE INDEX "vehicle_users_company_id_vehicle_id_assigned_at_idx" ON "vehicle_users"("company_id", "vehicle_id", "assigned_at");

-- CreateIndex
CREATE INDEX "vehicle_users_company_id_user_id_revoked_at_idx" ON "vehicle_users"("company_id", "user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "vehicle_fuel_types_company_id_fuel_type_id_idx" ON "vehicle_fuel_types"("company_id", "fuel_type_id");

-- CreateIndex
CREATE INDEX "vehicle_documents_company_id_vehicle_id_id_idx" ON "vehicle_documents"("company_id", "vehicle_id", "id");

-- CreateIndex
CREATE INDEX "vehicle_documents_company_id_document_type_id_idx" ON "vehicle_documents"("company_id", "document_type_id");

-- CreateIndex
CREATE INDEX "vehicle_odometer_logs_company_id_vehicle_id_occurred_at_idx" ON "vehicle_odometer_logs"("company_id", "vehicle_id", "occurred_at");

-- CreateIndex
CREATE INDEX "vehicle_odometer_logs_company_id_created_by_idx" ON "vehicle_odometer_logs"("company_id", "created_by");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_types_company_id_id_key" ON "vehicle_types"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_types_company_id_id_key" ON "document_types"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_types_company_id_id_key" ON "fuel_types"("company_id", "id");

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_vehicle_type_id_fkey" FOREIGN KEY ("company_id", "vehicle_type_id") REFERENCES "vehicle_types"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_users" ADD CONSTRAINT "vehicle_users_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_users" ADD CONSTRAINT "vehicle_users_company_id_user_id_fkey" FOREIGN KEY ("company_id", "user_id") REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_fuel_types" ADD CONSTRAINT "vehicle_fuel_types_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_fuel_types" ADD CONSTRAINT "vehicle_fuel_types_company_id_fuel_type_id_fkey" FOREIGN KEY ("company_id", "fuel_type_id") REFERENCES "fuel_types"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_documents" ADD CONSTRAINT "vehicle_documents_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_documents" ADD CONSTRAINT "vehicle_documents_company_id_document_type_id_fkey" FOREIGN KEY ("company_id", "document_type_id") REFERENCES "document_types"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_odometer_logs" ADD CONSTRAINT "vehicle_odometer_logs_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_odometer_logs" ADD CONSTRAINT "vehicle_odometer_logs_company_id_created_by_fkey" FOREIGN KEY ("company_id", "created_by") REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE vehicles ADD CONSTRAINT vehicles_plate_normalized CHECK (plate ~ '^[A-Z0-9]{3,16}$');
ALTER TABLE vehicles ADD CONSTRAINT vehicles_code_normalized CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{0,23}$');
ALTER TABLE vehicles ADD CONSTRAINT vehicles_numbers_valid CHECK (
  (year IS NULL OR year BETWEEN 1886 AND 2100)
  AND (capacity_kg IS NULL OR capacity_kg >= 0)
  AND (purchase_amount IS NULL OR purchase_amount >= 0)
);
ALTER TABLE vehicle_documents ADD CONSTRAINT vehicle_documents_dates_valid CHECK (
  issued_on IS NULL OR expires_on IS NULL OR issued_on <= expires_on
);
ALTER TABLE vehicle_odometer_logs ADD CONSTRAINT vehicle_odometer_nonnegative CHECK (km >= 0);

CREATE UNIQUE INDEX vehicle_users_active_pair_key
  ON vehicle_users (company_id, vehicle_id, user_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX vehicle_odometer_active_instant_key
  ON vehicle_odometer_logs (company_id, vehicle_id, occurred_at) WHERE voided_at IS NULL;

INSERT INTO permissions (code, description) VALUES
  ('vehicles.manage', 'Administrar flota, asignaciones, documentos y kilometraje'),
  ('vehicles.read_all', 'Consultar la flota de la empresa'),
  ('vehicles.read_assigned', 'Consultar los vehículos asignados')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE (roles.code IN ('ADMIN', 'SUPERVISOR') AND permissions.code IN ('vehicles.manage', 'vehicles.read_all'))
   OR (roles.code = 'CONSULTA' AND permissions.code = 'vehicles.read_all')
   OR (roles.code = 'CONDUCTOR' AND permissions.code = 'vehicles.read_assigned')
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
