BEGIN;

CREATE TABLE "fuel_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "movement_id" UUID NOT NULL,
    "fuel_type_id" UUID NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_price" DECIMAL(14,4) NOT NULL,
    "odometer_km" INTEGER NOT NULL,
    "full_tank" BOOLEAN NOT NULL DEFAULT false,
    "station" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fuel_records_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "fuel_records_movement_fkey" FOREIGN KEY ("company_id", "movement_id")
      REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "fuel_records_fuel_type_fkey" FOREIGN KEY ("company_id", "fuel_type_id")
      REFERENCES "fuel_types"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "fuel_records_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "fuel_records_unit_price_positive" CHECK ("unit_price" > 0),
    CONSTRAINT "fuel_records_odometer_non_negative" CHECK ("odometer_km" >= 0),
    CONSTRAINT "fuel_records_station_length" CHECK ("station" IS NULL OR char_length("station") <= 120)
);

CREATE UNIQUE INDEX "fuel_records_company_id_movement_id_key"
  ON "fuel_records"("company_id", "movement_id");
CREATE INDEX "fuel_records_company_id_fuel_type_id_idx"
  ON "fuel_records"("company_id", "fuel_type_id");

ALTER TABLE "vehicle_odometer_logs"
  ADD COLUMN "source_movement_id" UUID;

ALTER TABLE "vehicle_odometer_logs"
  ADD CONSTRAINT "vehicle_odometer_logs_source_movement_fkey"
  FOREIGN KEY ("company_id", "source_movement_id")
  REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "vehicle_odometer_logs_company_id_source_movement_id_idx"
  ON "vehicle_odometer_logs"("company_id", "source_movement_id");

CREATE UNIQUE INDEX "vehicle_odometer_logs_company_source_active_key"
  ON "vehicle_odometer_logs"("company_id", "source_movement_id")
  WHERE "source_movement_id" IS NOT NULL AND "voided_at" IS NULL;

COMMIT;
