import { handler } from '@/lib/api'
import { markNotificationRead } from '@/lib/services/notifications'
import { postIdSchema } from '@/lib/validators/posts'

type P = { id: string }

/** PATCH đánh dấu đã đọc — chỉ thông báo của mình (của người khác → 404). */
export const PATCH = handler<P>(async ({ user, params }) => {
  await markNotificationRead(user, postIdSchema.parse(params.id))
})
