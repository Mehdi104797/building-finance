-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "expense_payee_id" UUID;

-- CreateTable
CREATE TABLE "expense_payees" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role_title" TEXT,
    "default_category_id" UUID,
    "card_number" TEXT,
    "iban" TEXT,
    "account_number" TEXT,
    "bank_name" TEXT,
    "phone" TEXT,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "expense_payees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expense_payees_building_id_card_number_idx" ON "expense_payees"("building_id", "card_number");

-- CreateIndex
CREATE INDEX "expense_payees_building_id_account_number_idx" ON "expense_payees"("building_id", "account_number");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_expense_payee_id_fkey" FOREIGN KEY ("expense_payee_id") REFERENCES "expense_payees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payees" ADD CONSTRAINT "expense_payees_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payees" ADD CONSTRAINT "expense_payees_default_category_id_fkey" FOREIGN KEY ("default_category_id") REFERENCES "financial_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
