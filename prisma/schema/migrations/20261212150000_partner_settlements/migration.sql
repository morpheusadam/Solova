-- CreateEnum
CREATE TYPE "partner_settlement_kind" AS ENUM ('REPAID', 'TRANSFERRED', 'WRITTEN_OFF');
-- AlterEnum
ALTER TYPE "journal_reference_type" ADD VALUE 'SETTLEMENT';
-- CreateTable
CREATE TABLE "partner_settlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "partner_settlement_kind" NOT NULL,
    "from_party_id" UUID NOT NULL,
    "to_party_id" UUID,
    "amount_minor" BIGINT NOT NULL,
    "settled_at" DATE NOT NULL,
    "method" "payment_method" NOT NULL DEFAULT 'BANK',
    "reference" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_settlements_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "partner_settlements_from_party_id_idx" ON "partner_settlements"("from_party_id");
-- CreateIndex
CREATE INDEX "partner_settlements_to_party_id_idx" ON "partner_settlements"("to_party_id");
-- AddForeignKey
ALTER TABLE "partner_settlements" ADD CONSTRAINT "partner_settlements_from_party_id_fkey" FOREIGN KEY ("from_party_id") REFERENCES "split_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "partner_settlements" ADD CONSTRAINT "partner_settlements_to_party_id_fkey" FOREIGN KEY ("to_party_id") REFERENCES "split_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
