import { handler } from '@/lib/api'
import * as comments from '@/lib/services/comments'
import { commentInput, issueNumberSchema } from '@/lib/validators/issues'

type P = { key: string; number: string; id: string }

/** Sửa tại chỗ — chỉ tác giả. */
export const PATCH = handler<P>(async ({ user, params, json }) =>
  comments.editComment(user, params.key, issueNumberSchema.parse(params.number), params.id, commentInput.parse(await json()).body),
)

/** Xoá mềm — Owner hoặc người tạo. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await comments.deleteComment(user, params.key, issueNumberSchema.parse(params.number), params.id)
})
