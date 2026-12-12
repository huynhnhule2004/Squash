import 'server-only'
import NextAuth, { CredentialsSignin } from 'next-auth'
import { clientIp, limiters } from '@/lib/rate-limit'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import type { Adapter } from 'next-auth/adapters'
import { prisma } from '@/lib/db'
import { authConfig } from '@/lib/auth.config'
import { loginSchema } from '@/lib/validators/auth'
import { authorizeWithPassword, getSessionVersion, isEmailDisabled, onGoogleLinked, touchLastLogin } from '@/lib/services/users'
import { acceptPendingInvites } from '@/lib/services/invites'

/** Quá số lần thử đăng nhập (D39) — code đi kèm lỗi để UI báo đúng thông điệp. */
export class TooManyAttempts extends CredentialsSignin {
  code = 'rate_limited'
}

export function googleEnabled() {
  return Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)
}

// PrismaAdapter khai báo kiểu theo @prisma/client mặc định; client sinh ở src/generated có cùng API.
const baseAdapter = PrismaAdapter(prisma as unknown as Parameters<typeof PrismaAdapter>[0]) as Adapter

const adapter: Adapter = {
  ...baseAdapter,
  // D15 + D22: email lowercase; user Google không có passwordHash; name bắt buộc trong schema.
  createUser: (data) =>
    baseAdapter.createUser!({
      ...data,
      email: data.email.trim().toLowerCase(),
      name: data.name ?? data.email,
    }),
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter,
  providers: [
    ...(googleEnabled()
      ? [
          Google({
            allowDangerousEmailAccountLinking: true, // D22: gộp theo email đã xác minh
            profile(p) {
              return {
                id: p.sub,
                name: p.name ?? p.email,
                email: String(p.email).trim().toLowerCase(),
                image: p.picture,
              }
            },
          }),
        ]
      : []),
    Credentials({
      credentials: { email: {}, password: {} },
      // D39: giới hạn số lần thử — chặn ở đây để cả server action lẫn POST /api/auth/callback/credentials đều bị tính
      async authorize(raw, request) {
        const parsed = loginSchema.safeParse(raw)
        if (!parsed.success) return null
        const ip = clientIp(request.headers)
        const accountKey = `${ip}|${parsed.data.email}`
        if (!limiters.loginByIp.hit(ip).ok || !limiters.loginByAccount.hit(accountKey).ok) throw new TooManyAttempts()
        const user = await authorizeWithPassword(parsed.data)
        if (user) limiters.loginByAccount.reset(accountKey)
        return user
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    // D32: event linkAccount có thể vừa tăng sessionVersion sau khi Auth.js đã lấy object user →
    // lúc đăng nhập (có `user`) đọc lại sessionVersion từ DB để JWT mới không bị coi là cũ.
    async jwt(params) {
      const token = await authConfig.callbacks.jwt(params)
      if (params.user?.id) {
        const sv = await getSessionVersion(params.user.id)
        if (sv !== null) token.sv = sv
      }
      return token
    },
    // D22: chỉ nhận Google khi email đã xác minh. D60: tài khoản bị khoá → từ chối (AccessDenied).
    async signIn({ account, profile }) {
      if (account?.provider === 'google') {
        if (profile?.email_verified !== true) return false
        if (profile.email && (await isEmailDisabled(String(profile.email)))) return false
      }
      return true
    },
  },
  events: {
    // D32: Google gắn vào User → email đã xác minh; tài khoản mật khẩu chưa xác minh mất mật khẩu.
    async linkAccount({ user, account }) {
      if (account.provider === 'google' && user.id) await onGoogleLinked(user.id)
    },
    // D22 + D31: xử lý lời mời cho cả hai cách đăng nhập (Google → join, mật khẩu → chờ duyệt).
    async signIn({ user }) {
      if (user.id && user.email) await acceptPendingInvites(user.id, user.email)
      if (user.id) await touchLastLogin(user.id)
    },
  },
})
