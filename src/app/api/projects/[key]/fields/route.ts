import { handler } from '@/lib/api'
import * as fields from '@/lib/services/fields'
import { fieldInput } from '@/lib/validators/projects'

type P = { key: string }

export const POST = handler<P>(
  async ({ user, params, json }) => fields.createField(user, params.key, fieldInput.parse(await json())),
  { status: 201 },
)
