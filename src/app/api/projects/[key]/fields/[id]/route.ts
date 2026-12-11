import { handler } from '@/lib/api'
import * as fields from '@/lib/services/fields'
import { updateFieldInput } from '@/lib/validators/projects'

type P = { key: string; id: string }

export const PATCH = handler<P>(async ({ user, params, json }) =>
  fields.updateField(user, params.key, params.id, updateFieldInput.parse(await json())),
)

/** DELETE = archive (xoá mềm). */
export const DELETE = handler<P>(async ({ user, params }) => fields.archiveField(user, params.key, params.id))
