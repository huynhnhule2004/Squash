import { handler } from '@/lib/api'
import * as members from '@/lib/services/members'

type P = { key: string; id: string }

/** Huỷ lời mời đang chờ / từ chối lời mời chờ duyệt (D31). */
export const DELETE = handler<P>(async ({ user, params }) => {
  await members.cancelInvite(user, params.key, params.id)
})
