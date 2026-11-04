# Squash – Đặc tả MVP

Nov 4, 2026 · @nhunhu

## 1. Tổng quan

Squash là web app để log bug theo từng dự án, mỗi dự án tự định nghĩa template trường của mình, thay cho việc log rải rác trong Google Sheets / Docs. MVP tập trung vào 4 việc: tạo template, log bug, tìm lại bug nhanh, import/export Excel.

**Vấn đề thực tế (từ các file đang dùng):**

- Mỗi dự án một template khác nhau: OVFriends (Excel, 20 cột, mỗi sheet một màn hình), QA Sinh học/Tiếng Anh (Excel, 13 cột, có cột file code + commit), ovstem C1–C3 (Word, dạng "- Field: value").
- Không có ràng buộc dữ liệu: thiếu Bug ID / Severity / Evidence ở nhiều bug, gõ sai tên trường, Bug ID trùng.
- Trường Status bị chép nguyên chuỗi workflow "New → Open → … → Closed" nên không lọc được trạng thái thật.
- Ảnh nhúng làm file Word nặng 22–40MB; link Gyazo có thể hết hạn.
- Không tìm kiếm được xuyên nhiều file / dự án.

**Người dùng:**

| Vai trò | Làm gì |
| --- | --- |
| Owner | Tạo dự án, sửa template, mời / xoá thành viên, làm mọi việc của Member |
| Member (tester hoặc dev) | Log bug, sửa bug, đổi trạng thái, ghi chú dev, comment |

**Ngoài phạm vi MVP** (để bản sau): import Word, AI (map trường, phát hiện trùng), extension chụp màn hình, dashboard, link chia sẻ công khai cho khách, tích hợp Slack / Zalo / GitHub / Google Sheets, phân quyền chi tiết hơn 2 vai trò, thông báo email.

## 2. Tech stack

Một repo Next.js full-stack + PostgreSQL, đủ gọn để một người cùng Claude Code làm và deploy dễ.

| Phần | Công nghệ | Ghi chú |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | Server Actions / Route Handlers làm API |
| Database | PostgreSQL 16 | Bật extension `unaccent`, `pg_trgm` cho tìm kiếm tiếng Việt |
| ORM | Prisma | Custom field lưu cột `Json` (JSONB) |
| Auth | Auth.js (NextAuth) – email + mật khẩu (bcrypt) | Thêm Google login sau nếu cần |
| UI | Tailwind CSS + shadcn/ui |  |
| Bảng dữ liệu | TanStack Table | Lọc, sắp xếp, sửa inline |
| Form + validate | react-hook-form + zod | Schema zod sinh động từ template |
| Kéo thả | dnd-kit | Sắp xếp trường trong template builder |
| Excel | exceljs | Đọc + ghi .xlsx, đọc được ảnh nhúng |
| Lưu ảnh | Thư mục `uploads/` khi dev; S3-compatible (Cloudflare R2 / MinIO) khi deploy | Bọc qua 1 module `storage` để đổi dễ |
| Chạy local | Docker Compose cho Postgres (+ MinIO tuỳ chọn) |  |
| Test | Vitest (logic) + Playwright (1–2 luồng chính) |  |

Nếu bạn quen stack khác (ví dụ Laravel hoặc NestJS + React), đổi bảng này trước khi đưa cho Claude Code; phần data model và tính năng vẫn giữ nguyên.

## 3. Data model

Trường cố định (tiêu đề, trạng thái, người được giao, người tạo, ngày) là cột thật; mọi trường tuỳ biến của template nằm trong một cột JSONB `values`, khoá theo `field.key`. Nhờ vậy mỗi dự án có template riêng mà không phải đổi schema DB.

