-- Add receipt file metadata columns to user_reimbursements
ALTER TABLE "user_reimbursements"
  ADD COLUMN "receipt_mime" TEXT,
  ADD COLUMN "receipt_size" INTEGER,
  ADD COLUMN "receipt_checksum" CHAR(64);
