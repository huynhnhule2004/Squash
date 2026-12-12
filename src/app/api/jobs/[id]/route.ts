import { handler } from '@/lib/api'
import { cancelJob, dismissJob, getJob } from '@/lib/services/jobs'
import { z } from '@/lib/validators/zod-i18n'

type P = { id: string }

const idParam = z.string().min(1).max(40)
const patchInput = z.object({ action: z.enum(['cancel']) })

/** GET → trạng thái + tiến độ. Chỉ người tạo việc (còn là thành viên dự án); khác → 404. */
export const GET = handler<P>(async ({ user, params }) => getJob(user, idParam.parse(params.id)))

/** PATCH { action: 'cancel' } → huỷ (đang chạy: dừng ở chunk kế tiếp, hoàn tác phần đã ghi). */
export const PATCH = handler<P>(async ({ user, params, json }) => {
  patchInput.parse(await json())
  return cancelJob(user, idParam.parse(params.id))
})

/** DELETE → ẩn việc đã kết thúc khỏi danh sách. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await dismissJob(user, idParam.parse(params.id))
})
