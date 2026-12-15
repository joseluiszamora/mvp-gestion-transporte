ALTER TABLE "company_users"
  ADD COLUMN IF NOT EXISTS "preferred_theme_id" TEXT;

CREATE TABLE IF NOT EXISTS "company_themes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "light_vars" JSONB NOT NULL,
  "dark_vars" JSONB NOT NULL,
  "radius" TEXT,
  "source_css" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_themes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_themes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_company_themes_company_name" ON "company_themes"("company_id", "name");
CREATE INDEX IF NOT EXISTS "idx_company_themes_company_default" ON "company_themes"("company_id", "is_default");
