# Squash – Tiến độ

Cập nhật bởi skill `phase` sau mỗi phiên. Một ý chỉ được tick `[x]` khi đã **tự kiểm tra thật** (test chạy xanh hoặc kiểm tra trên trình duyệt) — ghi cách kiểm tra ở cột bằng chứng trong nhật ký.

Trạng thái: ⬜ chưa làm · 🟡 đang làm · ✅ xong

## Giai đoạn

### 🟡 GĐ1 — Nền tảng (8/9 — chờ Google OAuth)
- [x] Next.js + TS + Tailwind + shadcn/ui khởi tạo, `npm run dev` chạy
- [x] `docker compose up -d` lên Postgres 16
- [x] Prisma schema đầy đủ (SPEC §3 + D1, D2, D3), migration có `unaccent`, `pg_trgm`, index GIN trigram `searchText`, GIN `values`
- [x] Auth.js: đăng ký, đăng nhập, đăng xuất bằng email + mật khẩu; mọi trang trừ /login, /register yêu cầu đăng nhập
- [ ] Đăng nhập Google (D22): tạo user mới; email trùng user mật khẩu → gộp; invite tự join — _cần người dùng cấu hình Google OAuth, xem skill `auth`_ · **Chưa kiểm được: thiếu AUTH_GOOGLE_ID** (code đã có, nút Google ẩn khi thiếu env)
- [x] Song ngữ vi/en (D21): next-intl, đổi ngôn ngữ ở menu + trang login, `npm run i18n:check` xanh
- [x] Layout sidebar + topbar, dark mode toggle
- [x] Seed 1 user demo
- [x] Vitest + Playwright cài và có 1 test mẫu chạy xanh

### ✅ GĐ2 — Dự án, thành viên, template
- [x] Tạo dự án từ template A thấy đủ 14 trường
- [x] Thêm / sửa / sắp xếp / archive trường được
- [x] User thứ hai được mời thì thấy dự án; user thứ ba không thấy (404)
- [x] Quản lý trạng thái (thêm/sửa/sắp xếp/mặc định, chặn xoá khi còn bug → 409)
- [x] Xuất / nhập template JSON; tạo dự án từ template dự án khác

### ✅ GĐ3 — Log bug + chi tiết
- [x] Log 3 bug liên tiếp có ảnh dán từ clipboard; mã ra OVF-1..3
- [x] Đổi Priority thì lịch sử ghi "Low → High"
- [x] Thiếu trường bắt buộc báo lỗi ở cả client và server
- [x] "Lưu & tạo tiếp" giữ các trường `rememberValue`; Ctrl+Enter lưu
- [x] Comment, sửa tại chỗ, xoá mềm (Owner hoặc người tạo)

### ✅ GĐ4 — Danh sách + tìm kiếm
- [x] Gõ "tran chu" ra bug có "tràn chữ"
- [x] Gõ "OVF-2" ra đúng bug
- [x] Copy URL lọc sang tab khác ra cùng kết quả
- [x] Seed 10.000 bug vẫn tìm dưới 300ms
- [x] Sửa inline, đổi trạng thái hàng loạt, panel chi tiết, Ctrl+K

### 🟡 GĐ5 — Import / Export Excel
- [ ] Import OVFriends (nhiều sheet) và QA Feedback ra đúng số bug, không dòng trống — _đạt với file GIẢ LẬP (tests/fixtures/make-fixtures.ts); **chưa kiểm với file thật** vì docs/fixtures/ chưa có 2 file Excel_
- [x] "Fixed (Đã sửa)" map được vào Fixed — _kiểm trên file giả lập; cần chạy lại với file thật_
- [x] Export mở bằng Excel không lỗi font tiếng Việt
- [x] Import lại file vừa export ra cùng dữ liệu (theo D7)
- [x] Lưu / dùng lại preset map cột

### 🟡 GĐ6 — Hoàn thiện + deploy
- [x] Trạng thái trống, loading, lỗi ở mọi màn hình (cả vi và en)
- [x] Playwright xanh: tạo dự án → log bug → tìm → export
- [x] README: người mới dựng local trong 10 phút
- [ ] Staging deploy + smoke test xanh (skill `release`) — _bộ deploy đã chạy thật trên máy (staging local :8088, smoke 13/13); còn thiếu server VPS + domain + HTTPS thật_
- [x] Backup → khôi phục thử thành công — _pg_dump/pg_restore trên Postgres local, chưa phải server thật_
- [ ] **UAT do người thật** đạt theo `docs/UAT.md` (người dùng ký)
- [ ] Bản deploy production dùng thật được cho 1 dự án

## Phiên bản thư viện chính

| Gói | Phiên bản |
|---|---|
| Node | 24.15.0 |
| next | 16.4.5 (Turbopack, `src/proxy.ts`) |
| react / react-dom | 19.3.0 |
| next-auth | 5.0.0-beta.32 (D30) |
| @auth/prisma-adapter | 2.11.3 |
| prisma / @prisma/client / @prisma/adapter-pg | 7.10.1 (D28) |
| next-intl | 4.14.9 |
| zod | 4.6.7 |
| react-hook-form | 7.91.0 |
| tailwindcss | 4.3.5 · shadcn/ui preset `radix-nova` |
| next-themes | 0.4.6 |
| typescript | 5.9.3 |
| vitest | 5.1.0 |
| @playwright/test | 1.65.0 |
| Postgres | 16-alpine (Docker, cổng host 5433 — D29) |

