# Squash

Web app log bug theo dự án với template tuỳ biến. Dự án được code **toàn bộ bằng AI**: mọi phiên phải tự đọc tài liệu, tự kiểm tra, tự ghi lại tiến độ.

## Đọc trước khi làm (theo thứ tự ưu tiên khi mâu thuẫn)
1. `docs/DECISIONS.md` — quyết định bổ sung, **thắng SPEC**.
2. `docs/SPEC.md` — đặc tả MVP.
3. `docs/ARCHITECTURE.md` — cấu trúc thư mục, lớp, field registry.
4. `docs/PROGRESS.md` — đang ở giai đoạn nào, còn tồn gì.

## Skills — dùng đúng skill cho đúng việc
| Việc | Skill |
|---|---|
| Làm một giai đoạn trong SPEC §8 | `phase` (điều phối, gọi các skill dưới) |
| Một tính năng xuyên lớp (DB → service → API → UI → test) | `feature` |
| Đổi Prisma schema / migration / seed | `db-change` |
| Thêm Route Handler `/api/*` | `api-endpoint` |
| Thêm / sửa kiểu trường (FieldType) | `field-type` |
| Làm màn hình / component UI | `ui-screen` |
| Tìm kiếm tiếng Việt, searchText | `search-vi` |
| Import / Export Excel | `excel-io` |
| Viết test | `testing` |
| Chuỗi giao diện, dịch vi/en, định dạng ngày/số | `i18n` |
| Đăng nhập Google / mật khẩu, session, invite | `auth` |
| Chạy app local (Docker, migrate, dev server) | `dev-env` |
| Kiểm tra "Xong khi" + bằng chứng | `verify` |
| SPEC thiếu / mâu thuẫn / người dùng trả lời câu hỏi | `spec-update` |
| Commit | `commit` |

Subagents: `spec-reviewer` (đối chiếu SPEC), `security-reviewer` (quyền, input, upload), `qa-tester` (chạy luồng trên trình duyệt).

## Luật cứng
- Logic nghiệp vụ chỉ nằm trong `src/lib/services/*`; route handler / server action chỉ parse input + gọi service.
- Mọi input validate bằng zod; kiểm tra quyền thành viên ở server cho **mọi** request; không phải thành viên → **404**.
- Custom field nằm trong `Issue.values` (JSONB) theo `field.key`; không thêm cột DB cho từng trường. Xử lý theo kiểu trường chỉ qua `src/lib/fields/registry.ts`.
- Cập nhật `Issue.searchText` (qua `normalizeVi()`) mỗi khi tạo / sửa bug.
- Giao diện song ngữ **vi (mặc định) / en** qua `next-intl`: không viết chuỗi hiển thị thẳng trong code, mọi key có ở cả `messages/vi.json` và `messages/en.json` (skill `i18n`). Dữ liệu người dùng nhập không dịch.
- Đăng nhập: Google + email/mật khẩu (Auth.js, session JWT) — skill `auth`.
- Có dark mode. Không thêm tính năng ngoài phạm vi SPEC §1 + DECISIONS.
- Không sửa migration đã commit, không sửa `docs/fixtures/*`, không `prisma db push` (hook chặn).
- Không được báo "xong" khi chưa chạy kiểm tra thật. Ghi rõ ý nào chưa đạt.
- Gặp điểm SPEC chưa nói: nếu nhỏ, tự chọn mặc định hợp lý và ghi vào DECISIONS.md (`Mặc định`); nếu ảnh hưởng lớn/khó đảo ngược, hỏi người dùng.

## Lệnh
```bash
docker compose up -d          # Postgres 16
npm run dev                   # http://localhost:3000
npx prisma migrate dev        # tạo/áp migration
npx prisma db seed            # user demo: demo@squash.local / demo1234
npm run i18n:check            # vi.json và en.json cùng bộ key
npm run typecheck             # tsc --noEmit
npm run lint
npm test                      # Vitest
npx playwright test           # E2E
```

## Môi trường
Windows 11, Node 24, PowerShell + Git Bash. Dùng đường dẫn `/`, script npm phải chạy được trên cả hai shell (dùng `cross-env` nếu cần biến môi trường).
