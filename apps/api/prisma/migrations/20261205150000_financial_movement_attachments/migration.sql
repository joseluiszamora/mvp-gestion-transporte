BEGIN;

CREATE TABLE "financial_movement_attachments" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "movement_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_movement_attachments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_movement_attachments_company_id_id_key" UNIQUE ("company_id", "id"),
    CONSTRAINT "financial_movement_attachments_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movement_attachments_movement_fkey" FOREIGN KEY ("company_id", "movement_id")
      REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movement_attachments_author_fkey" FOREIGN KEY ("company_id", "created_by")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movement_attachments_mime_check" CHECK ("mime" IN (
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp'
    )),
    CONSTRAINT "financial_movement_attachments_size_check" CHECK ("size" BETWEEN 1 AND 10485760),
    CONSTRAINT "financial_movement_attachments_checksum_check" CHECK ("checksum" ~ '^[a-f0-9]{64}$')
);

CREATE INDEX "financial_movement_attachments_company_movement_created_idx"
  ON "financial_movement_attachments"("company_id", "movement_id", "created_at", "id");

COMMIT;
