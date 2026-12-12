import { handler } from '@/lib/api'
import { disableUser, enableUser, resetPassword } from '@/lib/services/admin'
import { adminUserAction } from '@/lib/validators/admin'
import { z } from '@/lib/validators/zod-i18n'

type P = { id: string }

/**
 * PATCH { action: 'disable' | 'enable' | 'resetPassword' } (super admin; khác → 404). D60
 * resetPassword trả { password } — mật khẩu tạm chỉ hiện MỘT lần.
 */
export const PATCH = handler<P>(async ({ user, params, json }) => {
  const id = z.string().min(1).max(40).parse(params.id)
  const input = adminUserAction.parse(await json())
  if (input.action === 'disable') return void (await disableUser(user, id))
  if (input.action === 'enable') return void (await enableUser(user, id))
  return resetPassword(user, id)
})
