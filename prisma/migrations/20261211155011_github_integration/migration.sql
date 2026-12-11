-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "githubIssueNumber" INTEGER,
ADD COLUMN     "githubIssueUrl" TEXT;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "githubRepo" TEXT,
ADD COLUMN     "githubTokenEnc" TEXT,
ADD COLUMN     "githubTokenLast4" TEXT;
