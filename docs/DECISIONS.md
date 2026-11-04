# Squash – Quyết định bổ sung

Bổ sung / làm rõ cho `docs/SPEC.md`. **Khi mâu thuẫn, file này thắng SPEC.** Mỗi quyết định có trạng thái:

- `Đã chốt` — làm theo.
- `Mặc định` — AI tự chọn để không bị chặn; người dùng có thể đổi. Làm theo cho đến khi đổi.
- `Mở` — cần người dùng trả lời trước giai đoạn ghi trong cột "Cần trước".

Thêm quyết định mới bằng skill `spec-update`. Đánh số tăng dần, không đánh lại số cũ.

| # | Chủ đề | Quyết định | Trạng thái | Cần trước |
|---|---|---|---|---|
| D1 | Lọc theo đợt import | Thêm cột `Issue.importBatchId String?` + index; Activity IMPORTED vẫn ghi `batchId`. API danh sách nhận thêm query `batch`. | Mặc định | GĐ1 (schema) |
| D2 | Quyền file vừa upload | Thêm `Attachment.projectId` (bắt buộc). `POST /api/uploads` nhận `projectKey` và kiểm tra thành viên. Ảnh `issueId = null` quá 24h bị dọn bởi hàm `cleanupOrphanAttachments()` (gọi khi khởi động + script). | Mặc định | GĐ1 (schema) |
| D3 | File tạm khi import | Model `ImportFile { id, projectId, storageKey, fileName, uploadedBy, createdAt }`; file lưu qua module `storage` dưới tiền tố `imports/`; hết hạn sau 24h, xoá sau khi commit. | Mặc định | GĐ1 (schema) |
| D4 | Lọc / sắp xếp trường tuỳ biến | Dùng `$queryRaw` có tham số cho lọc/sort theo `values->>'key'`; `key` chỉ nhận từ danh sách TemplateField của dự án (whitelist, chống SQL injection). Index GIN `jsonb_path_ops` trên `values`. Sort cột Trạng thái theo `Status.order`. | Mặc định | GĐ4 |
| D5 | Chuẩn hoá tiếng Việt | Một hàm duy nhất `normalizeVi()` ở `lib/search/normalize.ts`: NFD → bỏ dấu kết hợp → `đ/Đ → d` → lowercase → gộp khoảng trắng. Dùng cho cả `searchText` lúc ghi lẫn từ khoá lúc tìm. Không dùng `unaccent()` của Postgres lúc truy vấn (tránh lệch với code); extension vẫn bật theo SPEC. | Đã chốt | GĐ3 |
| D6 | Tìm theo mã bug | Từ khoá khớp `/^([A-Za-z]{2,6})-(\d+)$/` → tra thẳng `project.key + number` (ưu tiên đầu kết quả), sau đó mới tìm trigram. Từ khoá < 3 ký tự dùng `ILIKE '%q%'` (index trigram không giúp, chấp nhận vì đã giới hạn theo dự án thành viên). | Đã chốt | GĐ4 |
| D7 | "Import lại file vừa export ra cùng dữ liệu" | So sánh trên: tiêu đề, trạng thái, người được giao, mọi trường tuỳ biến **trừ IMAGES**. Không so mã bug, người tạo, ngày tạo. Export có cột `ID` và (với IMAGES) cột chứa URL; khi import cột `ID` mặc định "Bỏ qua". | Mặc định | GĐ5 |
| D8 | Ảnh nhúng khi import | Ghi ảnh lên storage **trước** transaction DB; nếu transaction lỗi thì xoá các storageKey vừa ghi (best-effort, log lỗi). | Đã chốt | GĐ5 |
| D9 | Nơi deploy | Chưa chốt. Code giữ trung lập: upload qua `/api/uploads` (chạy được trên VPS/Docker). Nếu chọn Vercel → chuyển upload sang presigned URL R2 và file import sang storage (không dùng đĩa). | **Mở** | GĐ3 |
| D10 | Archive dự án | Dự án archive: chỉ đọc với mọi người, ẩn khỏi danh sách chính, hiện ở mục "Đã lưu trữ"; Owner bỏ lưu trữ được. | Mặc định | GĐ2 |
| D11 | Xoá thành viên đang được giao bug | `assigneeId` của các bug đó → `null`, ghi Activity ASSIGNED (actor = owner thực hiện). | Mặc định | GĐ2 |
| D12 | Nhập template JSON vào dự án đã có trường | Gộp: thêm trường có `key` mới, bỏ qua `key` đã tồn tại (báo lại danh sách bỏ qua); trạng thái gộp theo `name`. | Mặc định | GĐ2 |
| D13 | Tạo dự án từ template dự án khác | Người tạo phải là thành viên (bất kỳ vai trò) của dự án nguồn. Chỉ chép trường + trạng thái, không chép bug. | Mặc định | GĐ2 |
| D14 | Trạng thái mặc định | Luôn đúng 1 `isDefault` mỗi dự án; đặt mặc định mới thì bỏ cái cũ trong cùng transaction. Không xoá được trạng thái mặc định. | Đã chốt | GĐ2 |
| D15 | Email | `trim().toLowerCase()` khi lưu và khi so khớp (User, ProjectInvite). | Đã chốt | GĐ1 |
| D16 | Session Auth.js | Có provider Credentials ⇒ session strategy `jwt` (bắt buộc). Vẫn dùng `@auth/prisma-adapter` để lưu `User`/`Account` cho Google (adapter chạy được với `jwt`), nhưng **không** dùng bảng Session. Xem D22. | Đã chốt | GĐ1 |
| D17 | Dùng chung team hay cá nhân | Theo SPEC: làm đủ phần thành viên (team). | Mặc định | GĐ2 |
| D18 | Phiên bản thư viện | Dùng bản stable mới nhất tại thời điểm cài; ghi phiên bản chính vào PROGRESS.md. Không dùng bản beta/canary trừ khi thư viện chỉ có bản đó cho tính năng cần. | Đã chốt | GĐ1 |
| D19 | Package manager | `npm`. Node ≥ 20 (máy dev hiện có Node 24). | Đã chốt | GĐ1 |
| D20 | Khởi tạo Next.js | Repo đã có `docs/`, `.claude/`, `CLAUDE.md` nên `create-next-app` sẽ từ chối thư mục. Chạy create-next-app vào thư mục tạm rồi chuyển file vào gốc (không ghi đè `CLAUDE.md`, `.gitignore` phải gộp). Dùng `src/` dir + alias `@/*`. | Đã chốt | GĐ1 |
| D21 | Ngôn ngữ giao diện | Song ngữ **Tiếng Việt (mặc định) + English** bằng `next-intl`, **không** đặt locale trên URL (route giữ nguyên như SPEC §5). Locale lấy theo thứ tự: `User.locale` → cookie `NEXT_LOCALE` → header `Accept-Language` → `vi`. Đổi ngôn ngữ ở menu tài khoản và ở trang /login, /register; lưu vào `User.locale` + cookie. Chi tiết: skill `i18n`. | Đã chốt | GĐ1 |
| D22 | Đăng nhập Google | Thêm provider **Google** (Auth.js) bên cạnh email + mật khẩu. `User.passwordHash` thành `String?` (user Google không có mật khẩu); thêm model `Account` của Auth.js. Đăng nhập Google với email đã có tài khoản mật khẩu → **gộp vào cùng User** (`allowDangerousEmailAccountLinking: true`, chấp nhận vì Google đã xác minh email; chỉ gộp khi `email_verified = true`). Tự join `ProjectInvite` chạy trong event `signIn` cho **cả hai** cách đăng nhập. Thiếu `AUTH_GOOGLE_ID/SECRET` trong env → ẩn nút Google (dev/test vẫn chạy). User Google muốn đặt mật khẩu: ngoài phạm vi MVP. | Đã chốt | GĐ1 |
| D23 | Giữ email + mật khẩu | Vẫn giữ đăng ký / đăng nhập bằng email + mật khẩu (SPEC §4.1) song song với Google — cần cho user demo, seed, E2E test (Playwright không đăng nhập Google tự động được) và cho người không dùng Google. Nếu muốn **chỉ** Google: bỏ /register, ẩn form mật khẩu ở production bằng env `AUTH_PASSWORD_ENABLED=false`. | Mặc định | GĐ1 |
| D24 | Nội dung do người dùng nhập không dịch | Chỉ dịch chuỗi giao diện. Tên dự án, label trường, tên option, tên trạng thái, nội dung bug là dữ liệu — hiển thị nguyên văn. Template mẫu (SPEC §7) có nhãn hai thứ tiếng trong JSON (`label: { vi, en }`, option/status tương tự); khi tạo dự án chọn theo ngôn ngữ hiện tại của người tạo, sau đó là dữ liệu bình thường. Template A/B/C giữ nguyên tên gốc như file đang dùng ở bản `vi` (vd A dùng tên tiếng Anh "Steps to reproduce"). | Mặc định | GĐ2 |
| D25 | Lỗi API theo ngôn ngữ | API trả `code` ổn định (vd `VALIDATION`, `FIELD_REQUIRED`) + `message` đã dịch theo locale của request. Client ưu tiên dịch theo `code`, dùng `message` khi không có key. Zod: dùng `z.config({ customError })` / errorMap trả **mã i18n** (`errors.required`, `errors.invalidUrl`…), dịch ở tầng hiển thị — cùng schema chạy được cả client và server. | Đã chốt | GĐ1 |
| D26 | Định dạng theo ngôn ngữ | Ngày: `vi` → `dd/MM/yyyy`, `en` → `MMM d, yyyy`; thời gian tương đối, số qua `next-intl` (`useFormatter`). Lưu trữ không đổi (UTC, DATE `YYYY-MM-DD`). Export Excel: header cột hệ thống (ID, Tiêu đề/Title…) theo ngôn ngữ người export; header trường tuỳ biến = label. Import nhận diện header cột hệ thống ở **cả hai** thứ tiếng. | Đã chốt | GĐ5 |
