BEGIN;

CREATE TYPE "IncomeMode" AS ENUM ('SERVICE', 'DAILY');
CREATE TYPE "FinancialMovementStatus" AS ENUM ('ACTIVE', 'VOIDED');

ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_company_id_id_key" UNIQUE ("company_id", "id");
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_id_key" UNIQUE ("company_id", "id");
ALTER TABLE "audit_logs"
  ADD COLUMN "before" JSONB,
  ADD COLUMN "after" JSONB,
  ADD COLUMN "reason" TEXT;

CREATE TABLE "financial_movements" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "type" "FinancialType" NOT NULL,
    "income_mode" "IncomeMode",
    "vehicle_id" UUID,
    "category_id" UUID NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "supplier_id" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "description" TEXT,
    "reference" TEXT,
    "operation_date" DATE NOT NULL,
    "occurred_at" TIMESTAMPTZ(3),
    "status" "FinancialMovementStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "voided_by" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creation_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_movements_company_id_id_key" UNIQUE ("company_id", "id"),
    CONSTRAINT "financial_movements_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_vehicle_fkey" FOREIGN KEY ("company_id", "vehicle_id")
      REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_category_fkey" FOREIGN KEY ("company_id", "category_id", "type")
      REFERENCES "financial_categories"("company_id", "id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_payment_method_fkey" FOREIGN KEY ("company_id", "payment_method_id")
      REFERENCES "payment_methods"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_supplier_fkey" FOREIGN KEY ("company_id", "supplier_id")
      REFERENCES "suppliers"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_author_fkey" FOREIGN KEY ("company_id", "created_by")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_updater_fkey" FOREIGN KEY ("company_id", "updated_by")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_voider_fkey" FOREIGN KEY ("company_id", "voided_by")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movements_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "financial_movements_version_positive" CHECK ("version" >= 1),
    CONSTRAINT "financial_movements_creation_hash_valid" CHECK ("creation_hash" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "financial_movements_income_rules" CHECK (
      ("type" = 'INCOME' AND "income_mode" IS NOT NULL AND "vehicle_id" IS NOT NULL)
      OR ("type" = 'EXPENSE' AND "income_mode" IS NULL)
    ),
    CONSTRAINT "financial_movements_void_fields_consistent" CHECK (
      ("status" = 'ACTIVE' AND "voided_at" IS NULL AND "voided_by" IS NULL AND "void_reason" IS NULL)
      OR ("status" = 'VOIDED' AND "voided_at" IS NOT NULL AND "voided_by" IS NOT NULL AND "void_reason" IS NOT NULL)
    )
);

CREATE INDEX "financial_movements_company_id_operation_date_status_id_idx"
  ON "financial_movements"("company_id", "operation_date", "status", "id");
CREATE INDEX "financial_movements_company_id_vehicle_id_operation_date_status_id_idx"
  ON "financial_movements"("company_id", "vehicle_id", "operation_date", "status", "id");
CREATE INDEX "financial_movements_company_id_category_id_operation_date_idx"
  ON "financial_movements"("company_id", "category_id", "operation_date");
CREATE UNIQUE INDEX "financial_movements_active_daily_income_key"
  ON "financial_movements"("company_id", "vehicle_id", "operation_date")
  WHERE "type" = 'INCOME' AND "income_mode" = 'DAILY' AND "status" = 'ACTIVE';

INSERT INTO permissions (code, description) VALUES
  ('movements.read_all', 'Consultar todos los movimientos de la empresa'),
  ('movements.read_own', 'Consultar movimientos propios en vehículos asignados'),
  ('movements.create', 'Registrar movimientos financieros'),
  ('movements.manage', 'Corregir y anular movimientos financieros')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE (roles.code IN ('ADMIN', 'SUPERVISOR') AND permissions.code IN (
    'movements.read_all', 'movements.create', 'movements.manage'
  ))
   OR (roles.code = 'CONSULTA' AND permissions.code = 'movements.read_all')
   OR (roles.code = 'CONDUCTOR' AND permissions.code IN ('movements.read_own', 'movements.create'))
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
