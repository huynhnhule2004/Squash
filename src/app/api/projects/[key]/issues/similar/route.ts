import { handler } from '@/lib/api'
import { findSimilarIssues } from '@/lib/services/search'
import { z } from '@/lib/validators/zod-i18n'

type P = { key: string }

const query = z.object({ title: z.string().max(300).default('') })

/** D48 — GET ?title= → bug gần giống trong dự án (cảnh báo trùng khi log). Người ngoài → 404. */
export const GET = handler<P>(async ({ user, params, searchParams }) => {
  const { title } = query.parse(searchParams)
  return { items: await findSimilarIssues(user, params.key, title) }
})
