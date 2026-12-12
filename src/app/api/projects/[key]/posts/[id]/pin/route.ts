import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'
import { pinInput, postIdSchema } from '@/lib/validators/posts'

type P = { key: string; id: string }

/** PUT { pinned } — chỉ Owner. */
export const PUT = handler<P>(async ({ user, params, json }) =>
  posts.pinPost(user, params.key, postIdSchema.parse(params.id), pinInput.parse(await json()).pinned),
)
