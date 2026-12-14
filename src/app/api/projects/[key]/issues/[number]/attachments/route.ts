import { handler } from '@/lib/api'
import * as issues from '@/lib/services/issues'
import { attachToIssueInput, issueNumberSchema } from '@/lib/validators/issues'

type P = { key: string; number: string }

/** D66: gắn file đã tải xong (nền) vào trường ảnh của bug đã lưu. Chỉ người tải file lên. */
export const POST = handler<P>(async ({ user, params, json }) =>
  issues.attachToIssue(user, params.key, issueNumberSchema.parse(params.number), attachToIssueInput.parse(await json())),
)
