import { valuesSearchText, type FormatCtx } from '@/lib/fields/registry'
import type { FieldLike, IssueValues } from '@/lib/fields/types'
import { normalizeVi } from './normalize'

/** searchText = normalizeVi(KEY-n + tiêu đề + giá trị text của các trường) — D5, skill search-vi. Gọi ở MỌI chỗ ghi Issue. */
export function buildSearchText(
  projectKey: string,
  number: number,
  title: string,
  fields: FieldLike[],
  values: IssueValues,
  ctx: FormatCtx = {},
) {
  return normalizeVi([`${projectKey}-${number}`, title, valuesSearchText(fields, values, ctx)].join(' '))
}
