import { handler } from '@/lib/api'
import { readAttachment } from '@/lib/services/attachments'

type P = { id: string }

/** GET /api/files/:id — chỉ thành viên dự án của file (SPEC §6, D2). */
export const GET = handler<P>(async ({ user, params }) => {
  const f = await readAttachment(user, params.id)
  const ascii = f.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return new Response(new Uint8Array(f.data), {
    headers: {
      'Content-Type': f.mimeType,
      'Content-Length': String(f.data.length),
      'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
