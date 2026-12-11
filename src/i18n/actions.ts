'use server'

import { cookies } from 'next/headers'
import { auth } from '@/lib/auth'
import { saveLocale } from '@/lib/services/users'
import { z } from 'zod'
import { LOCALE_COOKIE, locales } from './config'

/** Đổi ngôn ngữ: ghi cookie 1 năm + User.locale nếu đã đăng nhập (D21). */
export async function setUserLocale(input: string): Promise<void> {
  const parsed = z.enum(locales).safeParse(input)
  if (!parsed.success) return
  const locale = parsed.data
  ;(await cookies()).set(LOCALE_COOKIE, locale, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  const session = await auth()
  if (session?.user?.id) await saveLocale(session.user.id, locale)
}