## Nhật ký phiên

| Ngày | Giai đoạn | Đã làm | Bằng chứng kiểm tra | Còn tồn |
|---|---|---|---|---|
| 2026-11-04 | — | Dựng khung tài liệu, skills, agents, hooks cho AI | — | Thiếu 2 file Excel fixture trong `docs/fixtures/` |
| 2026-11-04 | — | Thêm song ngữ vi/en (D21, D24–D26), đăng nhập Google (D22, D23); skill `i18n`, `auth` | — | Người dùng cần tạo OAuth client Google trước khi kiểm ý Google ở GĐ1 |
| 2026-11-08 | GĐ1 | Khởi tạo Next 16 + shadcn, Docker Postgres 16 (cổng 5433), Prisma 7 schema đủ SPEC §3 + D1–D3 + D22 (migration init + search_indexes), Auth.js v5 (mật khẩu + Google tuỳ chọn, JWT, proxy.ts), next-intl vi/en, layout sidebar/topbar/menu tài khoản (dark mode, ngôn ngữ, đăng xuất), seed demo, Vitest + Playwright. Sửa theo review: index GIN khai báo trong schema (hết drift DROP INDEX), chống dò email qua thời gian bcrypt, vòng lặp redirect khi user bị xoá, matcher proxy, pages.error, lỗi 401 dịch theo locale, toResponse() | typecheck/lint xanh; i18n:check 62 key; Vitest 25/25 (unit 15 + integration 10, Postgres thật); Playwright 4/4 (đăng ký→đăng xuất→đăng nhập, redirect callbackUrl, user bị xoá, locale en); trình duyệt 1366×768: đăng ký sai/đúng, đổi ngôn ngữ, dark mode, đăng xuất, đăng nhập sai/đúng; `prisma migrate diff` rỗng | (1) Google chưa kiểm được: thiếu AUTH_GOOGLE_ID. (2) **Cần người dùng quyết trước GĐ2** (security review): đăng ký mật khẩu không xác minh email ⇒ ai đăng ký đúng email được mời sẽ tự nhận lời mời; và user mật khẩu tạo trước có thể bị gộp với Google của chủ email thật (D22). (3) Chưa có rate limit đăng nhập/đăng ký. (4) GĐ6: kiểm AUTH_SECRET khi production, chặn seed demo ở production. (5) Thư mục tạm D:/tmp-squash do create-next-app để lại — người dùng tự xoá |
| 2026-11-08 | GĐ2 | Field registry + zod động, 4 template mẫu (vi/en — D24), service dự án / thành viên / lời mời (D31 chờ duyệt) / trường / trạng thái / template JSON, D32 sessionVersion; 15 API route theo SPEC §6; UI: trang chủ thẻ dự án, tạo dự án, Template builder (kéo thả dnd-kit, Sheet sửa trường, gộp option, xem trước, xuất/nhập JSON), Trạng thái, Thành viên, Chung (archive) | Vitest 57/57 (unit 33 + integration 24): template A = 14 trường/8 trạng thái, user3 → NOT_FOUND, member → FORBIDDEN, 409 xoá trạng thái còn bug, D11, D12, D13, D31, D32; trình duyệt: tạo OVF từ template A (DB: 14 trường, 8 trạng thái), thêm trường MULTISELECT, kéo thả chuột + bàn phím lưu đúng order; curl: user2 sau khi mời thấy OVF, user2 thêm trường → 403, user3 /p/OVF và /api/projects/OVF → 404 | — |
| 2026-11-08 | GĐ3 | Storage local (D9), upload ảnh (whitelist + magic bytes, 20MB, D2), service issues (counter trong transaction, PATCH ghi Activity từng trường, searchText, xoá mềm, bulk), comments; API issues/comments/uploads/files; UI: form log bug (zod động dùng chung, dán ảnh, Ctrl+Enter, Lưu & tạo tiếp giữ rememberValue), trang chi tiết (sửa tại chỗ, trạng thái/người giao, comment sửa/xoá, lịch sử dịch theo locale) | Vitest 73/73 (+16 integration: OVF-1..3, 20 bug song song không trùng số, thiếu required → ZodError, Low → High, quyền xoá, comment, ảnh khác dự án bị chặn); trình duyệt: log 3 bug liên tiếp mỗi bug dán 1 ảnh PNG qua ClipboardEvent → DB OVF-1..3 mỗi bug 1 Attachment, Screen + Test environment được giữ, form trống báo 7 lỗi client; Ctrl+Enter lưu → /p/OVF/4; đổi Priority → lịch sử "Demo đổi Priority từ Low → High"; curl: thiếu required → 400 kèm fields, file PHP đổi đuôi .png → 415, user3 đọc /api/files → 404 | — |
| 2026-11-08 | GĐ4 | Service danh sách ($queryRaw có tham số, lọc mọi trường theo whitelist key — D4, sort theo Status.order / thứ tự option, phân trang 50), tìm kiếm (normalizeVi + ILIKE trigram từng từ, mã bug đặt đầu — D6, đoạn trích trên văn bản gốc), API GET issues + /api/search; UI: bảng TanStack v9 (ẩn/hiện, thứ tự, kéo độ rộng cột lưu localStorage), bộ lọc trên URL + lối tắt Đang mở / Giao cho tôi / Tôi tạo, sửa inline Trạng thái / Người giao / SELECT (lạc quan, lỗi hoàn tác), chọn nhiều đổi hàng loạt, panel chi tiết ?issue=n, Ctrl+K có tô đậm; seed-perf + bench | Vitest 73/73; bench 10.000 bug (npm run bench:search, 20 truy vấn): toàn cục p50 50ms p95 106ms, trong dự án p50 40ms p95 49ms; trình duyệt: "tran chu" → OVF-1..3, "OVF-2" → đúng OVF-2, URL lọc (f[priority], sort, open) mở tab mới cùng kết quả, sửa inline OVF-1 → Fixed, chọn OVF-2/3 đổi hàng loạt → Closed (DB có Activity), panel mở ?issue=4 và đổi trạng thái trong panel, Ctrl+K "tran chu" có <mark>, "perf-9999" + Enter → /p/PERF/9999 | Dự án PERF (10.000 bug) nằm trong DB dev của demo — xoá được bằng cách archive/xoá dự án nếu không cần |
| 2026-11-08 | GĐ5 | lib/excel read (xlsx + CSV RFC 4180/BOM, ô gộp, richText, hyperlink, công thức, ảnh nhúng theo dòng, đoán dòng tiêu đề) / write (header đậm, freeze, auto-filter, wrap, độ rộng, tô màu SELECT, tách sheet; CSV BOM + CRLF) / suggest (bỏ dấu, ngoặc, 2 thứ tiếng — D26); service import (parse → ImportFile D3, preview 20 dòng + lỗi + map giá trị, commit: ảnh lên storage trước transaction + xoá khi lỗi — D8, issueCounter += N, importBatchId — D1, Activity IMPORTED, comment cho người không khớp, trường / option mới, preset), export cùng bộ lọc danh sách; API import/parse|preview|commit|presets + export; UI wizard 4 bước + menu Export | Vitest 79/79 (+6: gợi ý map cột từ header thật, CSV BOM, import OVFriends giả lập 2 sheet ra 5 bug (header dòng 3, ô gộp, dòng trống bị bỏ, ảnh nhúng → Attachment, link, ngày serial/dd-MM/ISO), QA Feedback giả lập 4 bug với "Fixed (Đã sửa)" → Fixed, "In Progress (Đang sửa)" → In Progress, người không khớp → comment; round-trip D7 export → import ra cùng dữ liệu); trình duyệt: wizard 4 bước với file giả lập → "Đã nhập 5 bug, bỏ qua 0 dòng", link ?batch= ra 5 bug, preset lưu + áp lại được; **Excel thật (COM, Office16)**: xlsx tách 2 sheet, tiếng Việt đúng, header đậm, freeze, filter, màu ô Priority; CSV mở bằng Data → From Text (UTF-8) đúng tiếng Việt | (1) **Chưa kiểm với 2 file Excel thật** — docs/fixtures/ trống; test tự chạy thêm khi có file (describe.skipIf). (2) CSV: Excel mở trực tiếp (double-click) không tách cột trên máy này dù có BOM — là hành vi của Excel với CSV UTF-8; dùng .xlsx hoặc Data → From Text. |
| 2026-11-08 | GĐ6 + review | env validate (src/lib/env.ts, instrumentation), seed chặn production + dự án DEMO, Dockerfile standalone + deploy/docker-compose.prod.yml (app + Postgres + Caddy HTTPS + backup pg_dump 14 bản) + restore.sh, README, E2E luồng chính (vi + en), loading/error cho mọi route, global-error. Sửa theo 3 subagent review: **bảo mật** — ô nhiễm prototype qua query (lib/query.ts), mời tài khoản chưa xác minh bỏ qua D31 (D37), xlsx nhỏ làm treo server (giới hạn + kiểm zip — D36), CSV formula injection, ảnh nhúng không qua magic bytes, JWT sau gộp Google (D32), .gitignore đang bỏ sót src/app/api/uploads, giới hạn body 10MB của proxy; **spec** — mã bug đứng đầu (D34), link Gyazo (D35), "tạo lựa chọn mới" khi import, searchText khi gộp option, ngày D26 (D38), export theo giờ VN, trống trang chủ có nút import, lối vào bỏ lưu trữ, script cleanup, mp4 chặt hơn; **QA** — xoá giá trị tại chỗ, trường Số trống chặn tạo bug, chọn nhiều nhanh mất lựa chọn (chi tiết + bộ lọc), sheetField ghi đè cột đã map, số đếm gộp tính bug đã xoá, số nhiều tiếng Anh, Ctrl+K giữ từ khoá cũ, ô đổi trạng thái hàng loạt trống, trang ngoài phạm vi, Ctrl+Enter khi sửa comment, nhãn Close | typecheck/lint xanh (1 cảnh báo thông tin react-hook-form); i18n 411 key; Vitest 90/90; Playwright 6/6; build production OK; **backup → restore thật**: pg_dump → pg_restore vào DB tạm khớp 10.012 bug / 4 dự án / 3 migration / index trigram, app chạy trên DB khôi phục đăng nhập + tìm kiếm được; **README thử trên bản sao sạch**: npm install → docker → migrate → seed khoảng 2 phút, dev + production chạy (phát hiện + ghi rõ yêu cầu AUTH_SECRET mạnh cho production); trình duyệt kiểm lại 3 lỗi nặng của QA đã hết; upload 15MB qua proxy OK; Excel thật (COM) mở xlsx đúng tiếng Việt | Xem mục "Còn tồn" bên dưới |
| 2026-11-08 | GĐ6 (tiếp) | Rate limit đăng nhập / đăng ký (D39); log bug dạng modal; kéo thả đổi thứ tự cột; sort USER / MULTISELECT; import: tạo trạng thái mới, dòng tiêu đề từng sheet, cảnh báo tự điều chỉnh; HTTP 404 thật cho bug đã xoá; bảng không chớp bố cục khi tải lại; build hết cảnh báo trace cả project (outputFileTracingExcludes + turbopackIgnore) | typecheck 0 lỗi, lint 0 lỗi (1 cảnh báo thông tin react-hook-form); i18n 416 key; Vitest 97/97 (+ rate limit, sort USER/MULTISELECT, cảnh báo import, trạng thái mới + header từng sheet); Playwright 7/7 (+ modal log bug); build production không cảnh báo; curl: 11 lần sai mật khẩu → lần 11 `code=rate_limited`, đúng mật khẩu khi đang bị chặn vẫn chặn, IP khác đăng nhập được; trình duyệt: thông báo "Bạn đã thử quá nhiều lần…" ở login + lần đăng ký thứ 6; kéo cột assignee lên trước status → giữ sau reload, cột Tiêu đề không kéo được; /p/QWA/2 (đã xoá) và /p/OVF/99999 → 404; upload 15MB + đọc lại OK sau khi đổi đường dẫn storage | Xem "Còn tồn" |
| 2026-11-08 | GĐ6 (staging local) | Chạy thử bộ deploy production thật trên máy: build image Docker + docker-compose.prod.yml (app + Postgres + Caddy + backup) chồng file deploy/docker-compose.local-staging.yml (Caddy HTTP :8088). **Phát hiện + sửa lỗi chặn deploy**: container app lặp khởi động lại vì Prisma CLI thiếu phụ thuộc (D41). Thêm `npm run smoke` (scripts/smoke.mjs) dùng được cho mọi URL; restore.sh không in mật khẩu ra log | Image build OK (653MB); khởi động tự chạy 3 migration "All migrations have been successfully applied"; Caddy thêm header nosniff / X-Frame-Options / Referrer-Policy; **smoke 13/13 ĐẠT** (login 200, API chưa đăng nhập 401, KHÔNG có tài khoản demo, tạo dự án, upload + xem ảnh từ volume, tìm "tran chu", export xlsx, người chưa đăng nhập đọc ảnh 401, lưu trữ dự án tạm); trình duyệt trên :8088: đăng ký → tạo dự án → log bug dán ảnh qua modal → tìm → export, 0 lỗi console; người lạ đăng nhập: /p/SMK, API, file → 404; down/up lại stack: dữ liệu + ảnh còn nguyên; container backup tự tạo dump; restore.sh khôi phục dump thật vào DB tạm khớp dữ liệu + index trigram | Chưa phải server thật: HTTPS / domain / Google OAuth chỉ kiểm được khi có VPS |
| 2026-11-08 | GĐ6 (QA thăm dò) | QA trên trình duyệt (vi/en, sáng/tối, 1366×768, 3 user) các phần E2E chưa phủ: cài đặt dự án, phân quyền, danh sách, chi tiết, import, Ctrl+K. Sửa 10 bug: Ctrl+Enter 2 lần tạo 2 bug / 2 comment; Member vào trang cài đặt chỉ Owner nhận 404 giả mã 200 → route group `settings/(owner)` kiểm quyền ngoài Suspense (như D40); đoạn trích Ctrl+K lộ ID user/file → dựng qua registry; hydration lỗi ở link mời; lịch sử trường ảnh "(trống) → (trống)" → số file; ngày trong lịch sử theo locale (D26); nhãn bộ lọc DATE; option trùng tên bị nuốt im lặng; ô tên trạng thái để trống không khôi phục; số nhiều tiếng Anh; thanh cuộn thừa ở tab cài đặt. Form tạo dự án: bỏ `form.watch`/ref đọc khi render (React Compiler), Select dự án nguồn controlled + xoá lỗi khi chọn | typecheck, eslint 0 cảnh báo, i18n 420 key, Vitest 97/97, Playwright 7/7 (chạy 3 lần), kiểm lại từng bug trên trình duyệt; tạo dự án từ dự án khác chép đủ trường (bỏ trường đã lưu trữ) + trạng thái, không chép bug | Chưa quyết: gỡ thành viên chỉ bỏ người xử lý, trường USER tuỳ biến vẫn giữ ID (D11 chưa nói). Chưa thử: kéo thả file thật, đổi độ rộng cột, mobile, giới hạn xlsx D36 trên UI |
| 2026-12-11 | Sau GĐ6 (D47) | Tích hợp GitHub Issues theo dự án (người dùng duyệt mở rộng phạm vi): migration `github_integration` (Project.githubRepo/githubTokenEnc/githubTokenLast4, Issue.githubIssueNumber/githubIssueUrl); token Fine-grained PAT mã hoá AES-256-GCM bằng `GITHUB_TOKEN_KEY`, không trả về client; tab Cài đặt → GitHub (chỉ Owner, gọi thử GitHub trước khi lưu, gỡ kết nối); ô "Tạo issue GitHub" ở form log bug (mặc định tick), nút tạo issue + link ở chi tiết bug; đồng bộ một chiều trạng thái DONE ↔ close/reopen (cả đổi hàng loạt), lỗi GitHub không chặn lưu bug / đổi trạng thái (Activity GITHUB_SYNC_FAILED) | typecheck/lint xanh; i18n 477 key; Vitest 118/118 (+6 unit: mã hoá, chuẩn hoá repo, nội dung issue; +10 integration với GitHub giả lập: nối/sai token/thiếu khoá, Member 403, người ngoài 404, tạo issue + ALREADY_LINKED, close/reopen/bulk, lỗi đồng bộ vẫn đổi trạng thái). Cũng kiểm Google OAuth: nút hiện, chuyển đúng accounts.google.com, đăng nhập xong tạo user + Account google | (1) **Chưa kiểm GitHub trên trình duyệt với repo/token thật.** (2) Google: sau đăng nhập phiên bị mất (chưa rõ do đóng cửa sổ hay lỗi) — chưa kiểm gộp tài khoản / invite tự join |
| 2026-12-11 | B1 (D48) | Cảnh báo bug trùng khi log: `findSimilarIssues` (services/search) so tiêu đề mới đã normalizeVi với `lower(unaccent(title))` bằng pg_trgm `word_similarity` ≥ 0.6, cùng dự án, kể cả bug đã đóng, bỏ bug đã xoá, tối đa 5; API `GET /api/projects/[key]/issues/similar?title=`; component `SimilarIssues` (debounce 400ms, link tab mới, chỉ cảnh báo) ở trang /new và modal; bench có thêm số đo bug trùng | typecheck/lint xanh; i18n 479 key; Vitest 124/124 (+6 integration với bộ tiêu đề mẫu: có dấu / không dấu / đảo từ, khác hẳn, bug đã đóng + đã xoá, khác dự án, tối đa 5, người ngoài 404, chuỗi SQL độc hại); Playwright 8/8 (+1: trang /new + modal, khác hẳn → ẩn, vẫn lưu được); `npm run bench:search` 10.000 bug: bug trùng p95 225ms (lần đầu so cả searchText p95 514ms → đổi sang chỉ tiêu đề); build OK; trình duyệt 1366×768 sáng + tối có ảnh chụp | — |
| 2026-12-12 | B4 (D49) | Chú thích ảnh: `lib/annotate/shapes.ts` (mô hình hình vẽ theo toạ độ ảnh, lịch sử hoàn tác, cắt lồng nhau, pixel hoá — thuần) + `render.ts` (canvas, xuất PNG / JPEG nếu > 20MB) + `ImageAnnotator` (cắt, khoanh, khung, mũi tên, chữ, bút, che mờ; 5 màu, 3 nét theo cỡ ảnh; Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y; Enter áp dụng cắt) mở từ nút bút chì trên thumbnail ở form log bug + trang chi tiết; lưu = upload ảnh mới → thay id cũ; `DELETE /api/uploads/[id]` xoá ảnh gốc chưa gắn bug; `updateIssue` xoá file của bug không còn trong trường IMAGES (cả khi gỡ bằng X — trước đây file gỡ ra nằm lại) | typecheck/lint 0 cảnh báo; i18n 512 key; Vitest 138/138 (+9 unit: lịch sử, cắt lồng nhau dịch toạ độ, giới hạn vùng, bấm nhầm, cỡ nét / ô mờ theo ảnh, mũi tên, pixel hoá; +5 integration: xoá ảnh chưa gắn chỉ người tải lên, đã gắn / người khác không xoá, người ngoài 404, thay ảnh xoá file gốc khỏi DB + storage giữ thứ tự, gỡ ảnh xoá file, không đụng bug khác); Playwright 9/9 (+1 luồng trọn: cắt → che mờ (kiểm pixel) → khoanh → mũi tên → chữ → hoàn tác / làm lại → lưu → ảnh mới 1120×620, ảnh gốc 404 → lưu bug → chú thích tiếp ở chi tiết → ảnh trước 404); build OK; trình duyệt sáng + tối có ảnh chụp. Lỗi tìm ra khi test: công cụ Chữ — click làm canvas lấy focus nên ô nhập chữ biến mất ngay → chặn mousedown mặc định + chỉ chốt chữ khi có nội dung | — |
| 2026-12-12 | B5 (D50) | Tri thức dự án: migration `knowledge_posts` (Post / PostComment / PostRead, enum PostType, GIN trigram searchText, `Attachment.postId`); `services/posts.ts` (danh sách ghim trước + chưa đọc, chi tiết đánh dấu đã đọc, tạo / sửa (tác giả hoặc Owner, sửa → chưa đọc lại) / xoá mềm / ghim (Owner), bình luận, tìm không dấu, Ctrl+K); API `/api/projects/[key]/posts/**`; markdown tối giản tự dựng React (`lib/markdown/parse.ts`, chỉ link http(s), mã bug của chính dự án); trang `/p/[key]/knowledge` (+ new / [id] / edit), mục Tri thức ở sidebar có số chưa đọc, bài ghim (≤ 3) ở đầu danh sách bug; ảnh dùng lại ImagesInput (dán / kéo thả / chú thích D49); ảnh của bài không bị bug lấy và không bị dọn như ảnh mồ côi | typecheck/lint 0; i18n 555 key; Vitest 151/151 (+5 unit markdown: định dạng, * / _ lẻ, chặn javascript:, mã bug khác dự án; +8 integration: chưa đọc / đọc, sửa → chưa đọc lại, ghim không, 403 sửa / xoá / ghim, Owner sửa / xoá, người ngoài 404 mọi thao tác + không thấy trong Ctrl+K, ghim lên đầu + tối đa 3, lọc loại + "thiet ke" → "thiết kế", bình luận quyền, dự án lưu trữ 409, ảnh dự án khác / gỡ ảnh); Playwright 10/10 (+1 luồng 2 người: Member đăng bài Đã chốt có link bug + ảnh → Owner thấy số chưa đọc → mở → hết → ghim → hiện ở danh sách bug → bình luận → tìm không dấu trong trang + Ctrl+K → Member ghim qua API = 403; kiểm EN không thiếu key ở /knowledge); build OK; trình duyệt sáng + tối có ảnh chụp. Sửa thêm: E2E D49 chờ DELETE ảnh gốc chạy nền bằng poll (trước đây thỉnh thoảng đỏ) | — |
| 2026-12-12 | B2 (D51) | Import Word: `lib/docx/read.ts` (jszip + phân tích document.xml: đoạn / bảng lồng nhau / danh sách Word / ảnh theo r:embed) → một sheet "Word" đưa vào wizard import sẵn có (parse / preview / commit không đổi API); wizard nhận .docx + gợi ý định dạng; chế độ giữ nguyên cột: dùng lại trường ẢNH trùng tên, tự tạo trường ẢNH cho cột Evidence khi dự án chưa có; file mẫu tự tạo `tests/fixtures/docx.ts` (ovstem C1: lời mở đầu + logo, 3 bug, heading "Bug N:", "- Field: value", danh sách Word không gạch, bước nhiều dòng "1." / "Bước 2:", "Lưu ý:" trong giá trị, 3 ảnh) | typecheck/lint 0; i18n 556 key; Vitest +6 unit (nhãn trường, file mẫu → đúng 3 bug / 12 cột / ảnh theo bug / bỏ mở đầu + logo, ranh giới bằng trường lặp, bảng 2 cột, ký tự XML, giới hạn ảnh / file không phải docx) +5 integration (template C: 3 bug đúng Severity / Round / URL / ngày / bước nhiều dòng, ảnh 1-2-0, searchText; import lại → batch riêng, không thêm trường; giữ nguyên cột không tạo "Evidence" trùng; template Trống tạo trường + ảnh; Member 403 / người ngoài 404 / file giả / rỗng / zip thiếu document.xml / ảnh sai magic bytes bị bỏ); Playwright +1 (tải .docx lên wizard → Import 3 bug → chi tiết có ảnh 1 / 2 → tìm "anh dai dien meo"); đo .docx 30MB / 150 ảnh đọc 0,6s, RAM +7MB | Chưa có file ovstem thật — khi có, bỏ vào `docs/fixtures/` + số bug kỳ vọng để đối chiếu |
| 2026-12-12 | UI nhiều dự án | Người dùng hỏi "5 dự án trở lên có khó nhìn không": thử 12 dự án (tên dài) ở 1366×768 + 390px → lỗi thật: sidebar tràn đè lên nội dung (mã dự án, dấu +), danh sách dài đẩy menu dự án hiện tại khuất, thẻ trang chủ cắt tên. Sửa: sidebar `min-w-0` + cắt "…" + tooltip, danh sách dự án cuộn riêng (~8 dòng) và tự cuộn tới dự án đang mở, sidebar dính khi cuộn trang, menu mobile cuộn được, thẻ trang chủ tên 2 dòng | typecheck/lint 0; Vitest 162/162; Playwright 11/11; build OK; ảnh chụp sáng / tối / mobile | — |

