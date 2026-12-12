import { handler } from '@/lib/api'
import { kickJobs } from '@/lib/jobs/runner'
import { enqueueExport } from '@/lib/services/jobs'
import { exportFormat } from '@/lib/validators/jobs'
import { listIssuesQuery } from '@/lib/validators/list'

type P = { key: string }

/** POST ?format=xlsx|csv&splitBy=…&...filters → xếp hàng export chạy nền (D57) → 202 { jobId }. */
export const POST = handler<P>(
  async ({ req, user, params, searchParams, locale }) => {
    const { format, splitBy } = exportFormat.parse(searchParams)
    const { format: _f, splitBy: _s, page: _p, issue: _i, ...filters } = searchParams as Record<string, unknown>
    void _f
    void _s
    void _p
    void _i
    const query = listIssuesQuery.parse(filters)
    const job = await enqueueExport(user, params.key, {
      format,
      splitBy,
      query,
      origin: req.nextUrl.origin,
      locale: locale === 'en' ? 'en' : 'vi',
    })
    kickJobs()
    return { jobId: job.id }
  },
  { status: 202 },
)
