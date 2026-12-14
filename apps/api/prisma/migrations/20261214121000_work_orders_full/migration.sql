-- Full work orders: 11 states, OT numbering, priority, budget, workshop entry/exit, conformity, cancel reason, and multiple services
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'WAITING_PARTS';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'VERIFICATION';
ALTER TYPE "MaintenanceStatus" ADD VALUE IF NOT EXISTS 'CLOSED';

ALTER TABLE "maintenance_orders"
  ADD COLUMN "order_number" TEXT,
  ADD COLUMN "priority" "FaultSeverity" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "requested_on" DATE,
  ADD COLUMN "requested_by" UUID,
  ADD COLUMN "responsible_id" UUID,
  ADD COLUMN "workshop_entry_at" TIMESTAMPTZ(3),
  ADD COLUMN "workshop_exit_at" TIMESTAMPTZ(3),
  ADD COLUMN "estimated_cost" DECIMAL(14, 2),
  ADD COLUMN "budget_approved" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "conformity_notes" TEXT,
  ADD COLUMN "cancel_reason" TEXT;

ALTER TABLE "maintenance_orders"
  ADD CONSTRAINT "maintenance_orders_company_id_order_number_key" UNIQUE ("company_id", "order_number");

CREATE TABLE "maintenance_order_services" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "description" TEXT NOT NULL,
  "cost" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_order_services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_order_services_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_order_services_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "maintenance_orders"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_order_services_company_id_order_id_idx" ON "maintenance_order_services"("company_id", "order_id");