## Kế hoạch tiếp theo (backlog — người dùng ghi 2026-12-11)

Các tính năng ngoài phạm vi MVP người dùng gom lại để lên plan. **Người dùng duyệt 2026-12-11: làm B1, B4, B5, B2 tối nay (B3 chờ token GitHub — sáng 12/12)**, mỗi mục test pass hết mới sang mục sau. Trước khi code mỗi mục: hỏi các câu "Cần chốt", ghi quyết định mới vào DECISIONS.md (skill `spec-update`), rồi làm theo skill `feature`. Thứ tự đề xuất: B1 → B4 → B5 → B2 → B3 (B3 phải chờ deploy).

**Yêu cầu chung của người dùng (2026-12-11): mỗi lần làm xong phải là ứng dụng hoàn chỉnh, chạy được ngay** — không để tính năng dở dang. Một mục chỉ coi là xong khi:
1. `npm run typecheck && npm run lint && npm run i18n:check && npm test` xanh, `npm run build` thành công.
2. Chạy app thật (`npm run dev` hoặc bản build) và **dùng trọn luồng trên trình duyệt** (vi + en, sáng + tối) — có chụp màn hình làm bằng chứng.
3. Migration áp được trên DB sạch (`npx prisma migrate deploy`), biến môi trường mới có trong `.env.example` + `deploy/.env.prod.example` + README.
4. Không làm hỏng luồng cũ: Playwright E2E luồng chính vẫn xanh.
Nếu một mục làm không trọn trong phiên → không merge nửa vời: hoặc hoàn thành, hoặc để lại nhánh riêng và ghi rõ còn thiếu gì.

