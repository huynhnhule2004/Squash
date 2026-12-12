import { handler } from '@/lib/api'
import { exportIssues } from '@/lib/services/export'
import { exportFormat as exportQuery } from '@/lib/validators/jobs'
import { listIssuesQuery } from '@/lib/validators/list'

type P = { key: string }

/** GET ?format=… — tải ngay, đồng bộ (giữ cho script / smoke test). Giao diện dùng POST /export/jobs chạy nền (D57).
 * GET ?format=xlsx|csv&splitBy=fieldKey&...filters — tải file theo bộ lọc hiện tại (SPEC §6). */
export const GET = handler<P>(async ({ req, user, params, searchParams, locale }) => {
  const { format, splitBy } = exportQuery.parse(searchParams)
  const { format: _f, splitBy: _s, page: _p, issue: _i, ...filters } = searchParams as Record<string, unknown>
  void _f
  void _s
  void _p
  void _i
  const query = listIssuesQuery.parse(filters)
  const r = await exportIssues(user, params.key, query, { format, splitBy, origin: req.nextUrl.origin, locale })
  return new Response(new Uint8Array(r.data), {
    headers: {
      'Content-Type': r.contentType,
      'Content-Disposition': `attachment; filename="${r.fileName}"; filename*=UTF-8''${encodeURIComponent(r.fileName)}`,
      'Cache-Control': 'no-store',
    },
  })
})
