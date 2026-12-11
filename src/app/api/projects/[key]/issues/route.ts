import { handler } from '@/lib/api'
import * as issues from '@/lib/services/issues'
import { listIssues } from '@/lib/services/issue-list'
import { createIssueInput } from '@/lib/validators/issues'
import { listIssuesQuery } from '@/lib/validators/list'

type P = { key: string }

/** Query: q, status, assignee, reporter, from, to, f[fieldKey]=v, sort, order, page (+ batch D1, open) → { items, total }. */
export const GET = handler<P>(async ({ user, params, searchParams }) => {
  const r = await listIssues(user, params.key, listIssuesQuery.parse(searchParams))
  return { items: r.items, total: r.total, page: r.page, pageSize: r.pageSize }
})

export const POST = handler<P>(
  async ({ user, params, json }) => issues.createIssue(user, params.key, createIssueInput.parse(await json())),
  { status: 201 },
)
