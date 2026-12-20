-- CreateEnum
CREATE TYPE "UnitStatus" AS ENUM ('ACTIVE', 'VACANT', 'INACTIVE');

-- CreateEnum
CREATE TYPE "UnitPartyRole" AS ENUM ('OWNER', 'RESIDENT', 'TENANT', 'REPRESENTATIVE');

-- CreateEnum
CREATE TYPE "ResponsiblePartyType" AS ENUM ('OWNER', 'RESIDENT');

-- CreateEnum
CREATE TYPE "FiscalPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('CASH', 'BANK', 'OTHER');

-- CreateEnum
CREATE TYPE "CategoryType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "TransactionDirection" AS ENUM ('IN', 'OUT', 'NEUTRAL');

-- CreateEnum
CREATE TYPE "TransactionSourceType" AS ENUM ('UNIT_PAYMENT', 'MISC_INCOME', 'BUILDING_EXPENSE', 'INTERNAL_TRANSFER', 'OPENING_CREDIT', 'MANUAL_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('DRAFT', 'UNPAID', 'POSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "ChargeType" AS ENUM ('MONTHLY_CHARGE', 'OPENING_DEBT', 'SPECIAL_ASSESSMENT', 'PENALTY', 'OTHER');

-- CreateEnum
CREATE TYPE "ChargeStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'VOIDED');

-- CreateEnum
CREATE TYPE "ReceiptType" AS ENUM ('INTERNAL', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "DocumentRole" AS ENUM ('RECEIPT', 'GENERATED_PDF', 'GENERATED_PNG', 'INVOICE', 'CONTRACT', 'OTHER');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('NEW', 'REVIEWING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED', 'RESTORED');

-- CreateEnum
CREATE TYPE "ImportType" AS ENUM ('UNITS', 'PERSONS', 'CHARGES', 'PAYMENTS', 'EXPENSES', 'INCOMES');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PREVIEW', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "buildings" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "floors_count" INTEGER NOT NULL DEFAULT 1,
    "units_count" INTEGER NOT NULL DEFAULT 0,
    "manager_name" TEXT,
    "manager_phone" TEXT,
    "contact_email" TEXT,
    "description" TEXT,
    "stamp_document_id" UUID,
    "signature_document_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "buildings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "unit_number" TEXT NOT NULL,
    "floor" INTEGER NOT NULL,
    "area_sqm" DECIMAL(8,2),
    "parking_count" INTEGER NOT NULL DEFAULT 0,
    "storage_count" INTEGER NOT NULL DEFAULT 0,
    "status" "UnitStatus" NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "persons" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "secondary_phone" TEXT,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "persons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_parties" (
    "id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "role" "UnitPartyRole" NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unit_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_periods" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "FiscalPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMPTZ(3),
    "closing_notes" TEXT,
    "closing_snapshot" JSONB,
    "closing_report_document_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fiscal_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_accounts" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "bank_name" TEXT,
    "account_number" TEXT,
    "card_number_masked" TEXT,
    "opening_balance" BIGINT NOT NULL DEFAULT 0,
    "opening_date" DATE NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "financial_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_categories" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "type" "CategoryType" NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "financial_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "transaction_number" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "source_type" "TransactionSourceType" NOT NULL,
    "direction" "TransactionDirection" NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'DRAFT',
    "amount" BIGINT NOT NULL,
    "affects_account_balance" BOOLEAN NOT NULL DEFAULT true,
    "occurred_at" DATE NOT NULL,
    "paid_at" DATE,
    "fiscal_period_id" UUID NOT NULL,
    "account_id" UUID,
    "category_id" UUID,
    "unit_id" UUID,
    "person_id" UUID,
    "counterparty_name" TEXT,
    "payer_role" "ResponsiblePartyType",
    "payment_method" "PaymentMethod",
    "tracking_number" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "maintenance_task_id" UUID,
    "corrects_transaction_id" UUID,
    "import_batch_id" UUID,
    "posted_at" TIMESTAMPTZ(3),
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_charges" (
    "id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "fiscal_period_id" UUID NOT NULL,
    "charge_type" "ChargeType" NOT NULL DEFAULT 'MONTHLY_CHARGE',
    "responsible_party_type" "ResponsiblePartyType" NOT NULL DEFAULT 'RESIDENT',
    "amount" BIGINT NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT,
    "import_batch_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "unit_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "unit_charge_id" UUID NOT NULL,
    "allocated_amount" BIGINT NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "allocated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_transfers" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "from_account_id" UUID NOT NULL,
    "to_account_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "transaction_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipts" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "receipt_number" TEXT NOT NULL,
    "type" "ReceiptType" NOT NULL,
    "transaction_id" UUID,
    "unit_id" UUID,
    "issued_at" DATE NOT NULL,
    "payer_name" TEXT NOT NULL,
    "receiver_name" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "amount_in_words" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "payment_method" "PaymentMethod",
    "tracking_number" TEXT,
    "description" TEXT,
    "file_document_id" UUID,
    "pdf_document_id" UUID,
    "png_document_id" UUID,
    "reissue_of_receipt_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "original_name" TEXT NOT NULL,
    "stored_name" TEXT NOT NULL,
    "relative_path" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "document_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_documents" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "role" "DocumentRole" NOT NULL DEFAULT 'OTHER',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_tasks" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "unit_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "reported_at" DATE NOT NULL,
    "assignee_name" TEXT,
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'NEW',
    "estimated_cost" BIGINT,
    "final_cost" BIGINT,
    "completed_at" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "maintenance_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "id" UUID NOT NULL,
    "building_id" UUID,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_logs" (
    "id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "size_bytes" BIGINT,
    "sha256" CHAR(64),
    "type" TEXT NOT NULL,
    "status" "BackupStatus" NOT NULL,
    "includes_db" BOOLEAN NOT NULL DEFAULT true,
    "includes_storage" BOOLEAN NOT NULL DEFAULT true,
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "restored_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "backup_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "type" "ImportType" NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_sha256" CHAR(64) NOT NULL,
    "status" "ImportStatus" NOT NULL,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "success_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "error_rows" INTEGER NOT NULL DEFAULT 0,
    "report" JSONB,
    "imported_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_documents" (
    "id" UUID NOT NULL,
    "maintenance_task_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" UUID NOT NULL,
    "prefix" TEXT NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "units_building_id_floor_idx" ON "units"("building_id", "floor");

-- CreateIndex
CREATE INDEX "units_building_id_status_idx" ON "units"("building_id", "status");

-- CreateIndex
CREATE INDEX "persons_full_name_idx" ON "persons"("full_name");

-- CreateIndex
CREATE INDEX "persons_phone_idx" ON "persons"("phone");

-- CreateIndex
CREATE INDEX "unit_parties_unit_id_role_end_date_idx" ON "unit_parties"("unit_id", "role", "end_date");

-- CreateIndex
CREATE INDEX "unit_parties_person_id_is_active_idx" ON "unit_parties"("person_id", "is_active");

-- CreateIndex
CREATE INDEX "fiscal_periods_building_id_status_idx" ON "fiscal_periods"("building_id", "status");

-- CreateIndex
CREATE INDEX "fiscal_periods_start_date_end_date_idx" ON "fiscal_periods"("start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_periods_building_id_year_month_key" ON "fiscal_periods"("building_id", "year", "month");

-- CreateIndex
CREATE INDEX "financial_accounts_building_id_type_is_active_idx" ON "financial_accounts"("building_id", "type", "is_active");

-- CreateIndex
CREATE INDEX "financial_categories_building_id_type_is_active_idx" ON "financial_categories"("building_id", "type", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_transaction_number_key" ON "transactions"("transaction_number");

-- CreateIndex
CREATE INDEX "transactions_building_id_fiscal_period_id_status_type_idx" ON "transactions"("building_id", "fiscal_period_id", "status", "type");

-- CreateIndex
CREATE INDEX "transactions_account_id_status_paid_at_idx" ON "transactions"("account_id", "status", "paid_at");

-- CreateIndex
CREATE INDEX "transactions_unit_id_source_type_status_idx" ON "transactions"("unit_id", "source_type", "status");

-- CreateIndex
CREATE INDEX "transactions_category_id_status_occurred_at_idx" ON "transactions"("category_id", "status", "occurred_at");

-- CreateIndex
CREATE INDEX "transactions_status_occurred_at_idx" ON "transactions"("status", "occurred_at");

-- CreateIndex
CREATE INDEX "transactions_tracking_number_idx" ON "transactions"("tracking_number");

-- CreateIndex
CREATE INDEX "unit_charges_unit_id_status_due_date_idx" ON "unit_charges"("unit_id", "status", "due_date");

-- CreateIndex
CREATE INDEX "unit_charges_fiscal_period_id_status_responsible_party_type_idx" ON "unit_charges"("fiscal_period_id", "status", "responsible_party_type");

-- CreateIndex
CREATE INDEX "payment_allocations_transaction_id_status_idx" ON "payment_allocations"("transaction_id", "status");

-- CreateIndex
CREATE INDEX "payment_allocations_unit_charge_id_status_idx" ON "payment_allocations"("unit_charge_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_transfers_transaction_id_key" ON "transaction_transfers"("transaction_id");

-- CreateIndex
CREATE INDEX "transaction_transfers_from_account_id_idx" ON "transaction_transfers"("from_account_id");

-- CreateIndex
CREATE INDEX "transaction_transfers_to_account_id_idx" ON "transaction_transfers"("to_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_receipt_number_key" ON "receipts"("receipt_number");

-- CreateIndex
CREATE INDEX "receipts_type_issued_at_idx" ON "receipts"("type", "issued_at");

-- CreateIndex
CREATE INDEX "receipts_transaction_id_idx" ON "receipts"("transaction_id");

-- CreateIndex
CREATE INDEX "receipts_unit_id_idx" ON "receipts"("unit_id");

-- CreateIndex
CREATE INDEX "receipts_tracking_number_idx" ON "receipts"("tracking_number");

-- CreateIndex
CREATE UNIQUE INDEX "documents_stored_name_key" ON "documents"("stored_name");

-- CreateIndex
CREATE UNIQUE INDEX "documents_relative_path_key" ON "documents"("relative_path");

-- CreateIndex
CREATE INDEX "documents_category_document_date_idx" ON "documents"("category", "document_date");

-- CreateIndex
CREATE INDEX "documents_sha256_idx" ON "documents"("sha256");

-- CreateIndex
CREATE INDEX "transaction_documents_document_id_idx" ON "transaction_documents"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_documents_transaction_id_document_id_role_key" ON "transaction_documents"("transaction_id", "document_id", "role");

-- CreateIndex
CREATE INDEX "maintenance_tasks_building_id_status_reported_at_idx" ON "maintenance_tasks"("building_id", "status", "reported_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "app_settings_building_id_key_key" ON "app_settings"("building_id", "key");

-- CreateIndex
CREATE INDEX "backup_logs_status_started_at_idx" ON "backup_logs"("status", "started_at");

-- CreateIndex
CREATE INDEX "import_batches_type_status_created_at_idx" ON "import_batches"("type", "status", "created_at");

-- CreateIndex
CREATE INDEX "import_batches_file_sha256_idx" ON "import_batches"("file_sha256");

-- CreateIndex
CREATE INDEX "maintenance_documents_document_id_idx" ON "maintenance_documents"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_documents_maintenance_task_id_document_id_key" ON "maintenance_documents"("maintenance_task_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_prefix_fiscal_year_key" ON "document_sequences"("prefix", "fiscal_year");

-- AddForeignKey
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_stamp_document_id_fkey" FOREIGN KEY ("stamp_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_signature_document_id_fkey" FOREIGN KEY ("signature_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_parties" ADD CONSTRAINT "unit_parties_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_parties" ADD CONSTRAINT "unit_parties_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_closing_report_document_id_fkey" FOREIGN KEY ("closing_report_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_fiscal_period_id_fkey" FOREIGN KEY ("fiscal_period_id") REFERENCES "fiscal_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "financial_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_maintenance_task_id_fkey" FOREIGN KEY ("maintenance_task_id") REFERENCES "maintenance_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_corrects_transaction_id_fkey" FOREIGN KEY ("corrects_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_charges" ADD CONSTRAINT "unit_charges_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_charges" ADD CONSTRAINT "unit_charges_fiscal_period_id_fkey" FOREIGN KEY ("fiscal_period_id") REFERENCES "fiscal_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_charges" ADD CONSTRAINT "unit_charges_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_unit_charge_id_fkey" FOREIGN KEY ("unit_charge_id") REFERENCES "unit_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_transfers" ADD CONSTRAINT "transaction_transfers_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_transfers" ADD CONSTRAINT "transaction_transfers_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_transfers" ADD CONSTRAINT "transaction_transfers_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_file_document_id_fkey" FOREIGN KEY ("file_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_pdf_document_id_fkey" FOREIGN KEY ("pdf_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_png_document_id_fkey" FOREIGN KEY ("png_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_reissue_of_receipt_id_fkey" FOREIGN KEY ("reissue_of_receipt_id") REFERENCES "receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_documents" ADD CONSTRAINT "transaction_documents_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_documents" ADD CONSTRAINT "transaction_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_tasks" ADD CONSTRAINT "maintenance_tasks_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_tasks" ADD CONSTRAINT "maintenance_tasks_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_documents" ADD CONSTRAINT "maintenance_documents_maintenance_task_id_fkey" FOREIGN KEY ("maintenance_task_id") REFERENCES "maintenance_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_documents" ADD CONSTRAINT "maintenance_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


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
