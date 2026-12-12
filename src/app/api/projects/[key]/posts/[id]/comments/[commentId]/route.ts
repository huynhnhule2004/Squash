import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'
import { postCommentInput, postIdSchema } from '@/lib/validators/posts'

type P = { key: string; id: string; commentId: string }

/** Sửa — chỉ tác giả. */
export const PATCH = handler<P>(async ({ user, params, json }) =>
  posts.editPostComment(
    user,
    params.key,
    postIdSchema.parse(params.id),
    postIdSchema.parse(params.commentId),
    postCommentInput.parse(await json()).body,
  ),
)

/** Xoá mềm — tác giả hoặc Owner. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await posts.deletePostComment(user, params.key, postIdSchema.parse(params.id), postIdSchema.parse(params.commentId))
})
