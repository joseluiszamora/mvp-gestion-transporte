-- Fault reports and breakdowns submodule
CREATE TYPE "FaultSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "OperationalAvailability" AS ENUM ('OPERATIONAL', 'LIMITED', 'OUT_OF_SERVICE');
CREATE TYPE "FaultReportStatus" AS ENUM ('REPORTED', 'EVALUATING', 'APPROVED', 'REJECTED', 'LINKED_TO_ORDER', 'RESOLVED', 'CLOSED');

CREATE TABLE "fault_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "reported_by" UUID NOT NULL,
  "category_id" UUID,
  "order_id" UUID,
  "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "odometer_km" INTEGER,
  "gps_lat" DECIMAL(10, 7),
  "gps_lng" DECIMAL(10, 7),
  "gps_label" TEXT,
  "description" TEXT NOT NULL,
  "severity" "FaultSeverity" NOT NULL DEFAULT 'MEDIUM',
  "availability" "OperationalAvailability" NOT NULL DEFAULT 'OPERATIONAL',
  "trip_reference" TEXT,
  "observations" TEXT,
  "status" "FaultReportStatus" NOT NULL DEFAULT 'REPORTED',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fault_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fault_reports_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "fault_reports_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "fault_reports_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "fault_reports_company_id_category_id_fkey" FOREIGN KEY ("company_id", "category_id") REFERENCES "maintenance_categories"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "fault_reports_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "maintenance_orders"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "fault_reports_company_id_status_severity_reported_at_idx" ON "fault_reports"("company_id", "status", "severity", "reported_at");
CREATE INDEX "fault_reports_company_id_vehicle_id_reported_at_idx" ON "fault_reports"("company_id", "vehicle_id", "reported_at");
CREATE INDEX "fault_reports_company_id_order_id_idx" ON "fault_reports"("company_id", "order_id");