### ✅ B1. Cảnh báo bug trùng khi log (xong 2026-12-11, D48)
- **Vì sao:** SPEC §1 nêu "Bug ID trùng"; rẻ vì dùng lại tìm kiếm trigram + `searchText` sẵn có (`services/search.ts`).
- **Phạm vi dự kiến:** khi gõ tiêu đề ở form log bug (trang + modal), debounce ~400ms, gọi API tìm bug **cùng dự án** có tiêu đề gần giống (pg_trgm `similarity` trên tiêu đề đã `normalizeVi`, ngưỡng ~0.3, tối đa 5, bỏ bug đã xoá). Hiện khung "Có thể trùng với: OVF-12 · Tràn chữ… (Đang mở)" bấm mở tab mới. Chỉ cảnh báo, **không chặn** lưu.
- **Xong khi:** gõ "tran chu nut dang ky" ra OVF có "Tràn chữ ở nút Đăng ký"; tiêu đề khác hẳn không ra gì; người ngoài dự án gọi API → 404; nhanh < 300ms với dự án PERF 10.000 bug; vi/en, dark mode.
- **Cần chốt:** có tìm cả bug đã đóng (DONE) không — đề xuất có, ghi rõ trạng thái; ngưỡng giống nhau.

### ✅ B2. Import Word (ovstem C1–C3) (xong 2026-12-12, D51 — chờ file .docx thật của người dùng để đối chiếu)
- **Chỉ làm nếu:** file ovstem vẫn còn dùng, hoặc cần chuyển dữ liệu cũ sang Squash.
- **Phạm vi dự kiến:** đọc .docx dạng "- Field: value" (mỗi bug một khối), tách ảnh nhúng → Attachment. Đưa vào **wizard import sẵn có** (bước map cột / map giá trị / preview / commit) thay vì làm luồng mới — mỗi "Field" coi như một cột. Cần thư viện đọc docx (tra context7 trước khi chọn, vd mammoth hoặc giải nén XML trực tiếp) + giới hạn kích thước như D36 (file thật nặng 22–40MB).
- **Xong khi:** import file ovstem thật ra đúng số bug, đủ ảnh, không dòng trống; import lại không tạo trùng ngoài ý muốn.
- **Cần chốt:** người dùng đưa **file .docx mẫu thật** vào `docs/fixtures/` (cùng số bug kỳ vọng); cách nhận biết ranh giới giữa hai bug trong file.

