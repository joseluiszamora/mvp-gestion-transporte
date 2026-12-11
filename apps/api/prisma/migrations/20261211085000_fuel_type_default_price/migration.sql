-- Add optional default_price to fuel_types
ALTER TABLE "fuel_types" ADD COLUMN "default_price" DECIMAL(14, 4);
