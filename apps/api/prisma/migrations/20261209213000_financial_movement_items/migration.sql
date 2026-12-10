BEGIN;

CREATE TABLE "financial_movement_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "movement_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_price" DECIMAL(14,4) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "brand" TEXT,
    "warranty_until" DATE,
    "installed_on" DATE,
    "installation_km" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_movement_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_movement_items_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movement_items_movement_fkey" FOREIGN KEY ("company_id", "movement_id")
      REFERENCES "financial_movements"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "financial_movement_items_position_non_negative" CHECK ("position" >= 0),
    CONSTRAINT "financial_movement_items_name_length" CHECK (char_length(trim("name")) BETWEEN 1 AND 160),
    CONSTRAINT "financial_movement_items_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "financial_movement_items_unit_price_non_negative" CHECK ("unit_price" >= 0),
    CONSTRAINT "financial_movement_items_subtotal_non_negative" CHECK ("subtotal" >= 0),
    CONSTRAINT "financial_movement_items_brand_length" CHECK ("brand" IS NULL OR char_length("brand") <= 100),
    CONSTRAINT "financial_movement_items_installation_km_non_negative" CHECK ("installation_km" IS NULL OR "installation_km" >= 0)
);

CREATE UNIQUE INDEX "financial_movement_items_company_id_movement_id_position_key"
  ON "financial_movement_items"("company_id", "movement_id", "position");
CREATE INDEX "financial_movement_items_company_id_movement_id_idx"
  ON "financial_movement_items"("company_id", "movement_id");

COMMIT;
