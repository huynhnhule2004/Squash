import { handler } from '@/lib/api'
import * as statuses from '@/lib/services/statuses'
import { reorderInput } from '@/lib/validators/projects'

type P = { key: string }

export const PUT = handler<P>(async ({ user, params, json }) => {
  await statuses.reorderStatuses(user, params.key, reorderInput.parse(await json()).ids)
})
