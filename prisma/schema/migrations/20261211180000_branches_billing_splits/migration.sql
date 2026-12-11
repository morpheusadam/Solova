-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "journal_reference_type" ADD VALUE 'REVENUE_SHARE';
ALTER TYPE "journal_reference_type" ADD VALUE 'PAYOUT';

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "auto_invoice" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "split_template_id" UUID;

-- AlterTable
ALTER TABLE "invoice_lines" ADD COLUMN     "contract_item_id" UUID,
ADD COLUMN     "per_branch" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "period_start" DATE;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "branch_count" INTEGER,
ADD COLUMN     "split_template_id" UUID;

-- AlterTable
ALTER TABLE "quotation_lines" ADD COLUMN     "per_branch" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "quotations" ADD COLUMN     "branch_count" INTEGER;

-- CreateTable
CREATE TABLE "split_parties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "user_id" UUID,
    "payable_account_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "split_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "split_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "split_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "split_shares" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "pct" DECIMAL(6,3) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "split_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_shares" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "pct" DECIMAL(6,3) NOT NULL,
    "amount_minor" BIGINT NOT NULL,

    CONSTRAINT "payment_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "party_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "paid_at" DATE NOT NULL,
    "method" "payment_method" NOT NULL DEFAULT 'BANK',
    "reference" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_branch_counts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contract_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "count" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_branch_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_billing_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contract_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL,
    "details" TEXT,
    "unit" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1,
    "unit_price_minor" BIGINT NOT NULL DEFAULT 0,
    "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "per_branch" BOOLEAN NOT NULL DEFAULT false,
    "cycle" "billing_cycle" NOT NULL DEFAULT 'MONTHLY',
    "interval_count" INTEGER NOT NULL DEFAULT 1,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "tax_enabled" BOOLEAN NOT NULL DEFAULT true,
    "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "translations" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_billing_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "split_parties_user_id_key" ON "split_parties"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "split_parties_payable_account_id_key" ON "split_parties"("payable_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "split_shares_template_id_party_id_key" ON "split_shares"("template_id", "party_id");

-- CreateIndex
CREATE INDEX "payment_shares_party_id_idx" ON "payment_shares"("party_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_shares_payment_id_party_id_key" ON "payment_shares"("payment_id", "party_id");

-- CreateIndex
CREATE INDEX "payouts_party_id_idx" ON "payouts"("party_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_branch_counts_contract_id_effective_from_key" ON "contract_branch_counts"("contract_id", "effective_from");

-- CreateIndex
CREATE INDEX "contract_billing_items_contract_id_idx" ON "contract_billing_items"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_lines_contract_item_id_period_start_key" ON "invoice_lines"("contract_item_id", "period_start");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_split_template_id_fkey" FOREIGN KEY ("split_template_id") REFERENCES "split_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_contract_item_id_fkey" FOREIGN KEY ("contract_item_id") REFERENCES "contract_billing_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "split_parties" ADD CONSTRAINT "split_parties_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "split_parties" ADD CONSTRAINT "split_parties_payable_account_id_fkey" FOREIGN KEY ("payable_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "split_shares" ADD CONSTRAINT "split_shares_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "split_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "split_shares" ADD CONSTRAINT "split_shares_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "split_parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_shares" ADD CONSTRAINT "payment_shares_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_shares" ADD CONSTRAINT "payment_shares_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "split_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "split_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_split_template_id_fkey" FOREIGN KEY ("split_template_id") REFERENCES "split_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_branch_counts" ADD CONSTRAINT "contract_branch_counts_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_billing_items" ADD CONSTRAINT "contract_billing_items_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

