import { handler } from '@/lib/api'
import { downloadExport } from '@/lib/services/jobs'
import { z } from '@/lib/validators/zod-i18n'

type P = { id: string }

/** GET → tải file export đã chạy xong (giữ 24h). Chỉ người tạo việc; khác → 404. */
export const GET = handler<P>(async ({ user, params }) => {
  const r = await downloadExport(user, z.string().min(1).max(40).parse(params.id))
  return new Response(new Uint8Array(r.data), {
    headers: {
      'Content-Type': r.contentType,
      'Content-Disposition': `attachment; filename="${r.fileName}"; filename*=UTF-8''${encodeURIComponent(r.fileName)}`,
      'Cache-Control': 'no-store',
    },
  })
})
