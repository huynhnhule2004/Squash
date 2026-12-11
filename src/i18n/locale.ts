import 'server-only'
import { cache } from 'react'
import { auth } from '@/lib/auth'
import { getStoredLocale } from '@/lib/services/users'
import { isLocale, type Locale } from './config'

/** Locale đã lưu của user đang đăng nhập (null nếu khách hoặc chưa chọn) — D21. */
export const getUserLocale = cache(async (): Promise<Locale | null> => {
  const session = await auth()
  if (!session?.user?.id) return null
  const stored = await getStoredLocale(session.user.id)
  return isLocale(stored) ? stored : null
})
