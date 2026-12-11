-- CreateEnum
CREATE TYPE "doc_language" AS ENUM ('EN', 'TR', 'AR');

-- CreateEnum
CREATE TYPE "document_kind" AS ENUM ('QUOTATION', 'INVOICE', 'CONTRACT');

-- CreateEnum
CREATE TYPE "quotation_status" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "billing_cycle" AS ENUM ('ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'SEMI_ANNUAL', 'YEARLY', 'EVERY_N_MONTHS', 'ON_DEMAND');

-- CreateEnum
CREATE TYPE "doc_section_kind" AS ENUM ('STANDARD', 'RECURRING', 'OPTIONAL');

-- CreateEnum
CREATE TYPE "option_rule" AS ENUM ('ANY', 'ONE');

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "tax_office" TEXT;

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "body" TEXT,
ADD COLUMN     "language" "doc_language" NOT NULL DEFAULT 'EN',
ADD COLUMN     "number" TEXT,
ADD COLUMN     "quotation_id" UUID,
ADD COLUMN     "signed_at" DATE,
ADD COLUMN     "template_id" UUID,
ADD COLUMN     "translations" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "method" "payment_method" NOT NULL DEFAULT 'BANK',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "occurrence_date" DATE,
ADD COLUMN     "recurring_expense_id" UUID,
ADD COLUMN     "tax_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tax_minor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "vendor" TEXT,
ADD COLUMN     "voided_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "invoice_lines" ADD COLUMN     "cycle" "billing_cycle" NOT NULL DEFAULT 'ONE_TIME',
ADD COLUMN     "details" TEXT,
ADD COLUMN     "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "end_date" DATE,
ADD COLUMN     "interval_count" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "is_included" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "period_text" TEXT,
ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "section_id" UUID,
ADD COLUMN     "start_date" DATE,
ADD COLUMN     "tax_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tax_minor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "translations" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "unit" TEXT,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(12,3);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "contact_id" UUID,
ADD COLUMN     "discount_minor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "footer_note" TEXT,
ADD COLUMN     "internal_notes" TEXT,
ADD COLUMN     "language" "doc_language" NOT NULL DEFAULT 'EN',
ADD COLUMN     "quotation_id" UUID,
ADD COLUMN     "subject" TEXT,
ADD COLUMN     "subtitle" TEXT,
ADD COLUMN     "tax_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "template_id" UUID,
ADD COLUMN     "terms" TEXT,
ADD COLUMN     "title" TEXT,
ADD COLUMN     "translations" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "biz_address" TEXT,
ADD COLUMN     "biz_bank_details" TEXT,
ADD COLUMN     "biz_legal_name" TEXT,
ADD COLUMN     "biz_phone" TEXT,
ADD COLUMN     "biz_tax_id" TEXT,
ADD COLUMN     "biz_tax_office" TEXT,
ADD COLUMN     "biz_website" TEXT,
ADD COLUMN     "contract_number_format" TEXT NOT NULL DEFAULT 'C-{YY}{MM}-{SEQ:2}',
ADD COLUMN     "default_tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 20,
ADD COLUMN     "doc_accent_color" TEXT NOT NULL DEFAULT '#1E5EFF',
ADD COLUMN     "doc_default_language" "doc_language" NOT NULL DEFAULT 'EN',
ADD COLUMN     "doc_logo_url" TEXT,
ADD COLUMN     "invoice_due_days" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "invoice_number_format" TEXT NOT NULL DEFAULT 'INV-{SEQ:4}',
ADD COLUMN     "quotation_number_format" TEXT NOT NULL DEFAULT 'Q-{YY}{MM}-{SEQ:2}',
ADD COLUMN     "quotation_validity_days" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "tax_enabled_by_default" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "invoice_sections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "kind" "doc_section_kind" NOT NULL DEFAULT 'STANDARD',
    "title" TEXT,
    "description" TEXT,
    "option_rule" "option_rule" NOT NULL DEFAULT 'ANY',
    "translations" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "invoice_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "vendor" TEXT,
    "category_account_id" UUID NOT NULL,
    "company_id" UUID,
    "cycle" "billing_cycle" NOT NULL DEFAULT 'MONTHLY',
    "interval_count" INTEGER NOT NULL DEFAULT 1,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "method" "payment_method" NOT NULL DEFAULT 'BANK',
    "tax_enabled" BOOLEAN NOT NULL DEFAULT false,
    "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_expense_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recurring_expense_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_expense_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "number" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "contact_id" UUID,
    "project_id" UUID,
    "title" TEXT,
    "subtitle" TEXT,
    "subject" TEXT,
    "issue_date" DATE NOT NULL,
    "valid_until" DATE,
    "currency_code" CHAR(3) NOT NULL,
    "language" "doc_language" NOT NULL DEFAULT 'EN',
    "status" "quotation_status" NOT NULL DEFAULT 'DRAFT',
    "tax_enabled" BOOLEAN NOT NULL DEFAULT true,
    "subtotal_minor" BIGINT NOT NULL DEFAULT 0,
    "discount_minor" BIGINT NOT NULL DEFAULT 0,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "terms" TEXT,
    "footer_note" TEXT,
    "internal_notes" TEXT,
    "translations" JSONB NOT NULL DEFAULT '{}',
    "template_id" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_sections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "quotation_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "kind" "doc_section_kind" NOT NULL DEFAULT 'STANDARD',
    "title" TEXT,
    "description" TEXT,
    "option_rule" "option_rule" NOT NULL DEFAULT 'ANY',
    "translations" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "quotation_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "product_id" UUID,
    "description" TEXT NOT NULL,
    "details" TEXT,
    "unit" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1,
    "unit_price_minor" BIGINT NOT NULL DEFAULT 0,
    "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cycle" "billing_cycle" NOT NULL DEFAULT 'ONE_TIME',
    "interval_count" INTEGER NOT NULL DEFAULT 1,
    "start_date" DATE,
    "end_date" DATE,
    "period_text" TEXT,
    "is_included" BOOLEAN NOT NULL DEFAULT false,
    "tax_enabled" BOOLEAN NOT NULL DEFAULT true,
    "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "amount_minor" BIGINT NOT NULL DEFAULT 0,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "translations" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "quotation_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "kind" "document_kind" NOT NULL,
    "html" TEXT NOT NULL,
    "css" TEXT NOT NULL DEFAULT '',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "builtin_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_templates_pkey" PRIMARY KEY ("id")
);

