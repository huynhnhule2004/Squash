import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'
import { postIdSchema, postInput } from '@/lib/validators/posts'

type P = { key: string; id: string }

/** GET chi tiết bài + đánh dấu đã đọc. */
export const GET = handler<P>(async ({ user, params }) => posts.getPost(user, params.key, postIdSchema.parse(params.id)))

/** PUT sửa bài — tác giả hoặc Owner. */
export const PUT = handler<P>(async ({ user, params, json }) =>
  posts.updatePost(user, params.key, postIdSchema.parse(params.id), postInput.parse(await json())),
)

/** DELETE xoá mềm — tác giả hoặc Owner. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await posts.deletePost(user, params.key, postIdSchema.parse(params.id))
})
