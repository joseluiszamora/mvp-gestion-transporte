-- Maintenance module: workshops, preventive plans, orders, and parts
CREATE TYPE "WorkshopKind" AS ENUM ('WORKSHOP', 'MECHANIC', 'DEALERSHIP');
CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVE', 'CORRECTIVE');
CREATE TYPE "MaintenanceStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

CREATE TABLE "workshops" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "WorkshopKind" NOT NULL DEFAULT 'WORKSHOP',
  "specialty" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workshops_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workshops_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "workshops_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "workshops_company_id_active_name_idx" ON "workshops"("company_id", "active", "name");

CREATE TABLE "maintenance_plans" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "interval_km" INTEGER,
  "interval_days" INTEGER,
  "last_done_km" INTEGER,
  "last_done_date" DATE,
  "next_due_km" INTEGER,
  "next_due_date" DATE,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_plans_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "maintenance_plans_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_plans_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_plans_company_id_vehicle_id_active_idx" ON "maintenance_plans"("company_id", "vehicle_id", "active");

CREATE TABLE "maintenance_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "workshop_id" UUID,
  "plan_id" UUID,
  "movement_id" UUID,
  "type" "MaintenanceType" NOT NULL,
  "status" "MaintenanceStatus" NOT NULL DEFAULT 'SCHEDULED',
  "title" TEXT NOT NULL,
  "diagnosis" TEXT,
  "work_done" TEXT,
  "service_date" DATE NOT NULL,
  "completed_on" DATE,
  "odometer_km" INTEGER,
  "labor_cost" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_orders_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "maintenance_orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_orders_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_orders_company_id_workshop_id_fkey" FOREIGN KEY ("company_id", "workshop_id") REFERENCES "workshops"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_orders_company_id_plan_id_fkey" FOREIGN KEY ("company_id", "plan_id") REFERENCES "maintenance_plans"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_orders_company_id_movement_id_fkey" FOREIGN KEY ("company_id", "movement_id") REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_orders_company_id_vehicle_id_service_date_idx" ON "maintenance_orders"("company_id", "vehicle_id", "service_date");
CREATE INDEX "maintenance_orders_company_id_status_service_date_idx" ON "maintenance_orders"("company_id", "status", "service_date");

CREATE TABLE "maintenance_parts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "brand" TEXT,
  "quantity" DECIMAL(14, 4) NOT NULL,
  "unit_price" DECIMAL(14, 4) NOT NULL,
  "subtotal" DECIMAL(14, 2) NOT NULL,
  "warranty_until" DATE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_parts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_parts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "maintenance_parts_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "maintenance_orders"("company_id", "id") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_parts_company_id_order_id_idx" ON "maintenance_parts"("company_id", "order_id");