### B3. Đồng bộ GitHub hai chiều (webhook) — nối tiếp D47
- **Chỉ làm nếu:** dev làm việc hằng ngày trên GitHub Issues. **Làm sau khi deploy** (GitHub cần gọi được vào URL công khai của server).
- **Vì sao:** D47 chỉ đồng bộ Squash → GitHub; dev đóng issue trên GitHub thì bug trong Squash vẫn "Đang mở", tester không biết để kiểm lại.
- **Phạm vi dự kiến:** endpoint `POST /api/github/webhook` (không cần session, xác thực bằng chữ ký `X-Hub-Signature-256` với secret riêng từng dự án, lưu mã hoá như token); sự kiện `issues.closed` → chuyển bug sang trạng thái DONE mặc định của dự án, `issues.reopened` → trạng thái mở mặc định; ghi Activity "GitHub: … đã đóng issue". Chống vòng lặp: thay đổi đến từ webhook **không** gọi lại `syncGithubStatus`. Tab Cài đặt → GitHub hiện URL webhook + secret để Owner dán vào repo.
- **Xong khi:** đóng / mở lại issue trên GitHub thật → bug đổi trạng thái trong vài giây; chữ ký sai → 401, không đổi gì; issue không gắn bug nào → bỏ qua; không lặp vô hạn.
- **Cần chốt:** đóng issue thì chuyển sang trạng thái nào (Fixed hay Closed — mỗi dự án tự chọn?); có đồng bộ comment không (đề xuất không).

