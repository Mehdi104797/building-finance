-- AlterTable
ALTER TABLE "units" ADD COLUMN     "owner_name" TEXT,
ADD COLUMN     "owner_phone" TEXT,
ADD COLUMN     "resident_name" TEXT,
ADD COLUMN     "resident_phone" TEXT;

-- CreateTable
CREATE TABLE "unit_bank_cards" (
    "id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "party_type" "ResponsiblePartyType" NOT NULL,
    "holder_name" TEXT NOT NULL,
    "card_number" TEXT NOT NULL,
    "bank_name" TEXT,
    "iban" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "unit_bank_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_bank_cards_unit_id_party_type_is_active_idx" ON "unit_bank_cards"("unit_id", "party_type", "is_active");

-- CreateIndex
CREATE INDEX "unit_bank_cards_card_number_idx" ON "unit_bank_cards"("card_number");

-- CreateIndex
CREATE INDEX "units_owner_phone_idx" ON "units"("owner_phone");

-- CreateIndex
CREATE INDEX "units_resident_phone_idx" ON "units"("resident_phone");

-- AddForeignKey
ALTER TABLE "unit_bank_cards" ADD CONSTRAINT "unit_bank_cards_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- جلوگیری از ثبت شماره کارت بانکی تکراری فعال برای همان واحد و همان نقش
CREATE UNIQUE INDEX IF NOT EXISTS uq_unit_bank_cards_active
  ON unit_bank_cards (unit_id, party_type, card_number)
  WHERE deleted_at IS NULL;
