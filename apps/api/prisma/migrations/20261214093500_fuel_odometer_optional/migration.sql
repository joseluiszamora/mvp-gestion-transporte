-- Make odometer_km optional on fuel_records
ALTER TABLE "fuel_records" ALTER COLUMN "odometer_km" DROP NOT NULL;