### ✅ B4. Chú thích ảnh: cắt, khoanh, mũi tên, chữ, bút, che mờ (xong 2026-12-12, D49)
- **Vì sao:** ảnh chụp màn hình là bằng chứng chính của bug; hiện tester phải sửa ảnh bằng công cụ khác rồi mới dán vào. Khoanh ngay trong Squash nhanh hơn, dev nhìn là thấy chỗ lỗi.
- **Phạm vi dự kiến:** dán / tải ảnh xong (form log bug và trang chi tiết) có nút "Chú thích" mở trình sửa ngay trong trình duyệt: khoanh **elip / hình chữ nhật**, **mũi tên**, **chữ**, bút vẽ tự do, **cắt ảnh (crop)** — kéo khung chọn vùng giữ lại, có nút áp dụng / huỷ, cắt xong vẫn vẽ tiếp được (người dùng chốt 2026-12-11: cần crop), chọn màu (mặc định đỏ) + độ dày, hoàn tác / làm lại, xoá hình. Lưu = xuất PNG rồi tải lên bằng API upload sẵn có (kiểm magic bytes, giới hạn 20MB như D2), thay ảnh trong trường. Vẽ bằng canvas thuần, không thêm thư viện nếu làm được (tra context7 trước khi quyết). Dùng được bằng chuột + cảm ứng; phím tắt Ctrl+Z.
- **Xong khi:** dán ảnh → cắt bỏ phần thừa → khoanh 2 chỗ + 1 mũi tên + chữ → lưu → bug hiện ảnh đã khoanh (cả trong export Excel); hoàn tác hoạt động; ảnh lớn (4K) không lag / không vượt giới hạn; vi/en, dark mode; người ngoài dự án không đọc được ảnh (như cũ).
- **Đã chốt (người dùng 2026-12-11):** lưu xong **thay hẳn ảnh gốc** (không giữ bản gốc); **không** sửa lại chú thích sau khi lưu — mở lại chỉ vẽ tiếp lên ảnh đã lưu; **có** crop. **Có** che mờ (người dùng xác nhận 2026-12-12).

