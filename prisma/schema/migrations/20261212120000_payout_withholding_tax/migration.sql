-- AlterTable
ALTER TABLE "payouts" ADD COLUMN     "tax_minor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "tax_rate_pct" DECIMAL(5,2);