```prisma
model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String
  passwordHash String
  createdAt    DateTime @default(now())
  memberships  ProjectMember[]
}

model Project {
  id           String   @id @default(cuid())
  name         String
  key          String   @unique        // 2–6 chữ in hoa, vd "OVF" -> bug OVF-12
  description  String?
  issueCounter Int      @default(0)    // tăng trong transaction khi tạo bug
  archivedAt   DateTime?
  createdAt    DateTime @default(now())
  members      ProjectMember[]
  invites      ProjectInvite[]
  fields       TemplateField[]
  statuses     Status[]
  issues       Issue[]
}

enum Role { OWNER MEMBER }

model ProjectMember {
  projectId String
  userId    String
  role      Role     @default(MEMBER)
  joinedAt  DateTime @default(now())
  @@id([projectId, userId])
}

model ProjectInvite {               // mời bằng email; tự join khi người đó đăng ký / đăng nhập
  id        String   @id @default(cuid())
  projectId String
  email     String
  role      Role     @default(MEMBER)
  createdAt DateTime @default(now())
  @@unique([projectId, email])
}

enum FieldType { TEXT TEXTAREA NUMBER SELECT MULTISELECT DATE USER URL CHECKBOX IMAGES }

model TemplateField {
  id         String    @id @default(cuid())
  projectId  String
  key        String               // slug bất biến, vd "steps_to_reproduce"
  label      String               // tên hiển thị, sửa thoải mái
  type       FieldType
  required   Boolean   @default(false)
  options    Json?                // SELECT/MULTISELECT: [{ value, color }]
  helpText   String?
  order      Int
  showInList Boolean   @default(true)  // hiện thành cột trong bảng
  rememberValue Boolean @default(false) // "Lưu & tạo tiếp" giữ lại giá trị
  archivedAt DateTime?             // xoá mềm: ẩn khỏi form, giữ dữ liệu cũ
  @@unique([projectId, key])
}

enum StatusCategory { OPEN IN_PROGRESS DONE }

model Status {
  id        String         @id @default(cuid())
  projectId String
  name      String         // vd "New", "Fixed", "Reopen"
  color     String
  category  StatusCategory // để lọc "đang mở" / "đã xong" chung mọi dự án
  order     Int
  isDefault Boolean        @default(false) // trạng thái khi tạo bug
}

model Issue {
  id          String    @id @default(cuid())
  projectId   String
  number      Int                  // hiển thị {project.key}-{number}
  title       String
  statusId    String
  assigneeId  String?
  reporterId  String
  values      Json      @default("{}") // { [field.key]: value }
  searchText  String    @default("")   // title + các giá trị text, đã unaccent + lowercase
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  deletedAt   DateTime?
  attachments Attachment[]
  comments    Comment[]
  activities  Activity[]
  @@unique([projectId, number])
  @@index([projectId, statusId])
}

model Attachment {
  id         String   @id @default(cuid())
  issueId    String?             // null khi vừa upload, chưa lưu bug
  fieldKey   String?             // thuộc trường IMAGES nào
  storageKey String
  fileName   String
  mimeType   String
  size       Int
  uploadedBy String
  createdAt  DateTime @default(now())
}

model ImportPreset {             // cấu hình map cột đã lưu cho lần import sau
  id        String   @id @default(cuid())
  projectId String
  name      String
  mapping   Json     // { columns: { [header]: fieldKey | "__skip" }, values: { [fieldKey]: { [raw]: optionValue } } }
  createdAt DateTime @default(now())
}

model Comment {
  id        String   @id @default(cuid())
  issueId   String
  authorId  String
  body      String
  createdAt DateTime @default(now())
}

model Activity {                 // lịch sử: ai đổi gì, lúc nào
  id        String   @id @default(cuid())
  issueId   String
  actorId   String
  type      String   // CREATED | FIELD_CHANGED | STATUS_CHANGED | ASSIGNED | COMMENTED | IMPORTED
  data      Json     // vd { field: "severity", from: "Low", to: "High" }
  createdAt DateTime @default(now())
}
```

Schema trên đã rút gọn: khi viết thật, mọi khoá ngoại (`projectId`, `userId`, `issueId`, `statusId`, `assigneeId`, `reporterId`, `authorId`, `actorId`) cần khai báo `@relation` đủ hai chiều, `onDelete: Cascade` với dữ liệu con của Project / Issue.

**Quy tắc với `values`:**

- TEXT / TEXTAREA / URL → string; NUMBER → number; DATE → "YYYY-MM-DD"; CHECKBOX → boolean; SELECT → string (value của option); MULTISELECT → string\[\]; USER → userId; IMAGES → attachmentId\[\].
- Validate bằng schema zod sinh từ danh sách `TemplateField` còn hiệu lực, ở cả client và server.
- Không cho đổi `key`. Đổi `type` chỉ khi trường chưa có dữ liệu. Xoá trường = `archivedAt`, dữ liệu cũ vẫn xem được ở trang chi tiết.
- Xoá option của SELECT đang được dùng → hỏi gộp sang option khác.

