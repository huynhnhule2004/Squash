# Squash

Web app log bug theo dự án, mỗi dự án có template trường riêng — thay cho việc log rải rác trong Excel / Word.
Song ngữ Tiếng Việt / English, có dark mode.

- Tạo dự án từ template mẫu (Web QA, QA + Dev handoff, Bug report chuẩn, Trống), tự sửa trường và trạng thái.
- Log bug nhanh: dán ảnh bằng Ctrl+V, Ctrl+Enter để lưu, "Lưu & tạo tiếp" giữ lại Module / Môi trường.
- Danh sách dạng bảng, lọc theo mọi trường, sửa ngay trong ô, đổi trạng thái hàng loạt.
- Tìm tiếng Việt có dấu hoặc không dấu ("tran chu" ra "tràn chữ"), tìm theo mã bug, Ctrl+K tìm mọi dự án.
- Import Excel / CSV (wizard 4 bước, ảnh nhúng, lưu preset), export xlsx / csv theo bộ lọc.

Tài liệu cho người phát triển: [docs/SPEC.md](docs/SPEC.md) (đặc tả), [docs/DECISIONS.md](docs/DECISIONS.md) (quyết định bổ sung — ưu tiên hơn SPEC), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PROGRESS.md](docs/PROGRESS.md).

## Chạy local (khoảng 10 phút)

Cần: **Node.js ≥ 20** (khuyên 24), **Docker Desktop**, Git. Chạy được trên Windows (PowerShell hoặc Git Bash), macOS, Linux.

```bash
git clone <repo> squash && cd squash
npm install                      # tự chạy prisma generate
cp .env.example .env             # PowerShell: Copy-Item .env.example .env
docker compose up -d             # Postgres 16 ở cổng 5433 (tạo sẵn DB squash + squash_test)
npx prisma migrate dev           # tạo bảng, extension unaccent / pg_trgm, index tìm kiếm
npx prisma db seed               # tài khoản demo + dự án mẫu DEMO
npm run dev                      # http://localhost:3000
```

Đăng nhập bằng **demo@squash.local / demo1234**, hoặc bấm "Đăng ký" để tạo tài khoản mới.

Trước khi dùng thật, đổi `AUTH_SECRET` trong `.env` bằng giá trị ngẫu nhiên: `npx auth secret`. Chế độ production (`npm run build && npm start`) **bắt buộc** việc này. Nếu vẫn để giá trị mẫu, app dừng khi khởi động và báo `AUTH_SECRET` không hợp lệ.

### Lỗi thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| `docker compose up` báo cổng 5433 bận | Đổi `"5433:5432"` trong `docker-compose.yml` sang cổng khác, sửa cổng trong `DATABASE_URL` + `DATABASE_URL_TEST` của `.env` |
| `P1001: Can't reach database server` | Chờ `docker compose ps` báo `healthy` rồi chạy lại |
| `Unknown field ...` sau khi kéo code mới | `npx prisma migrate dev` rồi khởi động lại `npm run dev` |
| Đăng nhập xong bị đẩy về `/login` liên tục | Xoá cookie của localhost (thường do reset DB khi còn phiên cũ) |

## Đăng nhập Google (tuỳ chọn)

Để trống `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` thì nút Google bị ẩn, app vẫn chạy bằng email + mật khẩu.

