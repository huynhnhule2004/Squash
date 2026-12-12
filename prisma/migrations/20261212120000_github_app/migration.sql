-- D59: chuyển GitHub từ token dán tay (D47) sang GitHub App. Dự án đang nối bằng token phải kết nối lại bằng app.
UPDATE "Project" SET "githubRepo" = NULL WHERE "githubTokenEnc" IS NOT NULL OR "githubRepo" IS NOT NULL;

-- AlterTable
ALTER TABLE "Activity" ALTER COLUMN "actorId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "githubAuthor" TEXT,
ADD COLUMN     "githubCommentId" TEXT,
ADD COLUMN     "githubUrl" TEXT,
ALTER COLUMN "authorId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "githubRepoId" TEXT;

-- AlterTable
ALTER TABLE "Project" DROP COLUMN "githubTokenEnc",
DROP COLUMN "githubTokenLast4",
ADD COLUMN     "githubAccount" TEXT,
ADD COLUMN     "githubInstallationId" TEXT,
ADD COLUMN     "githubRepoId" TEXT;

-- CreateTable
CREATE TABLE "GithubDelivery" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GithubDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GithubDelivery_createdAt_idx" ON "GithubDelivery"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Comment_githubCommentId_key" ON "Comment"("githubCommentId");

-- CreateIndex
CREATE INDEX "Issue_projectId_githubIssueNumber_idx" ON "Issue"("projectId", "githubIssueNumber");