**Tìm kiếm:** migration SQL thêm `CREATE EXTENSION unaccent; CREATE EXTENSION pg_trgm;` và index GIN trigram trên `Issue.searchText`. Cập nhật `searchText` mỗi lần tạo / sửa bug (trong code, không dùng trigger để dễ đọc).

## 4. Tính năng chi tiết

Bảy nhóm tính năng, mỗi nhóm có tiêu chí nghiệm thu riêng để Claude Code tự kiểm tra.

### 4.1 Tài khoản

- Đăng ký (tên, email, mật khẩu ≥ 8 ký tự), đăng nhập, đăng xuất. Chưa cần quên mật khẩu.
- Khi đăng ký / đăng nhập, nếu email có trong `ProjectInvite` thì tự thêm vào dự án đó và xoá invite.
- Mọi trang trừ `/login`, `/register` yêu cầu đăng nhập.

### 4.2 Dự án & thành viên

- Tạo dự án: tên, key (gợi ý tự động từ tên), mô tả, chọn template xuất phát (mục 7) hoặc "Trống". Người tạo là OWNER.
- Trang chủ liệt kê dự án mình tham gia, kèm số bug đang mở (category ≠ DONE).
- Owner mời thành viên bằng email: có tài khoản → thêm ngay; chưa có → tạo invite, hiển thị "Đang chờ". Chưa gửi email; owner tự nhắn link đăng ký.
- Owner đổi vai trò, xoá thành viên; dự án luôn còn ít nhất 1 owner. Owner lưu trữ (archive) dự án.
- Người không phải thành viên truy cập URL dự án → 404.

### 4.3 Template builder (chỉ Owner)

- Danh sách trường, kéo thả để sắp xếp. Trường hệ thống (Tiêu đề, Trạng thái, Người được giao) hiển thị cố định ở đầu, không xoá được.
- Thêm / sửa trường: label, kiểu, bắt buộc, text gợi ý, hiện trong bảng, danh sách option + màu (SELECT / MULTISELECT). `key` sinh từ label lần đầu (bỏ dấu, snake\_case, chống trùng).
- Xem trước form bên phải, cập nhật ngay khi sửa.
- Quản lý trạng thái: thêm / sửa / sắp xếp, màu, category, chọn mặc định. Không xoá được trạng thái đang có bug (phải chuyển bug sang trạng thái khác trước).
- Xuất / nhập template dạng JSON để dùng lại giữa các dự án; ngoài ra "Tạo dự án từ template của dự án khác".

### 4.4 Log bug

- Form sinh từ template; trường bắt buộc có dấu \*, lỗi hiện ngay dưới trường.
- Trường IMAGES: dán Ctrl+V, kéo thả hoặc chọn file; png/jpg/gif/webp/mp4, tối đa 20MB/file; hiển thị thumbnail, bấm để xem lớn.
- Phím tắt: Ctrl+Enter = lưu; nút "Lưu & tạo tiếp" giữ lại giá trị các trường có bật cờ "nhớ giá trị" (vd Module, Môi trường) — tester hay log nhiều bug cùng màn.
- Tạo bug: `number = ++project.issueCounter` trong transaction; ghi Activity CREATED.
- Trang chi tiết bug: sửa từng trường tại chỗ, đổi trạng thái, giao người, comment, xem lịch sử (Activity) theo thời gian. Copy link bug.
- Xoá bug = xoá mềm (`deletedAt`), chỉ Owner hoặc người tạo.

### 4.5 Danh sách bug

- Bảng kiểu spreadsheet: cột ID, Tiêu đề, Trạng thái, Người được giao + các trường `showInList`. Ẩn/hiện, kéo đổi thứ tự và độ rộng cột (nhớ theo người dùng, localStorage là đủ).
- Lọc theo: trạng thái, người được giao, người tạo, khoảng ngày tạo, và mọi trường SELECT / MULTISELECT / DATE / CHECKBOX. Bộ lọc nằm trên URL query để copy link chia sẻ được.
- Nhanh: "Đang mở", "Giao cho tôi", "Tôi tạo".
- Sắp xếp theo mọi cột; mặc định mới nhất trước. Phân trang server 50 bug/trang.
- Sửa nhanh Trạng thái / Người được giao / trường SELECT ngay trong ô. Chọn nhiều dòng để đổi trạng thái hàng loạt.
- Bấm dòng → mở panel chi tiết bên phải (không rời danh sách).

