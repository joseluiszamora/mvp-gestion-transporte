-- Extend maintenance_order_services to support full mixed interventions
ALTER TABLE "maintenance_order_services"
  ADD COLUMN "maintenance_type_id" UUID,
  ADD COLUMN "diagnosis" TEXT,
  ADD COLUMN "failure_cause" TEXT,
  ADD COLUMN "work_done" TEXT,
  ADD COLUMN "technician" TEXT,
  ADD COLUMN "started_on" DATE,
  ADD COLUMN "finished_on" DATE,
  ADD COLUMN "odometer_km" INTEGER,
  ADD COLUMN "result" TEXT,
  ADD COLUMN "recommendations" TEXT,
  ADD COLUMN "warranty_until" DATE;

ALTER TABLE "maintenance_order_services"
  ADD CONSTRAINT "maintenance_order_services_company_id_maintenance_type_id_fkey"
  FOREIGN KEY ("company_id", "maintenance_type_id")
  REFERENCES "maintenance_types"("company_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
