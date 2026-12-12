// D2 + D3: dọn ảnh chưa gắn bug quá 24h và file import tạm quá hạn. Chạy: npm run cleanup
// (cũng tự chạy mỗi lần server khởi động — src/instrumentation.ts)
import 'dotenv/config'
import { prisma } from '../src/lib/db'
import { cleanupOrphanAttachments } from '../src/lib/services/attachments'
import { cleanupImportFiles } from '../src/lib/services/import'
import { cleanupJobs } from '../src/lib/services/jobs'

async function main() {
  const att = await cleanupOrphanAttachments()
  await cleanupImportFiles()
  await cleanupJobs()
  console.log(`cleanup OK: xoá ${att} ảnh mồ côi; file import quá hạn đã dọn`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
