import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'

type P = { key: string }

/** GET số bài chưa đọc (badge sidebar). */
export const GET = handler<P>(async ({ user, params }) => ({
  count: await posts.unreadCountByKey(user, params.key),
}))
