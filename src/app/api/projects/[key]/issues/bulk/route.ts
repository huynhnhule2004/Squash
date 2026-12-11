import { handler } from '@/lib/api'
import * as issues from '@/lib/services/issues'
import { bulkUpdateInput } from '@/lib/validators/issues'

type P = { key: string }

/** PATCH { numbers, statusId?, assigneeId? } — đổi trạng thái / người giao hàng loạt. */
export const PATCH = handler<P>(async ({ user, params, json }) =>
  issues.bulkUpdate(user, params.key, bulkUpdateInput.parse(await json())),
)
