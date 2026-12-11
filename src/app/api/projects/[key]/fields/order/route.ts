import { handler } from '@/lib/api'
import * as fields from '@/lib/services/fields'
import { reorderInput } from '@/lib/validators/projects'

type P = { key: string }

export const PUT = handler<P>(async ({ user, params, json }) => {
  await fields.reorderFields(user, params.key, reorderInput.parse(await json()).ids)
})
