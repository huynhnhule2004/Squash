import type { NextAuthConfig } from 'next-auth'

// Phần cấu hình không đụng DB — dùng chung cho proxy.ts và lib/auth.ts.
export const PUBLIC_PATHS = ['/login', '/register']

export const authConfig = {
  session: { strategy: 'jwt' }, // D16
  // error → /login để lỗi OAuth (AccessDenied…) hiện bằng thông báo đã dịch, không phải trang mặc định.
  pages: { signIn: '/login', error: '/login' },
  trustHost: true,
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) {
        token.uid = user.id
        // D32: phiên bản session lúc đăng nhập; requireUser() so với DB
        const sv = (user as { sessionVersion?: unknown }).sessionVersion
        token.sv = typeof sv === 'number' ? sv : 0
      }
      return token
    },
    session({ session, token }) {
      if (typeof token.uid === 'string' && session.user) session.user.id = token.uid
      if (session.user) session.user.sv = typeof token.sv === 'number' ? token.sv : 0
      return session
    },
  },
} satisfies NextAuthConfig
