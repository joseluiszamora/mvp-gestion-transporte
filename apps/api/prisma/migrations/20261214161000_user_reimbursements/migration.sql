-- User reimbursements for USER_LOAN expenses (no double-counting)
CREATE TYPE "ReimbursementStatus" AS ENUM ('PENDING', 'REIMBURSED');

CREATE TABLE "user_reimbursements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "payment_method_id" UUID NOT NULL,
  "amount" DECIMAL(14, 2) NOT NULL,
  "reimbursed_on" DATE NOT NULL,
  "reference" TEXT,
  "notes" TEXT,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_reimbursements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_reimbursements_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "user_reimbursements_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "user_reimbursements_company_id_payment_method_id_fkey" FOREIGN KEY ("company_id", "payment_method_id") REFERENCES "payment_methods"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "user_reimbursements_company_id_user_id_reimbursed_on_idx" ON "user_reimbursements"("company_id", "user_id", "reimbursed_on");

ALTER TABLE "financial_movements"
  ADD COLUMN "reimbursement_status" "ReimbursementStatus",
  ADD COLUMN "reimbursement_id" UUID;

ALTER TABLE "financial_movements"
  ADD CONSTRAINT "financial_movements_company_id_reimbursement_id_fkey"
  FOREIGN KEY ("company_id", "reimbursement_id")
  REFERENCES "user_reimbursements"("company_id", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "financial_movements_company_id_reimbursement_status_idx"
  ON "financial_movements"("company_id", "reimbursement_status");

UPDATE "financial_movements"
  SET "reimbursement_status" = 'PENDING'
  WHERE "funding_source" = 'USER_LOAN' AND "status" = 'ACTIVE' AND "reimbursement_status" IS NULL;
