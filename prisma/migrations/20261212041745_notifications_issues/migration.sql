-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "issueCommentId" TEXT,
ADD COLUMN     "issueId" TEXT,
ALTER COLUMN "postId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Notification_issueId_idx" ON "Notification"("issueId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_issueCommentId_fkey" FOREIGN KEY ("issueCommentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
