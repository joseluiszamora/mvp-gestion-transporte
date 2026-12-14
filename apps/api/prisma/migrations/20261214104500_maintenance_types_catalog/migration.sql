-- Maintenance types catalog and link on maintenance_orders
CREATE TABLE "maintenance_types" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_types_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_types_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "maintenance_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_types_company_id_active_id_idx" ON "maintenance_types"("company_id", "active", "id");

ALTER TABLE "maintenance_orders" ADD COLUMN "maintenance_type_id" UUID;
ALTER TABLE "maintenance_orders"
  ADD CONSTRAINT "maintenance_orders_company_id_maintenance_type_id_fkey"
  FOREIGN KEY ("company_id", "maintenance_type_id")
  REFERENCES "maintenance_types"("company_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "maintenance_orders_company_id_maintenance_type_id_idx" ON "maintenance_orders"("company_id", "maintenance_type_id");
