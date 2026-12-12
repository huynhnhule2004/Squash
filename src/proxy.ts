import NextAuth from 'next-auth'
import { NextResponse } from 'next/server'
import { authConfig, PUBLIC_PATHS } from '@/lib/auth.config'
import { LOCALE_COOKIE, localeFromAcceptLanguage } from '@/i18n/config'
import en from '../messages/en.json'
import vi from '../messages/vi.json'

const { auth } = NextAuth(authConfig)

// Chưa đăng nhập: trang → /login?callbackUrl=..., API → 401 JSON. Đã đăng nhập mà vào /login → về /.
export const proxy = auth((req) => {
  const { pathname, search } = req.nextUrl
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const loggedIn = Boolean(req.auth?.user)

  if (isPublic) {
    return loggedIn ? NextResponse.redirect(new URL('/', req.nextUrl)) : NextResponse.next()
  }
  if (loggedIn) return NextResponse.next()

  // D59: GitHub chuyển trình duyệt về callback — chưa đăng nhập thì về /login rồi quay lại (không trả JSON)
  if (pathname.startsWith('/api/') && pathname !== '/api/github/callback') {
    // D25: message theo ngôn ngữ (proxy không nạp next-intl — dùng cookie / Accept-Language).
    const locale =
      req.cookies.get(LOCALE_COOKIE)?.value ?? localeFromAcceptLanguage(req.headers.get('accept-language'))
    const message = locale === 'en' ? en.errors.unauthorized : vi.errors.unauthorized
    return NextResponse.json({ error: { code: 'UNAUTHORIZED', message } }, { status: 401 })
  }
  const url = new URL('/login', req.nextUrl)
  if (pathname !== '/') url.searchParams.set('callbackUrl', pathname + search)
  return NextResponse.redirect(url)
})

export const config = {
  // Bỏ qua đúng route Auth.js (/api/auth/...), webhook GitHub (D59 — xác thực bằng chữ ký) và asset Next. Không loại theo đuôi file:
  // /api/files/<id>.png sau này vẫn phải qua kiểm tra đăng nhập.
  matcher: ['/((?!api/auth/|api/github/webhook$|_next/static|_next/image|favicon\\.ico$).*)'],
}
