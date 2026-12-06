BEGIN;

ALTER TABLE "sync_changes" DROP CONSTRAINT "sync_changes_entity_type_check";
ALTER TABLE "sync_changes" ADD CONSTRAINT "sync_changes_entity_type_check" CHECK ("entity_type" IN (
  'vehicles', 'financial-categories', 'payment-methods', 'units', 'fuel-types',
  'vehicle-types', 'document-types', 'suppliers', 'financial-movements'
));

INSERT INTO "sync_changes" ("company_id", "entity_type", "entity_id", "operation")
SELECT "company_id", 'financial-movements', "id", 'UPSERT'
FROM "financial_movements";

COMMIT;
