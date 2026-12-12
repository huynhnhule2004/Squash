import { getTranslations } from 'next-intl/server'
import { handler } from '@/lib/api'
import { kickJobs } from '@/lib/jobs/runner'
import { enqueueImport } from '@/lib/services/jobs'
import { importCommitInput } from '@/lib/validators/import'

type P = { key: string }

/**
 * POST → xếp hàng nhập thật chạy nền (D57) → 202 { jobId }.
 * Theo dõi tiến độ: GET /api/jobs/{jobId}; xong thì importResult = { batchId, created, skipped }.
 */
export const POST = handler<P>(
  async ({ user, params, json }) => {
    const t = await getTranslations('import')
    const job = await enqueueImport(user, params.key, {
      ...importCommitInput.parse(await json()),
      labels: { originalAssignee: t('originalAssignee') },
    })
    kickJobs()
    return { jobId: job.id }
  },
  { status: 202 },
)
