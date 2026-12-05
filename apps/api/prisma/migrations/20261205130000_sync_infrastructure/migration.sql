BEGIN;

CREATE TABLE "devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "devices_membership_fkey" FOREIGN KEY ("company_id", "user_id")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "devices_company_id_user_id_installation_id_key"
  ON "devices"("company_id", "user_id", "installation_id");
CREATE INDEX "devices_company_id_user_id_last_seen_at_idx"
  ON "devices"("company_id", "user_id", "last_seen_at");

CREATE TABLE "sync_operations" (
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("company_id", "user_id", "operation_id"),
    CONSTRAINT "sync_operations_membership_fkey" FOREIGN KEY ("company_id", "user_id")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "sync_operations_payload_hash_check" CHECK ("payload_hash" ~ '^[a-f0-9]{64}$')
);
CREATE INDEX "sync_operations_company_id_received_at_idx"
  ON "sync_operations"("company_id", "received_at");

CREATE TABLE "sync_changes" (
    "sequence" BIGSERIAL NOT NULL,
    "company_id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "audience_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_changes_pkey" PRIMARY KEY ("sequence"),
    CONSTRAINT "sync_changes_company_fkey" FOREIGN KEY ("company_id")
      REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "sync_changes_audience_membership_fkey" FOREIGN KEY ("company_id", "audience_user_id")
      REFERENCES "company_users"("company_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "sync_changes_entity_type_check" CHECK ("entity_type" IN (
      'vehicles', 'financial-categories', 'payment-methods', 'units', 'fuel-types',
      'vehicle-types', 'document-types', 'suppliers'
    )),
    CONSTRAINT "sync_changes_operation_check" CHECK ("operation" IN ('UPSERT', 'DELETE'))
);
CREATE INDEX "sync_changes_company_id_sequence_idx" ON "sync_changes"("company_id", "sequence");
CREATE INDEX "sync_changes_company_id_audience_user_id_sequence_idx"
  ON "sync_changes"("company_id", "audience_user_id", "sequence");

CREATE FUNCTION "record_sync_change"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  change_company UUID;
  change_entity UUID;
  change_operation TEXT := 'UPSERT';
  change_audience UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    change_company := OLD.company_id;
    change_entity := OLD.id;
    change_operation := 'DELETE';
  ELSE
    change_company := NEW.company_id;
    change_entity := NEW.id;
  END IF;

  IF TG_ARGV[1] = 'catalog' THEN
    IF TG_OP <> 'DELETE' AND NOT NEW.active THEN
      change_operation := 'DELETE';
    END IF;
  END IF;

  IF TG_ARGV[1] = 'vehicle_assignment' THEN
    IF TG_OP = 'DELETE' THEN
      change_entity := OLD.vehicle_id;
      change_audience := OLD.user_id;
    ELSE
      change_entity := NEW.vehicle_id;
      change_audience := NEW.user_id;
      IF TG_OP = 'UPDATE' THEN
        IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
          change_operation := 'DELETE';
        ELSE
          RETURN NEW;
        END IF;
      END IF;
    END IF;
  END IF;

  INSERT INTO "sync_changes" ("company_id", "entity_type", "entity_id", "operation", "audience_user_id")
    VALUES (change_company, TG_ARGV[0], change_entity, change_operation, change_audience);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "vehicles_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "vehicles"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('vehicles', 'vehicle');
CREATE TRIGGER "vehicle_users_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "vehicle_users"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('vehicles', 'vehicle_assignment');

CREATE TRIGGER "financial_categories_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "financial_categories"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('financial-categories', 'catalog');
CREATE TRIGGER "payment_methods_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "payment_methods"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('payment-methods', 'catalog');
CREATE TRIGGER "units_of_measure_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "units_of_measure"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('units', 'catalog');
CREATE TRIGGER "fuel_types_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "fuel_types"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('fuel-types', 'catalog');
CREATE TRIGGER "vehicle_types_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "vehicle_types"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('vehicle-types', 'catalog');
CREATE TRIGGER "document_types_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "document_types"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('document-types', 'catalog');
CREATE TRIGGER "suppliers_sync_change"
  AFTER INSERT OR UPDATE OR DELETE ON "suppliers"
  FOR EACH ROW EXECUTE FUNCTION "record_sync_change"('suppliers', 'catalog');

COMMIT;
