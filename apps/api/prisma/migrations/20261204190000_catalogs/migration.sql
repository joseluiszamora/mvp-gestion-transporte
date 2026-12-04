BEGIN;

-- CreateEnum
CREATE TYPE "FinancialType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "FinancialKind" AS ENUM ('GENERAL', 'FUEL', 'PART');

-- CreateTable
CREATE TABLE "company_settings" (
    "company_id" UUID NOT NULL,
    "contact" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("company_id")
);

-- CreateTable
CREATE TABLE "vehicle_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contact" TEXT,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units_of_measure" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "code" TEXT NOT NULL,

    CONSTRAINT "units_of_measure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unit_id" UUID NOT NULL,

    CONSTRAINT "fuel_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" "FinancialType" NOT NULL,
    "kind" "FinancialKind" NOT NULL DEFAULT 'GENERAL',
    "parent_id" UUID,

    CONSTRAINT "financial_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_types_company_id_active_id_idx" ON "vehicle_types"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "document_types_company_id_active_id_idx" ON "document_types"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "payment_methods_company_id_active_id_idx" ON "payment_methods"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "suppliers_company_id_active_id_idx" ON "suppliers"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "units_of_measure_company_id_active_id_idx" ON "units_of_measure"("company_id", "active", "id");

-- CreateIndex
CREATE UNIQUE INDEX "units_of_measure_company_id_id_key" ON "units_of_measure"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "units_of_measure_company_id_code_key" ON "units_of_measure"("company_id", "code");

-- CreateIndex
CREATE INDEX "fuel_types_company_id_active_id_idx" ON "fuel_types"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "fuel_types_company_id_unit_id_idx" ON "fuel_types"("company_id", "unit_id");

-- CreateIndex
CREATE INDEX "financial_categories_company_id_active_id_idx" ON "financial_categories"("company_id", "active", "id");

-- CreateIndex
CREATE INDEX "financial_categories_company_id_parent_id_type_idx" ON "financial_categories"("company_id", "parent_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "financial_categories_company_id_id_type_key" ON "financial_categories"("company_id", "id", "type");

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicle_types" ADD CONSTRAINT "vehicle_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "units_of_measure" ADD CONSTRAINT "units_of_measure_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fuel_types" ADD CONSTRAINT "fuel_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fuel_types" ADD CONSTRAINT "fuel_types_company_id_unit_id_fkey" FOREIGN KEY ("company_id", "unit_id") REFERENCES "units_of_measure"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_company_id_parent_id_type_fkey" FOREIGN KEY ("company_id", "parent_id", "type") REFERENCES "financial_categories"("company_id", "id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX "vehicle_types_company_name_ci_key" ON "vehicle_types" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));
CREATE UNIQUE INDEX "document_types_company_name_ci_key" ON "document_types" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));
CREATE UNIQUE INDEX "payment_methods_company_name_ci_key" ON "payment_methods" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));
CREATE UNIQUE INDEX "suppliers_company_name_ci_key" ON "suppliers" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));
CREATE UNIQUE INDEX "units_of_measure_company_name_ci_key" ON "units_of_measure" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));
CREATE UNIQUE INDEX "fuel_types_company_name_ci_key" ON "fuel_types" (company_id, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));

CREATE UNIQUE INDEX "financial_categories_company_type_name_ci_key"
  ON financial_categories (company_id, type, lower(normalize(name) COLLATE pg_catalog."und-x-icu"));

ALTER TABLE financial_categories ADD CONSTRAINT financial_categories_not_own_parent
  CHECK (parent_id IS NULL OR parent_id <> id);
ALTER TABLE financial_categories ADD CONSTRAINT financial_categories_income_general
  CHECK (type <> 'INCOME' OR kind = 'GENERAL');

INSERT INTO permissions (code, description)
VALUES ('catalogs.manage', 'Administrar catálogos y configuración de la empresa')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.code = 'ADMIN' AND permissions.code = 'catalogs.manage'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
