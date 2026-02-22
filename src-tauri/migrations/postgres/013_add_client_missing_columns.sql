-- Add missing columns to clients table
ALTER TABLE clients ADD COLUMN IF NOT EXISTS annual_contract_value DOUBLE PRECISION DEFAULT 0.0;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS primary_products_purchased TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS primary_product_ids INTEGER[];
ALTER TABLE clients ADD COLUMN IF NOT EXISTS subscribed_service_ids INTEGER[];
