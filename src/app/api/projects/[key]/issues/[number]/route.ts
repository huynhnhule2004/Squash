import { handler } from '@/lib/api'
import * as issues from '@/lib/services/issues'
import { issueNumberSchema, updateIssueInput } from '@/lib/validators/issues'

type P = { key: string; number: string }

export const GET = handler<P>(async ({ user, params }) =>
  issues.getIssue(user, params.key, issueNumberSchema.parse(params.number)),
)

/** PATCH một phần; ghi Activity cho từng trường đổi. */
export const PATCH = handler<P>(async ({ user, params, json }) =>
  issues.updateIssue(user, params.key, issueNumberSchema.parse(params.number), updateIssueInput.parse(await json())),
)

/** Xoá mềm — Owner hoặc người tạo. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await issues.deleteIssue(user, params.key, issueNumberSchema.parse(params.number))
})
