BEGIN;

CREATE TABLE "vehicle_photos" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_photos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_photos_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id")
      REFERENCES "vehicles"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "vehicle_photos_size_check" CHECK ("size" BETWEEN 1 AND 10485760),
    CONSTRAINT "vehicle_photos_checksum_check" CHECK ("checksum" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "vehicle_photos_mime_check" CHECK ("mime" IN ('image/jpeg', 'image/png', 'image/webp'))
);

CREATE UNIQUE INDEX "vehicle_photos_company_id_vehicle_id_key" ON "vehicle_photos"("company_id", "vehicle_id");

COMMIT;