### ✅ B5. Tri thức dự án (xong 2026-12-12, D50) — bảng tin Thông báo / Đã chốt / Hỏi đáp QA (người dùng đề xuất 2026-12-11)
- **Vì sao:** những gì team đã thống nhất (quy ước UI, môi trường test, câu trả lời QA hay gặp) đang nằm rải rác trong chat / trí nhớ từng người — đúng vấn đề "log rải rác" của SPEC §1. Mỗi dự án cần một chỗ chung để cả team cùng nắm.
- **Đã chốt (người dùng 2026-12-11):**
  - Dạng **bảng tin có phân loại**: mới nhất ở trên; mỗi bài gắn 1 loại **Thông báo / Đã chốt / Hỏi đáp**; lọc theo loại; **ghim** bài quan trọng lên đầu.
  - **Mọi thành viên** viết bài; chỉ **người viết hoặc Owner** sửa / xoá; **ghim chỉ Owner**.
  - **Có bình luận** dưới bài (dùng lại kiểu comment của bug: sửa, xoá mềm).
  - Báo bài mới bằng **chấm "chưa đọc" trong app** (số bài chưa đọc ở tab, nhãn MỚI, bài ghim hiện ở trang dự án) — **không** email.
- **Phạm vi dự kiến:** route `/p/[key]/knowledge` + tab ở thanh dự án; model mới `Post` (projectId, type, title, body, pinnedAt, authorId, deletedAt, searchText) + `PostComment` + `PostRead` (userId, postId, readAt) — skill `db-change`; nội dung markdown đơn giản (đậm, nghiêng, danh sách, link, `OVF-12` tự thành link tới bug), dán ảnh như form bug (dùng lại upload sẵn có); tìm kiếm có dấu / không dấu qua `normalizeVi` + trigram như bug (B1 dùng chung cách làm); Ctrl+K tìm cả bài viết. Dự án lưu trữ → chỉ đọc. Không phải thành viên → 404 (mọi API).
- **Xong khi:** Member viết bài "Đã chốt: nút Đăng ký theo design v2" có nhắc OVF-12 (thành link) + ảnh → thành viên khác thấy số chưa đọc ở tab, mở ra thì hết; Owner ghim → bài lên đầu và hiện ở trang dự án; Member khác không sửa / xoá / ghim được bài của người khác (403); người ngoài → 404; bình luận + sửa + xoá được; tìm "thiet ke" ra bài có "thiết kế"; vi/en, sáng/tối, loading / trống / lỗi; build + E2E xanh.
- **Cần chốt:** không còn — làm được ngay. (Tuỳ chọn sau: gửi email khi có bài Thông báo / Đã chốt — gộp với mục email mời / giao bug nếu làm.)

