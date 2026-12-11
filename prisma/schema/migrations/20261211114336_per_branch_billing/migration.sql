-- AlterEnum
ALTER TYPE "billing_model" ADD VALUE 'PER_BRANCH';

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "branch_count" INTEGER;

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "branch_count" INTEGER,
ADD COLUMN     "price_per_branch_minor" BIGINT;
