-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "line_items" JSONB,
ADD COLUMN     "signatories" JSONB,
ADD COLUMN     "template_type" TEXT NOT NULL DEFAULT 'PAYMENT_RECEIPT';
