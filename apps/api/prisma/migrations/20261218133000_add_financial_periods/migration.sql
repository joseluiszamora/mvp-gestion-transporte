-- CreateTable
CREATE TABLE "financial_periods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "financial_periods_company_id_id_key" ON "financial_periods"("company_id", "id");
CREATE UNIQUE INDEX "financial_periods_company_id_code_key" ON "financial_periods"("company_id", "code");
CREATE INDEX "financial_periods_company_id_active_id_idx" ON "financial_periods"("company_id", "active", "id");

-- AddForeignKey
ALTER TABLE "financial_periods"
  ADD CONSTRAINT "financial_periods_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddColumn (nullable first for backfill)
ALTER TABLE "financial_movements" ADD COLUMN "period_id" UUID;

-- Backfill financial_periods from existing financial_movements operation_date (YYYY-MM)
INSERT INTO "financial_periods" ("company_id", "code", "name", "active")
SELECT DISTINCT
    fm."company_id",
    to_char(fm."operation_date", 'YYYY-MM') AS code,
    (ARRAY[
      'Enero','Febrero','Marzo','Abril','Mayo','Junio',
      'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'
    ])[EXTRACT(MONTH FROM fm."operation_date")::int] || ' ' || EXTRACT(YEAR FROM fm."operation_date")::int AS name,
    true
FROM "financial_movements" fm
ON CONFLICT ("company_id", "code") DO NOTHING;

-- Ensure current month period (America/La_Paz) exists for every company
INSERT INTO "financial_periods" ("company_id", "code", "name", "active")
SELECT
    c."id",
    to_char((NOW() AT TIME ZONE 'America/La_Paz')::date, 'YYYY-MM') AS code,
    (ARRAY[
      'Enero','Febrero','Marzo','Abril','Mayo','Junio',
      'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'
    ])[EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'America/La_Paz')::date)::int] || ' ' || EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'America/La_Paz')::date)::int AS name,
    true
FROM "companies" c
ON CONFLICT ("company_id", "code") DO NOTHING;

-- Backfill financial_movements.period_id
UPDATE "financial_movements" fm
SET "period_id" = fp."id"
FROM "financial_periods" fp
WHERE fp."company_id" = fm."company_id"
  AND fp."code" = to_char(fm."operation_date", 'YYYY-MM');

-- Enforce NOT NULL and ForeignKey
ALTER TABLE "financial_movements" ALTER COLUMN "period_id" SET NOT NULL;

CREATE INDEX "financial_movements_company_id_period_id_status_id_idx"
  ON "financial_movements"("company_id", "period_id", "status", "id");

ALTER TABLE "financial_movements"
  ADD CONSTRAINT "financial_movements_company_id_period_id_fkey"
  FOREIGN KEY ("company_id", "period_id") REFERENCES "financial_periods"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
