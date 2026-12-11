import { handler } from '@/lib/api'
import * as comments from '@/lib/services/comments'
import { commentInput, issueNumberSchema } from '@/lib/validators/issues'

type P = { key: string; number: string }

export const POST = handler<P>(
  async ({ user, params, json }) =>
    comments.addComment(user, params.key, issueNumberSchema.parse(params.number), commentInput.parse(await json()).body),
  { status: 201 },
)
