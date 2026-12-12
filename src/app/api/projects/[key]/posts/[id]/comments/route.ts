import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'
import { postCommentInput, postIdSchema } from '@/lib/validators/posts'

type P = { key: string; id: string }

export const POST = handler<P>(
  async ({ user, params, json }) =>
    posts.addPostComment(user, params.key, postIdSchema.parse(params.id), postCommentInput.parse(await json()).body),
  { status: 201 },
)
