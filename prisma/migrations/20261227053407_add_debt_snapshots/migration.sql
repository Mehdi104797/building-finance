-- CreateTable
CREATE TABLE "debt_snapshots" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_sha256" TEXT NOT NULL,
    "unit_count" INTEGER NOT NULL DEFAULT 0,
    "item_count" INTEGER NOT NULL DEFAULT 0,
    "mismatch_count" INTEGER NOT NULL DEFAULT 0,
    "total_debt" BIGINT NOT NULL DEFAULT 0,
    "total_resident_debt" BIGINT NOT NULL DEFAULT 0,
    "total_owner_debt" BIGINT NOT NULL DEFAULT 0,
    "total_penalty" BIGINT NOT NULL DEFAULT 0,
    "imported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debt_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_debt_records" (
    "id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "unit_id" UUID,
    "unit_label" TEXT NOT NULL,
    "unit_number" TEXT NOT NULL,
    "resident_name" TEXT,
    "owner_name" TEXT,
    "resident_debt" BIGINT NOT NULL DEFAULT 0,
    "resident_penalty" BIGINT NOT NULL DEFAULT 0,
    "owner_debt" BIGINT NOT NULL DEFAULT 0,
    "owner_penalty" BIGINT NOT NULL DEFAULT 0,
    "total_debt" BIGINT NOT NULL DEFAULT 0,
    "items_sum" BIGINT NOT NULL DEFAULT 0,
    "discrepancy" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "unit_debt_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_debt_items" (
    "id" UUID NOT NULL,
    "debt_record_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "resident_debt" BIGINT NOT NULL DEFAULT 0,
    "resident_penalty" BIGINT NOT NULL DEFAULT 0,
    "owner_debt" BIGINT NOT NULL DEFAULT 0,
    "owner_penalty" BIGINT NOT NULL DEFAULT 0,
    "detail_total" BIGINT NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "unit_debt_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_debt_records_snapshot_id_idx" ON "unit_debt_records"("snapshot_id");

-- CreateIndex
CREATE INDEX "unit_debt_records_unit_number_idx" ON "unit_debt_records"("unit_number");

-- CreateIndex
CREATE INDEX "unit_debt_items_debt_record_id_sort_order_idx" ON "unit_debt_items"("debt_record_id", "sort_order");

-- AddForeignKey
ALTER TABLE "debt_snapshots" ADD CONSTRAINT "debt_snapshots_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_debt_records" ADD CONSTRAINT "unit_debt_records_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "debt_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_debt_records" ADD CONSTRAINT "unit_debt_records_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_debt_items" ADD CONSTRAINT "unit_debt_items_debt_record_id_fkey" FOREIGN KEY ("debt_record_id") REFERENCES "unit_debt_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