1. [console.cloud.google.com](https://console.cloud.google.com) → tạo project → **APIs & Services → OAuth consent screen**: External, tên app "Squash", scope `openid email profile`; khi còn ở chế độ Testing thì thêm email người dùng thử.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `http://localhost:3000` (+ domain thật khi deploy)
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google` (+ `https://<domain>/api/auth/callback/google`)
3. Điền Client ID / Secret vào `.env` (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`), khởi động lại `npm run dev`.

Đăng nhập Google bằng email đã có tài khoản mật khẩu → gộp vào cùng tài khoản. Nếu tài khoản mật khẩu đó chưa xác minh email, mật khẩu cũ bị vô hiệu hoá (D32).

## Kết nối GitHub (tuỳ chọn — D59)
Squash dùng một **GitHub App** của riêng bạn: Owner bấm "Kết nối GitHub" trong Cài đặt dự án → GitHub, chọn repo, rồi tạo issue từ bug; đóng / mở lại và bình luận trên GitHub tự về Squash.

1. GitHub → Settings → Developer settings → **GitHub Apps → New GitHub App**.
   - **Homepage URL**: địa chỉ Squash (vd `http://localhost:3000`).
   - **Callback URL**: `<AUTH_URL>/api/github/callback`, tick **Request user authorization (OAuth) during installation**.
   - **Webhook**: bật, URL `<URL công khai>/api/github/webhook`, **Secret** = chuỗi ngẫu nhiên (`openssl rand -hex 32`). Chạy local thì GitHub không gọi được `localhost` → dùng đường hầm, vd `npx smee-client -u https://smee.io/<kênh> -t http://localhost:3000/api/github/webhook` và điền URL smee.
   - **Permissions → Repository**: Issues = Read and write, Contents = Read and write (để app ghi ảnh của bug vào thư mục `.squash/` trong repo rồi chèn vào issue — D63; thiếu quyền này thì issue chỉ ghi tên file ảnh), Metadata = Read-only.
   - **Subscribe to events**: Issues, Issue comment, Repository.
   - **Where can this GitHub App be installed?**: Only on this account (hoặc Any account nếu team dùng nhiều tổ chức).
2. Sau khi tạo: ghi **App ID**, **Client ID**, tạo **Client secret**, tải **private key** (.pem — để ngoài thư mục repo), slug là phần cuối của `https://github.com/apps/<slug>`.
3. Điền vào `.env` (không commit): `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_PRIVATE_KEY_PATH` → khởi động lại `npm run dev`.
4. Trong Squash: Cài đặt dự án → **GitHub** → **Kết nối GitHub** → chọn tài khoản + repo trên GitHub → quay về chọn repo trong danh sách.

## Lệnh hay dùng

```bash
npm run typecheck      # tsc
npm run lint           # eslint
npm run i18n:check     # vi.json và en.json cùng bộ key
npm test               # Vitest: unit + integration (DB squash_test thật)
npx playwright test    # E2E (tự bật dev server nếu chưa chạy)
npm run seed:perf      # 10.000 bug trong dự án PERF để đo tìm kiếm
npm run bench:search   # đo tìm kiếm (yêu cầu p95 < 300ms)
npm run build          # build production
```

## Deploy (VPS + Docker — D9)

Trong `deploy/`: `Dockerfile` (ở gốc repo, Next.js standalone, tự `prisma migrate deploy` khi khởi động), `docker-compose.prod.yml` (app + Postgres 16 + Caddy HTTPS tự động + backup `pg_dump` hằng ngày, giữ 14 bản).

```bash
# trên server (đã có Docker), trong thư mục repo
cd deploy
cp .env.prod.example .env.prod      # điền domain, AUTH_SECRET (npx auth secret), mật khẩu Postgres, Google OAuth
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

- Trỏ DNS của domain về server trước, để Caddy lấy được chứng chỉ HTTPS.
- App sẽ **không khởi động** nếu `AUTH_SECRET` yếu (dưới 32 ký tự) hoặc thiếu `AUTH_URL` (`src/lib/env.ts`).
- Ảnh upload nằm trong volume `uploads`, file backup DB nằm trong `deploy/backups/`.
- Khôi phục: `deploy/scripts/restore.sh <file.dump> <postgres-url>`. Lệnh này xoá dữ liệu của DB đích, nên khôi phục thử vào DB tạm trước.
- Không chạy `npx prisma db seed` trên production: seed tạo tài khoản demo có mật khẩu công khai, và bị chặn trừ khi đặt `SEED_ALLOW_PRODUCTION=1`.

**Thử bộ deploy ngay trên máy** (không cần domain — Caddy chạy HTTP ở http://localhost:8088):

```bash
cd deploy
# tạo .env.staging giống .env.prod.example: SQUASH_DOMAIN=localhost, AUTH_URL=http://localhost:8088, AUTH_SECRET ≥ 32 ký tự, POSTGRES_PASSWORD
docker compose -p squash-staging -f docker-compose.prod.yml -f docker-compose.local-staging.yml --env-file .env.staging up -d --build
```

**Smoke test sau mỗi lần deploy.** Đăng ký trước 1 tài khoản thử trên môi trường đó:

```bash
SMOKE_EMAIL=thu@congty.vn SMOKE_PASSWORD=... npm run smoke -- https://squash.congty.vn
```

Script tạo một dự án tạm, log bug có ảnh, xem ảnh, tìm kiếm, export, kiểm tra người lạ không đọc được ảnh, rồi lưu trữ dự án tạm. Nếu không đặt `SMOKE_*`, script chỉ kiểm phần công khai.

Trước khi dùng thật: chạy UAT theo [docs/UAT.md](docs/UAT.md) trên bản staging.
