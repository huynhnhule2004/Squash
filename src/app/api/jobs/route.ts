import { handler } from '@/lib/api'
import { listMyJobs } from '@/lib/services/jobs'

/** GET → việc nền của tôi: đang chạy + xong trong 24h (D57). */
export const GET = handler(async ({ user }) => ({ items: await listMyJobs(user) }))
