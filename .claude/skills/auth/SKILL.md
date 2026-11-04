---
name: auth
description: Đăng nhập cho Squash bằng Auth.js — Google OAuth + email/mật khẩu (Credentials, bcrypt), session JWT, Prisma adapter cho User/Account, gộp tài khoản theo email, tự join ProjectInvite, middleware bảo vệ route, cấu hình Google Cloud Console. Dùng khi làm GĐ1 hoặc sửa bất cứ thứ gì về đăng nhập/đăng ký/session.
---

# Đăng nhập (Google + email/mật khẩu)

Quyết định gốc: D15, D16, D22, D23 trong `docs/DECISIONS.md`.

## Gói
`next-auth` (Auth.js v5 — bản stable mới nhất có hỗ trợ App Router; nếu chỉ có bản beta thì dùng beta theo D18), `@auth/prisma-adapter`, `bcryptjs` (thuần JS, không lỗi build trên Windows).

## Schema (skill `db-change`)
```prisma
model User {
  id            String    @id @default(cuid())
  email         String    @unique          // luôn lowercase (D15)
  name          String
  image         String?                    // avatar Google
  emailVerified DateTime?
  passwordHash  String?                    // null với user chỉ dùng Google
  locale        String?                    // 'vi' | 'en' (D21)
  createdAt     DateTime  @default(now())
  accounts      Account[]
  memberships   ProjectMember[]
}

model Account {                            // chuẩn Auth.js
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String?
  access_token      String?
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String?
  session_state     String?
  user              User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([provider, providerAccountId])
}
```
Không cần model `Session` / `VerificationToken` (session JWT).

## `src/lib/auth.ts`
```ts
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  providers: [
    ...(process.env.AUTH_GOOGLE_ID ? [Google({ allowDangerousEmailAccountLinking: true })] : []),
    Credentials({ credentials: { email: {}, password: {} }, authorize: authorizeWithPassword }),
  ],
  callbacks: {
    signIn: ({ account, profile }) =>
      account?.provider !== 'google' || profile?.email_verified === true,   // D22
    jwt: ({ token, user }) => { if (user) token.uid = user.id; return token },
    session: ({ session, token }) => { session.user.id = token.uid as string; return session },
  },
  events: {
    signIn: ({ user }) => acceptPendingInvites(user.id!, user.email!),     // cả Google lẫn mật khẩu
    createUser: ({ user }) => acceptPendingInvites(user.id!, user.email!),
  },
})
```
- `authorizeWithPassword`: parse zod, email lowercase, tìm user; **không có user hoặc `passwordHash` null → trả `null`** (cùng thông báo "Email hoặc mật khẩu không đúng" — không lộ email tồn tại hay tài khoản chỉ có Google). `bcrypt.compare`.
- Adapter Google tạo User mới: `name` lấy từ profile; email lowercase (override `profile()` của provider nếu cần).
- `acceptPendingInvites` nằm ở `lib/services/invites.ts`, idempotent (chạy 2 lần không lỗi), trong transaction: tạo `ProjectMember` (bỏ qua nếu đã có) + xoá invite.
- Route `src/app/api/auth/[...nextauth]/route.ts`: `export const { GET, POST } = handlers`.

## Đăng ký bằng mật khẩu
Server action / `POST` trong `lib/services/users.ts`: zod (name, email, password ≥ 8) → email lowercase → đã tồn tại → lỗi `EMAIL_TAKEN` → `bcrypt.hash(pw, 12)` → tạo user → `acceptPendingInvites` → `signIn('credentials')`.
Tắt được bằng `AUTH_PASSWORD_ENABLED=false` (D23): ẩn form mật khẩu + link đăng ký, `/register` → 404, `authorize` luôn trả null.

## Bảo vệ route
`src/middleware.ts` (hoặc `proxy.ts` nếu bản Next đang dùng đổi tên): mọi path trừ `/login`, `/register`, `/api/auth/*`, static → chưa đăng nhập thì redirect `/login?callbackUrl=<path>`. `callbackUrl` chỉ nhận đường dẫn nội bộ bắt đầu bằng `/` (chống open redirect). API chưa đăng nhập → 401 JSON (do `lib/api.ts`), không redirect.

## UI /login, /register
- Nút "Đăng nhập với Google" / "Continue with Google" ở trên, đường kẻ "hoặc / or", form email + mật khẩu ở dưới. Nút Google chỉ hiện khi server có `AUTH_GOOGLE_ID`.
- Lỗi OAuth (`?error=OAuthAccountNotLinked`, `AccessDenied`…) → thông báo đã dịch (skill `i18n`).
- Có `LocaleSwitcher`.

## Env
```
AUTH_SECRET=                 # npx auth secret
AUTH_TRUST_HOST=true
AUTH_URL=http://localhost:3000
AUTH_GOOGLE_ID=              # để trống → ẩn nút Google
AUTH_GOOGLE_SECRET=
AUTH_PASSWORD_ENABLED=true
```

## Cấu hình Google (người dùng tự làm — AI không có quyền vào Google Cloud)
1. console.cloud.google.com → tạo project → **APIs & Services → OAuth consent screen**: External, tên app "Squash", email hỗ trợ; scope `openid email profile`; thêm test users khi app còn ở chế độ Testing.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `http://localhost:3000` (+ domain thật khi deploy)
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google` (+ `https://<domain>/api/auth/callback/google`)
3. Chép Client ID / Secret vào `.env` (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`), khởi động lại dev server.
Ghi các bước này vào README ở GĐ6.

## Test
- Integration: đăng ký mật khẩu (email trùng → `EMAIL_TAKEN`, viết hoa → lưu lowercase); `authorizeWithPassword` sai mật khẩu / user chỉ có Google → null; `acceptPendingInvites` biến invite thành membership và chạy lại không lỗi.
- Luồng Google **không** E2E được tự động. Test bằng cách gọi trực tiếp `signIn` callback + event với `profile` giả; kiểm thủ công trên trình duyệt khi người dùng đã cấu hình Google — nếu chưa cấu hình, ghi "Chưa kiểm được: thiếu AUTH_GOOGLE_ID" trong PROGRESS.md.
- E2E dùng user mật khẩu (`demo@squash.local`).
