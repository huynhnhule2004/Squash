import 'server-only'
import { AppError } from '@/lib/errors'

// D60 — super admin khai báo bằng env SUPERADMIN_EMAILS (danh sách email, cách nhau dấu phẩy).
// Không có màn hình gán quyền → không ai tự nâng quyền qua giao diện; đổi danh sách = sửa env + khởi động lại.

export function superadminEmails(): Set<string> {
  return new Set(
    (process.env.SUPERADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isSuperadmin(user: { email: string } | null | undefined): boolean {
  return !!user && superadminEmails().has(user.email.toLowerCase())
}

/** Không phải super admin → 404 (không lộ có trang admin). */
export function requireSuperadmin<T extends { email: string }>(user: T): T {
  if (!isSuperadmin(user)) throw AppError.notFound()
  return user
}
