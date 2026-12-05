BEGIN;

CREATE UNIQUE INDEX "vehicle_documents_company_id_id_key" ON "vehicle_documents"("company_id", "id");

CREATE TABLE "vehicle_document_files" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_document_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_document_files_company_id_document_id_fkey" FOREIGN KEY ("company_id", "document_id")
      REFERENCES "vehicle_documents"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "vehicle_document_files_size_check" CHECK ("size" BETWEEN 1 AND 10485760),
    CONSTRAINT "vehicle_document_files_checksum_check" CHECK ("checksum" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "vehicle_document_files_mime_check" CHECK ("mime" IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp'))
);

CREATE UNIQUE INDEX "vehicle_document_files_company_id_document_id_key"
  ON "vehicle_document_files"("company_id", "document_id");

COMMIT;
