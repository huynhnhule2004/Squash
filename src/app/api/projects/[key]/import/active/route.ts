import { handler } from '@/lib/api'
import { activeImportJob } from '@/lib/services/jobs'

type P = { key: string }

/** GET → đợt import đang chạy của tôi trong dự án (hoặc null) — wizard hiện lại tiến độ khi quay lại trang (D57). */
export const GET = handler<P>(async ({ user, params }) => ({ job: await activeImportJob(user, params.key) }))