## Còn tồn (cần người dùng)

1. **Deploy staging / production**: cần VPS + domain + điền deploy/.env.prod (AUTH_SECRET, mật khẩu Postgres, Google OAuth). File deploy đã sẵn — README mục Deploy.
2. **UAT** theo docs/UAT.md do người thật, ký "Đạt" — AI không tự điền.
3. **2 file Excel thật** vào docs/fixtures/ + ghi số bug kỳ vọng ở README trong đó → test excel.test.ts tự chạy thêm. Hiện chỉ kiểm bằng file giả lập.
4. **Google OAuth**: tạo client (README) → kiểm đăng nhập Google, gộp tài khoản (D22/D32).
5. Duyệt các quyết định `Mặc định` mới: D27–D30, D33–D36, D38–D41.
6. Dữ liệu thử trong DB dev: dự án PERF (10.000 bug), IMP, QWA, QWA1, QB, QC, QE, user qa+…@squash.local và rl-…@example.com — archive / xoá nếu không cần. Thêm: dự án QAT, DUPT, CFQ và user qa-a/b/c-mw7ls72d@test.local (từ phiên QA).
7. Thư mục tạm cần tự xoá: D:/tmp-squash và D:/workspace/squash-readme-test-tmp.
8. ~~Gỡ thành viên & trường USER tuỳ biến~~ — đã chốt cách 3 (D42).