### 4.6 Tìm kiếm

- Ô tìm trong dự án (lọc bảng) và ô tìm toàn cục trên thanh đầu trang (Ctrl+K) tìm xuyên mọi dự án mình tham gia.
- Khớp có dấu và không dấu ("tran chu" ra "tràn chữ"), khớp một phần từ, khớp mã bug ("OVF-12").
- Kết quả nhóm theo dự án, hiển thị mã, tiêu đề, trạng thái, đoạn trích có tô đậm từ khoá. Dưới 300ms với 10.000 bug.

### 4.7 Import / Export Excel

**Import (.xlsx, .csv), chỉ Owner — wizard 4 bước:**

1. Upload file; chọn một hoặc nhiều sheet (vd OVFriends có mỗi sheet một màn hình) và dòng tiêu đề. Tuỳ chọn: ghi tên sheet vào một trường (vd Screen).
2. Map cột → trường. Tự gợi ý theo tên (bỏ dấu, không phân biệt hoa thường, bỏ phần trong ngoặc: "Mức độ (Severity)" → Severity). Cột chưa có trường → "Tạo trường mới" hoặc "Bỏ qua".
3. Map giá trị: với cột gán vào SELECT / Trạng thái, liệt kê giá trị khác nhau trong file để gán vào option có sẵn hoặc tạo mới ("Fixed (Đã sửa)" → Fixed). Cột gán vào USER: khớp theo tên thành viên, không khớp thì để trống và ghi tên gốc vào comment.
4. Xem trước 20 dòng đầu + danh sách lỗi (thiếu trường bắt buộc, ngày sai định dạng). Chọn: bỏ qua dòng lỗi hoặc nhập kèm trường trống. Bấm Import.

- Bỏ dòng trống hoàn toàn. Ảnh nhúng trong sheet → Attachment của dòng chứa ảnh (nếu template có trường IMAGES). Link (Gyazo…) giữ nguyên dạng URL.
- Chạy trong một transaction; sau khi xong hiển thị "Đã nhập N bug, bỏ qua M dòng" kèm link lọc ra đúng đợt import (lưu `importBatchId` trong Activity IMPORTED).
- Lưu cấu hình map cột theo dự án để lần sau import file cùng mẫu không phải map lại.

**Export:**

- Nút Export trên danh sách, xuất đúng các bug đang lọc. Định dạng .xlsx và .csv (UTF-8 có BOM để Excel đọc đúng tiếng Việt).
- Cột theo thứ tự template; header in đậm, freeze dòng đầu, auto-filter, wrap text, độ rộng hợp lý. SELECT → tô màu ô theo màu option.
- Tuỳ chọn: mỗi giá trị của một trường SELECT thành một sheet (vd tách theo Screen giống file OVFriends). Ảnh xuất thành link tới file (không nhúng).

## 5. Màn hình và routes

Mười màn hình; giao diện tiếng Việt, hỗ trợ dark mode, dùng được trên laptop 1366px trở lên (mobile chỉ cần xem được).

| Route | Màn hình | Ai vào | Nội dung chính |
| --- | --- | --- | --- |
| `/login`, `/register` | Đăng nhập / đăng ký | Khách | Form email + mật khẩu |
| `/` | Danh sách dự án | Đã đăng nhập | Thẻ dự án (tên, key, số bug đang mở, cập nhật gần nhất), nút Tạo dự án |
| `/projects/new` | Tạo dự án | Đã đăng nhập | Tên, key, mô tả, chọn template xuất phát |
| `/p/[key]` | Danh sách bug | Thành viên | Thanh lọc + ô tìm, bảng bug, nút Log bug / Import / Export, panel chi tiết bên phải |
| `/p/[key]/new` | Log bug | Thành viên | Form từ template (cũng mở được dạng modal từ danh sách) |
| `/p/[key]/[number]` | Chi tiết bug | Thành viên | Trái: các trường + ảnh; phải: trạng thái, người giao, ngày; dưới: comment + lịch sử |
| `/p/[key]/settings/template` | Template builder | Owner | Danh sách trường kéo thả + form sửa trường + xem trước |
| `/p/[key]/settings/statuses` | Trạng thái | Owner | Danh sách trạng thái kéo thả, màu, category |
| `/p/[key]/settings/members` | Thành viên | Owner (Member chỉ xem) | Danh sách, mời theo email, lời mời đang chờ |
| `/p/[key]/import` | Import wizard | Owner | 4 bước ở mục 4.7 |

