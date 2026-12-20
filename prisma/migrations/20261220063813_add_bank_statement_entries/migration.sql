-- CreateTable
CREATE TABLE "bank_statement_entries" (
    "id" UUID NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "statement_account" TEXT,
    "row_number" INTEGER,
    "transfer_kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "occurred_at" DATE NOT NULL,
    "transaction_time_text" TEXT,
    "source_card" TEXT,
    "destination_card" TEXT,
    "source_account" TEXT,
    "destination_account" TEXT,
    "source_iban" TEXT,
    "tracking_code" TEXT,
    "deposit_order_no" TEXT,
    "sender_name" TEXT,
    "raw_description" TEXT NOT NULL,
    "unit_id" UUID,
    "party_type" "ResponsiblePartyType",
    "transaction_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bank_statement_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bank_statement_entries_fingerprint_key" ON "bank_statement_entries"("fingerprint");

-- CreateIndex
CREATE INDEX "bank_statement_entries_source_card_idx" ON "bank_statement_entries"("source_card");

-- CreateIndex
CREATE INDEX "bank_statement_entries_source_iban_idx" ON "bank_statement_entries"("source_iban");

-- CreateIndex
CREATE INDEX "bank_statement_entries_unit_id_idx" ON "bank_statement_entries"("unit_id");

-- CreateIndex
CREATE INDEX "bank_statement_entries_occurred_at_idx" ON "bank_statement_entries"("occurred_at");

-- AddForeignKey
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
