import { handler } from '@/lib/api'
import * as statuses from '@/lib/services/statuses'
import { statusInput } from '@/lib/validators/projects'

type P = { key: string }

export const GET = handler<P>(async ({ user, params }) => statuses.listStatuses(user, params.key))

export const POST = handler<P>(
  async ({ user, params, json }) => statuses.createStatus(user, params.key, statusInput.parse(await json())),
  { status: 201 },
)
