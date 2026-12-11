// D2 + D3: dọn ảnh chưa gắn bug quá 24h và file import tạm quá hạn. Chạy: npm run cleanup
// (cũng tự chạy mỗi lần server khởi động — src/instrumentation.ts)
import 'dotenv/config'
import { prisma } from '../src/lib/db'
import { cleanupOrphanAttachments } from '../src/lib/services/attachments'
import { cleanupImportFiles } from '../src/lib/services/import'

async function main() {
  const att = await cleanupOrphanAttachments()
  await cleanupImportFiles()
  console.log(`cleanup OK: xoá ${att} ảnh mồ côi; file import quá hạn đã dọn`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
