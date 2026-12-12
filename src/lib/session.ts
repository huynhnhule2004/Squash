import 'server-only'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { AppError } from '@/lib/errors'
import { getUserById } from '@/lib/services/users'

/**
 * User của session hiện tại, hoặc null nếu: chưa đăng nhập, user đã bị xoá,
 * hoặc JWT cũ hơn User.sessionVersion (D32).
 */
export async function currentUser() {
  const session = await auth()
  const id = session?.user?.id
  if (!id) return null
  const user = await getUserById(id)
  if (!user) return null
  if ((session.user.sv ?? 0) !== user.sessionVersion) return null
  // D60: bị khoá → mọi request coi như chưa đăng nhập (khoá cũng tăng sessionVersion, đây là lớp chặn thứ hai)
  if (user.disabledAt) return null
  return user
}

/** Dùng trong Server Component / Server Action: không hợp lệ → xoá session rồi về /login. */
export async function requireUser() {
  const session = await auth()
  if (!session?.user?.id) redirect('/login')
  const user = await currentUser()
  // JWT còn hạn nhưng user không còn / sessionVersion lệch: phải xoá cookie, nếu không proxy lại đẩy /login → / (vòng lặp).
  if (!user) redirect('/api/session/expired')
  // D60: super admin vừa đặt lại mật khẩu → phải đổi mật khẩu trước khi dùng app
  if (user.mustChangePassword) redirect('/change-password')
  return user
}

/** Dùng trong Route Handler: không hợp lệ → AppError 401 (không redirect). */
export async function requireApiUser() {
  const user = await currentUser()
  if (!user) throw AppError.unauthorized()
  if (user.mustChangePassword) throw new AppError('PASSWORD_CHANGE_REQUIRED', 'errors.passwordChangeRequired')
  return user
}
