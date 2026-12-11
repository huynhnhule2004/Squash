---
name: dev-env
description: Dựng và chạy môi trường local của Squash trên Windows — Docker Compose Postgres 16, .env, Prisma migrate/seed, Next dev server chạy nền, dọn cổng, xử lý lỗi thường gặp. Dùng khi cần chạy app để kiểm tra, khi DB/dev server lỗi, hoặc khi dựng GĐ1.
---

# Môi trường local

## Lần đầu (GĐ1 tạo các file này)
`docker-compose.yml`:
```yaml
services:
  db:
    image: postgres:16-alpine
    environment: { POSTGRES_USER: squash, POSTGRES_PASSWORD: squash, POSTGRES_DB: squash }
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data, ./docker/initdb:/docker-entrypoint-initdb.d]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U squash"], interval: 2s, retries: 30 }
volumes: { pgdata: {} }
```
`docker/initdb/01-test-db.sql`: `CREATE DATABASE squash_test;`

`.env.example` (commit) → copy thành `.env`:
```
DATABASE_URL="postgresql://squash:squash@localhost:5432/squash"
DATABASE_URL_TEST="postgresql://squash:squash@localhost:5432/squash_test"
AUTH_SECRET="dev-secret-change-me"
AUTH_TRUST_HOST=true
AUTH_URL="http://localhost:3000"
AUTH_GOOGLE_ID=""          # để trống → ẩn nút Google (xem skill auth)
AUTH_GOOGLE_SECRET=""
AUTH_PASSWORD_ENABLED=true
STORAGE_DRIVER=local
UPLOAD_DIR=./uploads
```

## Khởi động
```bash
docker compose up -d
docker compose ps                 # db phải "healthy"
npx prisma migrate dev
npx prisma db seed
```
Dev server: chạy bằng Bash với `run_in_background: true` (`npm run dev`), không chạy foreground (sẽ treo). Chờ sẵn sàng bằng Monitor/until-loop kiểm tra `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/login` = 200.

## Lỗi build / runtime
Khi dev server đang chạy, dùng MCP `next-devtools` để đọc lỗi biên dịch, lỗi runtime, danh sách route — nhanh và đủ hơn đọc log.

## Kiểm tra trên trình duyệt
Dùng MCP `squash-browser` (Playwright: `mcp__squash-browser__browser_*`; nếu không có thì `mcp__playwright__browser_*`): navigate `http://localhost:3000`, đăng nhập `demo@squash.local` / `demo1234`, snapshot để đọc DOM, screenshot khi cần xem bố cục. Đóng trình duyệt khi xong.

## Lỗi thường gặp
| Triệu chứng | Xử lý |
|---|---|
| `docker` không chạy | Báo người dùng mở Docker Desktop — không tự cài. |
| Cổng 5432 bận | Có Postgres khác trên máy: đổi map `"5433:5432"` + sửa `.env`, ghi vào PROGRESS. |
| Cổng 3000 bận | Dev server cũ còn chạy: tìm PID (`netstat -ano \| findstr :3000`) và hỏi trước khi kill nếu không phải do phiên này mở. |
| `P1001` không kết nối DB | `docker compose ps`, đợi healthy. |
| Prisma client cũ | `npx prisma generate`, khởi động lại dev server. |
| Migration lệch (drift) | **Không** reset DB tự ý. Đọc `npx prisma migrate status`, báo người dùng nếu cần reset. |
| `EPERM` khi generate trên Windows | Dev server đang khoá file query engine → dừng dev server, generate, chạy lại. |

## Dọn
Cuối phiên: dừng dev server mà phiên đã mở. Không `docker compose down -v` (xoá dữ liệu) trừ khi người dùng yêu cầu.
