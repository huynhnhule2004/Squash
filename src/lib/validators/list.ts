import { queryToObject } from '@/lib/query'
import { z } from './zod-i18n'

const strOrArr = z.union([z.string(), z.array(z.string())]).transform((v) => (Array.isArray(v) ? v : [v]).filter(Boolean))
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/**
 * Query danh sách bug (SPEC §6): q, status, assignee, reporter, from, to, f[fieldKey]=v, sort, order, page
 * + D1 batch; + lối tắt `open=1` (đang mở = category ≠ DONE), `assignee=me`, `reporter=me`.
 * f[key]: SELECT/MULTISELECT → giá trị option (lặp được); DATE → "from..to"; CHECKBOX → "1"/"0".
 */
export const listIssuesQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: strOrArr.optional(),
  open: z.enum(['1']).optional(),
  assignee: strOrArr.optional(),
  reporter: strOrArr.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  batch: z.string().max(64).optional(),
  f: z.record(z.string(), strOrArr).optional(),
  sort: z.string().max(64).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(5000).optional(),
})
export type ListIssuesQuery = z.infer<typeof listIssuesQuery>

/** Đọc searchParams của trang (Next) thành object cùng dạng parseSearchParams — an toàn với __proto__. */
export function searchParamsToObject(sp: Record<string, string | string[] | undefined>): Record<string, unknown> {
  return queryToObject(Object.entries(sp))
}