-- Backfill: every existing invoice gets one standard section holding its lines
-- (positions follow creation order), then section_id becomes required.
INSERT INTO "invoice_sections" ("invoice_id", "position", "kind")
SELECT "id", 0, 'STANDARD' FROM "invoices";

UPDATE "invoice_lines" l
SET "section_id" = s."id"
FROM "invoice_sections" s
WHERE s."invoice_id" = l."invoice_id";

UPDATE "invoice_lines" l
SET "position" = ranked.rn
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "invoice_id" ORDER BY "created_at") - 1 AS rn
  FROM "invoice_lines"
) ranked
WHERE ranked."id" = l."id";

ALTER TABLE "invoice_lines" ALTER COLUMN "section_id" SET NOT NULL;

-- Keep the existing invoice numbering going: INV-0007 → format "INV-{SEQ:4}".
UPDATE "settings" SET "invoice_number_format" = "invoice_prefix" || '{SEQ:4}';

-- CreateIndex
CREATE INDEX "invoice_sections_invoice_id_idx" ON "invoice_sections"("invoice_id");

-- CreateIndex
CREATE INDEX "recurring_expenses_is_active_idx" ON "recurring_expenses"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_expense_rates_recurring_expense_id_effective_from_key" ON "recurring_expense_rates"("recurring_expense_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_number_key" ON "quotations"("number");

-- CreateIndex
CREATE INDEX "quotations_company_id_idx" ON "quotations"("company_id");

-- CreateIndex
CREATE INDEX "quotations_status_idx" ON "quotations"("status");

-- CreateIndex
CREATE INDEX "quotations_issue_date_idx" ON "quotations"("issue_date");

-- CreateIndex
CREATE INDEX "quotation_sections_quotation_id_idx" ON "quotation_sections"("quotation_id");

-- CreateIndex
CREATE INDEX "quotation_lines_section_id_idx" ON "quotation_lines"("section_id");

-- CreateIndex
CREATE INDEX "document_templates_kind_idx" ON "document_templates"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_number_key" ON "contracts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_recurring_expense_id_occurrence_date_key" ON "expenses"("recurring_expense_id", "occurrence_date");

-- CreateIndex
CREATE INDEX "invoice_lines_section_id_idx" ON "invoice_lines"("section_id");

-- CreateIndex
CREATE INDEX "invoices_quotation_id_idx" ON "invoices"("quotation_id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "document_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_sections" ADD CONSTRAINT "invoice_sections_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "invoice_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_recurring_expense_id_fkey" FOREIGN KEY ("recurring_expense_id") REFERENCES "recurring_expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_account_id_fkey" FOREIGN KEY ("category_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expense_rates" ADD CONSTRAINT "recurring_expense_rates_recurring_expense_id_fkey" FOREIGN KEY ("recurring_expense_id") REFERENCES "recurring_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "document_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "document_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_sections" ADD CONSTRAINT "quotation_sections_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "quotation_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

