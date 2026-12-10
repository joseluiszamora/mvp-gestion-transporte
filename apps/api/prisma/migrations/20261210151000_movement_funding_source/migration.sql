-- Add funding_source enum and column to financial_movements
CREATE TYPE "FundingSource" AS ENUM ('COMPANY', 'USER_LOAN');

ALTER TABLE "financial_movements"
  ADD COLUMN "funding_source" "FundingSource" NOT NULL DEFAULT 'COMPANY';

CREATE INDEX "financial_movements_company_id_funding_source_idx"
  ON "financial_movements"("company_id", "funding_source");
