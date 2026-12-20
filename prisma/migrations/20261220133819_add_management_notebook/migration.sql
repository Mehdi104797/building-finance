-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('NOTE', 'FINANCIAL_PLAN', 'BUILDING_PLAN', 'FUTURE_ISSUE', 'DUTY');

-- CreateEnum
CREATE TYPE "NotePriority" AS ENUM ('NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "NoteStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "ContactGroup" AS ENUM ('GUARD', 'BOARD', 'FACILITY', 'CONTRACTOR', 'EMERGENCY', 'OTHER');

-- CreateTable
CREATE TABLE "management_notes" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "kind" "NoteKind" NOT NULL DEFAULT 'NOTE',
    "title" TEXT NOT NULL,
    "body" TEXT,
    "priority" "NotePriority" NOT NULL DEFAULT 'NORMAL',
    "status" "NoteStatus" NOT NULL DEFAULT 'PENDING',
    "assignee_name" TEXT,
    "due_date" DATE,
    "estimated_cost" BIGINT,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "management_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note_checklist_items" (
    "id" UUID NOT NULL,
    "note_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "is_done" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "note_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "important_contacts" (
    "id" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "role_group" "ContactGroup" NOT NULL DEFAULT 'OTHER',
    "role_title" TEXT,
    "phone" TEXT NOT NULL,
    "secondary_phone" TEXT,
    "description" TEXT,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "important_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "management_notes_building_id_kind_status_idx" ON "management_notes"("building_id", "kind", "status");

-- CreateIndex
CREATE INDEX "management_notes_building_id_is_pinned_priority_idx" ON "management_notes"("building_id", "is_pinned", "priority");

-- CreateIndex
CREATE INDEX "note_checklist_items_note_id_sort_order_idx" ON "note_checklist_items"("note_id", "sort_order");

-- CreateIndex
CREATE INDEX "important_contacts_building_id_role_group_is_pinned_idx" ON "important_contacts"("building_id", "role_group", "is_pinned");

-- AddForeignKey
ALTER TABLE "management_notes" ADD CONSTRAINT "management_notes_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_checklist_items" ADD CONSTRAINT "note_checklist_items_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "management_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "important_contacts" ADD CONSTRAINT "important_contacts_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
