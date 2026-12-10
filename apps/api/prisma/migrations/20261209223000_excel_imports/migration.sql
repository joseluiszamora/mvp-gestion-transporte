BEGIN;

ALTER TABLE "financial_movements"
  ADD COLUMN "external_id" TEXT,
  ADD COLUMN "imported_without_detail" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "financial_movements"
  ADD CONSTRAINT "financial_movements_external_id_length"
  CHECK ("external_id" IS NULL OR char_length(trim("external_id")) BETWEEN 1 AND 120);

CREATE UNIQUE INDEX "financial_movements_company_id_external_id_key"
  ON "financial_movements"("company_id", "external_id")
  WHERE "external_id" IS NOT NULL;

CREATE TABLE "import_batches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "file_hash" CHAR(64) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREVIEW',
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "warning_count" INTEGER NOT NULL DEFAULT 0,
    "committed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "import_batches_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "import_batches_creator_fkey" FOREIGN KEY ("company_id", "created_by")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "import_batches_status_check" CHECK ("status" IN ('PREVIEW', 'COMMITTED')),
    CONSTRAINT "import_batches_counts_check" CHECK ("row_count" >= 0 AND "error_count" >= 0 AND "warning_count" >= 0)
);

CREATE UNIQUE INDEX "import_batches_company_id_id_key"
  ON "import_batches"("company_id", "id");
CREATE INDEX "import_batches_company_id_created_at_idx"
  ON "import_batches"("company_id", "created_at" DESC);
CREATE UNIQUE INDEX "import_batches_company_id_file_hash_committed_key"
  ON "import_batches"("company_id", "file_hash")
  WHERE "status" = 'COMMITTED';

CREATE TABLE "import_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "external_id" TEXT,
    "normalized_payload" JSONB,
    "errors" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "warnings" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "movement_id" UUID,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "import_rows_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "import_rows_batch_fkey" FOREIGN KEY ("company_id", "batch_id")
      REFERENCES "import_batches"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "import_rows_movement_fkey" FOREIGN KEY ("company_id", "movement_id")
      REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "import_rows_row_number_positive" CHECK ("row_number" >= 1)
);

CREATE UNIQUE INDEX "import_rows_company_id_batch_id_row_number_key"
  ON "import_rows"("company_id", "batch_id", "row_number");
CREATE INDEX "import_rows_company_id_batch_id_idx"
  ON "import_rows"("company_id", "batch_id");

INSERT INTO "permissions" ("code", "description")
VALUES ('imports.manage', 'Importar movimientos históricos desde plantillas Excel')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."code" = 'imports.manage'
WHERE r."code" = 'ADMIN'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

COMMIT;
