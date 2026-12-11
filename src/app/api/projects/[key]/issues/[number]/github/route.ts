import { handler } from '@/lib/api'
import * as github from '@/lib/services/github'
import { issueNumberSchema } from '@/lib/validators/issues'

type P = { key: string; number: string }

/** D47 — tạo issue GitHub cho bug (thành viên có quyền ghi). */
export const POST = handler<P>(
  async ({ user, params, locale }) =>
    github.createIssueOnGithub(user, params.key, issueNumberSchema.parse(params.number), locale),
  { status: 201 },
)
