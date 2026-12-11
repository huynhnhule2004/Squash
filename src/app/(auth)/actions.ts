'use server'

import { AuthError, CredentialsSignin } from 'next-auth'
import { headers } from 'next/headers'
import { clientIp, limiters } from '@/lib/rate-limit'
import { signIn, signOut } from '@/lib/auth'
import { isAppError } from '@/lib/errors'
import { registerWithPassword } from '@/lib/services/users'
import { loginSchema, registerSchema } from '@/lib/validators/auth'
import { safeCallbackUrl } from '@/lib/safe-url'

// Server action chỉ parse input + gọi service / Auth.js — không có logic nghiệp vụ.

export type AuthActionResult = { errorKey: string } | undefined

export async function loginAction(input: unknown, callbackUrl?: string): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { errorKey: 'auth.invalidCredentials' }
  try {
    await signIn('credentials', { ...parsed.data, redirectTo: safeCallbackUrl(callbackUrl) })
  } catch (e) {
    if (e instanceof CredentialsSignin && e.code === 'rate_limited') return { errorKey: 'auth.tooManyAttempts' }
    if (e instanceof AuthError) return { errorKey: 'auth.invalidCredentials' }
    throw e // NEXT_REDIRECT khi đăng nhập thành công
  }
}

export async function registerAction(input: unknown): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(input)
  if (!parsed.success) return { errorKey: 'errors.validation' }
  // D39: đăng ký tốn bcrypt cost 12 → giới hạn theo IP chống làm cạn CPU / tạo tài khoản hàng loạt
  if (!limiters.registerByIp.hit(clientIp(await headers())).ok) return { errorKey: 'auth.tooManyAttempts' }
  try {
    await registerWithPassword(parsed.data)
  } catch (e) {
    if (isAppError(e)) return { errorKey: e.messageKey }
    throw e
  }
  try {
    await signIn('credentials', { email: parsed.data.email, password: parsed.data.password, redirectTo: '/' })
  } catch (e) {
    if (e instanceof AuthError) return { errorKey: 'auth.invalidCredentials' }
    throw e
  }
}

export async function googleSignInAction(callbackUrl?: string) {
  await signIn('google', { redirectTo: safeCallbackUrl(callbackUrl) })
}

export async function logoutAction() {
  await signOut({ redirectTo: '/login' })
}
