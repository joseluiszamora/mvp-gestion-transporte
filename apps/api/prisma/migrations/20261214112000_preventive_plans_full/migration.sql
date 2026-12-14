-- Add hours, specific date, configurable alert thresholds to maintenance_plans and create maintenance_templates
ALTER TABLE "maintenance_plans"
  ADD COLUMN "interval_hours" INTEGER,
  ADD COLUMN "last_done_hours" INTEGER,
  ADD COLUMN "current_hours" INTEGER,
  ADD COLUMN "next_due_hours" INTEGER,
  ADD COLUMN "specific_due_date" DATE,
  ADD COLUMN "alert_before_km" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN "alert_before_days" INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN "alert_before_hours" INTEGER NOT NULL DEFAULT 50;

CREATE TABLE "maintenance_templates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "interval_km" INTEGER,
  "interval_days" INTEGER,
  "interval_hours" INTEGER,
  "alert_before_km" INTEGER NOT NULL DEFAULT 500,
  "alert_before_days" INTEGER NOT NULL DEFAULT 15,
  "alert_before_hours" INTEGER NOT NULL DEFAULT 50,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "maintenance_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_templates_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "maintenance_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "maintenance_templates_company_id_active_name_idx" ON "maintenance_templates"("company_id", "active", "name");
