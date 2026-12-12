import { handler } from '@/lib/api'
import { assignOwner, joinProject } from '@/lib/services/admin'
import { adminProjectAction } from '@/lib/validators/admin'
import { z } from '@/lib/validators/zod-i18n'

type P = { key: string }

/** PATCH { action: 'assignOwner', email } | { action: 'join' } (super admin; khác → 404). D60 */
export const PATCH = handler<P>(async ({ user, params, json }) => {
  const key = z.string().regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/).parse(params.key)
  const input = adminProjectAction.parse(await json())
  if (input.action === 'assignOwner') return void (await assignOwner(user, key, input.email))
  return joinProject(user, key)
})
