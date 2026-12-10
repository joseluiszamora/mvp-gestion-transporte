-- Add optional related_user_id to financial_movements scoped to company_users
ALTER TABLE "financial_movements" ADD COLUMN "related_user_id" UUID;

ALTER TABLE "financial_movements"
  ADD CONSTRAINT "financial_movements_company_id_related_user_id_fkey"
  FOREIGN KEY ("company_id", "related_user_id")
  REFERENCES "company_users"("company_id", "user_id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "financial_movements_company_id_related_user_id_idx"
  ON "financial_movements"("company_id", "related_user_id");