**Bố cục chung:** sidebar trái (danh sách dự án + cài đặt dự án hiện tại), thanh trên có ô tìm toàn cục (Ctrl+K mở command palette) và menu tài khoản.

**Trạng thái trống cần có:** chưa có dự án (nút tạo + import), dự án chưa có bug (nút Log bug + Import Excel), lọc không ra kết quả (nút xoá bộ lọc).

## 6. API

REST qua Route Handlers dưới `/api`, JSON in/out, mọi input validate bằng zod. Kiểm tra quyền ở server cho từng request (không tin client). Có thể dùng Server Actions cho form, nhưng logic nằm chung trong `lib/services/*` để cả hai cách gọi dùng lại.

| Method | Path | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/projects` | Đăng nhập | Dự án mình tham gia + số bug đang mở |
| POST | `/api/projects` | Đăng nhập | Tạo dự án `{ name, key, description, templateId? \| fromProjectKey? }` |
| PATCH / DELETE | `/api/projects/:key` | Owner | Sửa / archive |
| GET, POST | `/api/projects/:key/members` | Member xem, Owner thêm | Danh sách + invite; POST `{ email, role }` |
| PATCH / DELETE | `/api/projects/:key/members/:userId` | Owner | Đổi vai trò / xoá |
| GET | `/api/projects/:key/template` | Member | `{ fields, statuses }` (đã sắp xếp) |
| POST / PATCH / DELETE | `/api/projects/:key/fields[/:id]` | Owner | Thêm / sửa / archive trường |
| PUT | `/api/projects/:key/fields/order` | Owner | `{ ids: string[] }` |
| POST / PATCH / DELETE | `/api/projects/:key/statuses[/:id]` | Owner | Tương tự trường; DELETE lỗi 409 nếu còn bug |
| GET / POST | `/api/projects/:key/template/export`, `/import` | Owner | Template dạng JSON |
| GET | `/api/projects/:key/issues` | Member | Query: `q, status, assignee, reporter, from, to, f[fieldKey]=v, sort, order, page` → `{ items, total }` |
| POST | `/api/projects/:key/issues` | Member | Tạo `{ title, statusId?, assigneeId?, values }` |
| GET / PATCH / DELETE | `/api/projects/:key/issues/:number` | Member (DELETE: Owner hoặc người tạo) | Chi tiết kèm attachments, comments, activities; PATCH một phần, ghi Activity cho từng trường đổi |
| PATCH | `/api/projects/:key/issues/bulk` | Member | `{ numbers, statusId?, assigneeId? }` |
| POST | `/api/projects/:key/issues/:number/comments` | Member | `{ body }` |
| POST | `/api/uploads` | Đăng nhập | multipart → `{ id, url, fileName }`; kiểm tra mime + 20MB |
| GET | `/api/files/:id` | Thành viên dự án của file | Trả file (hoặc redirect URL ký sẵn S3) |
| GET | `/api/search?q=` | Đăng nhập | Tìm toàn cục, tối đa 30 kết quả |
| POST | `/api/projects/:key/import/parse` | Owner | Upload file → `{ sheets: [{ name, headers, rowCount, sample }] }`, lưu file tạm |
| POST | `/api/projects/:key/import/preview` | Owner | `{ fileId, sheets, headerRow, mapping }` → 20 dòng đầu + lỗi + giá trị cần map |
| POST | `/api/projects/:key/import/commit` | Owner | Nhập thật → `{ batchId, created, skipped }` |
| GET / POST | `/api/projects/:key/import/presets` | Owner | Lưu / lấy cấu hình map |
| GET | `/api/projects/:key/export?format=xlsx\|csv&splitBy=fieldKey&...filters` | Member | Tải file theo bộ lọc hiện tại |

**Lỗi:** trả `{ error: { code, message, fields? } }` với 400 (validate), 401, 403, 404 (không phải thành viên cũng trả 404), 409 (xung đột).

## 7. Template mẫu có sẵn

Ba template seed sẵn khi tạo dự án, dựng từ ba kiểu file đang dùng. Lưu trong `lib/templates/*.json`, cùng định dạng với tính năng xuất / nhập template. Tiêu đề, Trạng thái, Người được giao, Người tạo, Ngày tạo là trường hệ thống nên không liệt kê.

**A. Web QA** (từ Issue\_report\_OVFriends.xlsx)

| Trường | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| Screen | SELECT | Có | Register, Trang chủ, …; nhớ giá trị |
| Steps to reproduce | TEXTAREA | Có |  |
| Test data | TEXTAREA |  | URL, tài khoản test |
| Expected result | TEXTAREA | Có |  |
| Actual result | TEXTAREA | Có |  |
| Evidence | IMAGES |  |  |
| Test environment | TEXT |  | nhớ giá trị |
| Priority | SELECT | Có | Low, Medium, High, Critical |
| Type | SELECT | Có | Bug, CR (Change request), Improvement |
| Test date | DATE |  |  |
| Dev note | TEXTAREA |  |  |
| PR | URL |  |  |
| Fix date | DATE |  |  |
| Retest date | DATE |  |  |

Trạng thái: New (mặc định) → Open → In Progress → Fixed → Retest → Closed, kèm Reopen và Won't fix.

**B. QA + Dev handoff** (từ QA\_Feedback\_SinhHoc\_TiengAnh.xlsx)

| Trường | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| Phân hệ | SELECT | Có | vd Sinh học 3D, Tiếng Anh (CODE WIZ) |
| Module / Vị trí | TEXT | Có | nhớ giá trị |
| Tài liệu nguồn | TEXT |  |  |
| Kết quả mong đợi | TEXTAREA | Có |  |
| Kết quả thực tế | TEXTAREA | Có |  |
| Mức độ (Severity) | SELECT | Có | Low, Medium, High, Critical |
| Phản hồi của Dev | TEXTAREA |  |  |
| File code đã cập nhật | TEXTAREA |  |  |
| Nhánh Git / Commit | TEXT |  |  |

Trạng thái: New, In Progress, Fixed, Verified, Reopen.

**C. Bug report chuẩn** (từ ovstem\_C1–C3.docx)

| Trường | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| Module | TEXT | Có | nhớ giá trị |
| Steps | TEXTAREA | Có |  |
| Expected result | TEXTAREA | Có |  |
| Actual result | TEXTAREA | Có |  |
| Severity | SELECT | Có | Low, Medium, High, Critical |
| Environment | TEXT |  | vd Chrome, ẩn danh + xoá cache; nhớ giá trị |
| Data (URL) | URL |  |  |
| Test date | DATE |  |  |
| Evidence | IMAGES | Có |  |
| Status note | TEXTAREA |  | Ghi chú khi retest |
| Round | SELECT |  | C1, C2, C3 (vòng test) |

Trạng thái: New → Open → In Progress → Fixed → Retest → Closed, kèm Reopen.

**Template Trống:** chỉ có trường hệ thống + trạng thái New / In Progress / Done.

**Dữ liệu test:** hai file Excel (OVFriends, QA Feedback) dùng làm fixture cho test import; import xong phải ra đúng số bug, đúng giá trị Priority / Status.

## 8. Kế hoạch triển khai

Sáu giai đoạn, làm tuần tự; mỗi giai đoạn kết thúc bằng app chạy được và một commit. Chỉ sang giai đoạn sau khi đạt hết ý "Xong khi".

1. **Nền tảng** — khởi tạo Next.js + Tailwind + shadcn/ui, Docker Compose Postgres, Prisma schema + migration (kèm `unaccent`, `pg_trgm`), Auth.js, layout sidebar + thanh trên, seed 1 user demo.
   - Xong khi: đăng ký, đăng nhập, đăng xuất chạy được; `npm run dev` + `docker compose up` là lên app.
2. **Dự án, thành viên, template** — CRUD dự án, 4 template mẫu, mời thành viên, template builder (kéo thả, xem trước), quản lý trạng thái.
   - Xong khi: tạo dự án từ template A thấy đủ 14 trường; thêm / sửa / sắp xếp / archive trường được; user thứ hai được mời thì thấy dự án, user thứ ba không thấy (404).
3. **Log bug + chi tiết** — form động + zod động, upload ảnh (dán / kéo thả), "Lưu & tạo tiếp", trang chi tiết sửa tại chỗ, comment, lịch sử.
   - Xong khi: log 3 bug liên tiếp có ảnh dán từ clipboard; mã ra OVF-1..3; đổi Priority thì lịch sử ghi "Low → High"; thiếu trường bắt buộc thì báo lỗi ở cả client và server.
4. **Danh sách + tìm kiếm** — bảng TanStack, lọc theo mọi trường phù hợp, lọc trên URL, sửa inline, đổi trạng thái hàng loạt, panel chi tiết, tìm trong dự án + Ctrl+K toàn cục.
   - Xong khi: gõ "tran chu" ra bug có "tràn chữ"; gõ "OVF-2" ra đúng bug; copy URL lọc sang tab khác ra cùng kết quả; seed 10.000 bug vẫn tìm dưới 300ms.
5. **Import / Export Excel** — wizard 4 bước, gợi ý map cột, map giá trị, lưu preset, export xlsx / csv, tách sheet theo trường.
   - Xong khi: import file OVFriends (nhiều sheet) và QA Feedback ra đúng số bug, không dòng trống; "Fixed (Đã sửa)" map được vào Fixed; export rồi mở bằng Excel không lỗi font tiếng Việt; import lại file vừa export ra cùng dữ liệu.
6. **Hoàn thiện + deploy** — trạng thái trống, loading / lỗi, dark mode, test Playwright cho luồng "tạo dự án → log bug → tìm → export", README, deploy (vd Vercel + Neon/Supabase Postgres + Cloudflare R2).
   - Xong khi: test xanh; người mới đọc README dựng được local trong 10 phút; bản deploy dùng được thật cho 1 dự án.

**Câu hỏi còn mở:**

- [ ] App dùng chung cả team hay cá nhân trước? Nếu cá nhân: bỏ phần thành viên ở giai đoạn 2, giữ data model để thêm sau.
- [ ] Deploy lên đâu (Vercel, VPS riêng, server công ty)? Ảnh hưởng chỗ lưu ảnh.
- [ ] Tên sản phẩm: đã chốt Squash. Còn kiểm tra tên miền và tên repo / npm còn trống.

## 9. Dùng với Claude Code

Xuất tài liệu này ra Markdown, đặt vào repo là `docs/SPEC.md`, rồi giao từng giai đoạn một — không giao cả MVP trong một lệnh.

1. Tạo thư mục rỗng, `git init`, chép `docs/SPEC.md` vào; bỏ hai file Excel mẫu vào `docs/fixtures/`.
2. Tạo `CLAUDE.md` ở gốc repo với nội dung ngắn dưới đây.
3. Mỗi giai đoạn: dùng prompt mẫu, để Claude Code lập kế hoạch (plan mode) trước, duyệt rồi mới cho code.
4. Tự kiểm tra các ý "Xong khi" trên trình duyệt, commit, rồi mở phiên mới cho giai đoạn sau.

**CLAUDE.md gợi ý:**

```markdown
# Squash
Web app log bug theo dự án với template tuỳ biến. Đặc tả đầy đủ: docs/SPEC.md (đọc trước khi làm).

## Stack
Next.js App Router + TypeScript, PostgreSQL + Prisma, Auth.js, Tailwind + shadcn/ui, TanStack Table, react-hook-form + zod, exceljs.

## Quy ước
- Logic nghiệp vụ nằm trong lib/services/*, route handler và server action chỉ gọi service.
- Mọi input validate bằng zod; kiểm tra quyền thành viên ở server cho mọi request.
- Custom field nằm trong Issue.values (JSONB) theo field.key; không thêm cột DB cho từng trường.
- Cập nhật Issue.searchText mỗi khi tạo / sửa bug.
- Giao diện tiếng Việt. Không thêm tính năng ngoài phạm vi mục 1 của SPEC.

## Lệnh
- docker compose up -d   # Postgres
- npm run dev
- npx prisma migrate dev
- npm test / npx playwright test
```

**Prompt mẫu cho mỗi giai đoạn:**

```text
Đọc docs/SPEC.md. Làm giai đoạn 2 (Dự án, thành viên, template) theo mục 8.
Trước khi code, liệt kê file sẽ tạo/sửa và cách kiểm tra từng ý "Xong khi".
Xong thì chạy test, tự kiểm tra bằng trình duyệt, báo lại ý nào đạt / chưa đạt.
```

**Mẹo:** khi Claude Code hỏi điều SPEC chưa nói, trả lời rồi bảo nó cập nhật luôn vào `docs/SPEC.md` để các phiên sau dùng chung một nguồn.
