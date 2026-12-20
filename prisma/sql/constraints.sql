-- قیود و ایندکس‌های تکمیلی SQL که باید در Migration اولیه Prisma افزوده شوند
-- (Prisma به صورت بومی CHECK و Partial Unique Index را در schema.prisma پشتیبانی نمی‌کند)

-- یکتایی شماره واحد فعال در هر ساختمان (اجازه بازتعریف پس از soft delete)
CREATE UNIQUE INDEX IF NOT EXISTS uq_units_building_number_active
  ON units (building_id, unit_number)
  WHERE deleted_at IS NULL;

-- یکتایی نام و کد دسته‌بندی فعال در هر ساختمان
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_building_type_name_active
  ON financial_categories (building_id, type, name)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_building_code_active
  ON financial_categories (building_id, code)
  WHERE code IS NOT NULL AND deleted_at IS NULL;

-- هر شارژ ماهانه برای هر واحد، دوره مالی و نقش مسئول دقیقاً یک بار ثبت شود
CREATE UNIQUE INDEX IF NOT EXISTS uq_unit_monthly_charge_active
  ON unit_charges (unit_id, fiscal_period_id, responsible_party_type)
  WHERE charge_type = 'MONTHLY_CHARGE' AND status = 'ACTIVE' AND deleted_at IS NULL;

-- جلوگیری از ثبت فایل تکراری فعال بر اساس هش SHA-256
CREATE UNIQUE INDEX IF NOT EXISTS uq_documents_sha256_active
  ON documents (sha256)
  WHERE deleted_at IS NULL;

-- قیود سلامت منطقی و مالی (CHECK Constraints)
ALTER TABLE unit_parties
  DROP CONSTRAINT IF EXISTS chk_unit_parties_dates,
  ADD CONSTRAINT chk_unit_parties_dates CHECK (end_date IS NULL OR end_date >= start_date);

ALTER TABLE fiscal_periods
  DROP CONSTRAINT IF EXISTS chk_fiscal_periods_month,
  ADD CONSTRAINT chk_fiscal_periods_month CHECK (month BETWEEN 1 AND 12);

ALTER TABLE fiscal_periods
  DROP CONSTRAINT IF EXISTS chk_fiscal_periods_dates,
  ADD CONSTRAINT chk_fiscal_periods_dates CHECK (end_date >= start_date);

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS chk_transactions_amount_positive,
  ADD CONSTRAINT chk_transactions_amount_positive CHECK (amount > 0);

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS chk_transactions_posted_paid_at,
  ADD CONSTRAINT chk_transactions_posted_paid_at CHECK (status <> 'POSTED' OR paid_at IS NOT NULL);

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS chk_transactions_voided_at,
  ADD CONSTRAINT chk_transactions_voided_at CHECK (status <> 'VOIDED' OR voided_at IS NOT NULL);

ALTER TABLE unit_charges
  DROP CONSTRAINT IF EXISTS chk_unit_charges_amount_positive,
  ADD CONSTRAINT chk_unit_charges_amount_positive CHECK (amount > 0);

ALTER TABLE payment_allocations
  DROP CONSTRAINT IF EXISTS chk_payment_allocations_positive,
  ADD CONSTRAINT chk_payment_allocations_positive CHECK (allocated_amount > 0);

ALTER TABLE transaction_transfers
  DROP CONSTRAINT IF EXISTS chk_transfers_amount_positive,
  ADD CONSTRAINT chk_transfers_amount_positive CHECK (amount > 0);

ALTER TABLE transaction_transfers
  DROP CONSTRAINT IF EXISTS chk_transfers_distinct_accounts,
  ADD CONSTRAINT chk_transfers_distinct_accounts CHECK (from_account_id <> to_account_id);

ALTER TABLE receipts
  DROP CONSTRAINT IF EXISTS chk_receipts_amount_positive,
  ADD CONSTRAINT chk_receipts_amount_positive CHECK (amount > 0);

ALTER TABLE documents
  DROP CONSTRAINT IF EXISTS chk_documents_size_positive,
  ADD CONSTRAINT chk_documents_size_positive CHECK (size_bytes > 0);

-- جلوگیری از ثبت شماره کارت بانکی تکراری فعال برای همان واحد و همان نقش (مالک یا ساکن)
CREATE UNIQUE INDEX IF NOT EXISTS uq_unit_bank_cards_active
  ON unit_bank_cards (unit_id, party_type, card_number)
  WHERE deleted_at IS NULL;
