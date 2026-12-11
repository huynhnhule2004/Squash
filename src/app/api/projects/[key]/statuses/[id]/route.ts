import { handler } from '@/lib/api'
import * as statuses from '@/lib/services/statuses'
import { updateStatusInput } from '@/lib/validators/projects'

type P = { key: string; id: string }

export const PATCH = handler<P>(async ({ user, params, json }) =>
  statuses.updateStatus(user, params.key, params.id, updateStatusInput.parse(await json())),
)

/** 409 nếu còn bug ở trạng thái này hoặc là trạng thái mặc định. */
export const DELETE = handler<P>(async ({ user, params }) => {
  await statuses.deleteStatus(user, params.key, params.id)
})
