# Squash – Kiến trúc & cấu trúc thư mục

Bản thiết kế chung mà mọi phiên AI phải theo. Khi cần thêm module mới, đặt đúng chỗ dưới đây; nếu không có chỗ phù hợp thì cập nhật file này trước (skill `spec-update`).

## Cấu trúc thư mục đích

```
.
├── CLAUDE.md                     # Luật chung cho AI (ngắn)
├── docs/
│   ├── SPEC.md                   # Đặc tả gốc
│   ├── DECISIONS.md              # Quyết định bổ sung — ưu tiên hơn SPEC khi mâu thuẫn
│   ├── ARCHITECTURE.md           # File này
│   ├── PROGRESS.md               # Tiến độ từng giai đoạn + nhật ký phiên
│   ├── UAT.md                    # Checklist kiểm thử nghiệm thu cho người thật
│   └── fixtures/                 # File Excel mẫu (bất biến, không sửa)
├── .claude/
│   ├── settings.json             # Quyền + hooks dùng chung (commit)
│   ├── settings.local.json       # Cá nhân, có token — KHÔNG commit
│   ├── skills/                   # Quy trình chuẩn cho từng loại việc
│   ├── agents/                   # Subagent review / QA
│   └── hooks/                    # Script hook (Node, chạy được trên Windows)
├── docker-compose.yml            # Postgres 16 (+ MinIO tuỳ chọn)
├── .env.example
├── messages/
│   ├── vi.json                   # chuỗi giao diện tiếng Việt (nguồn chính)
│   └── en.json                   # cùng bộ key, tiếng Anh
├── prisma/
│   ├── schema.prisma
│   ├── migrations/               # Đã commit = bất biến; muốn đổi thì tạo migration mới
│   ├── seed.ts                   # user demo + 1 dự án mẫu
│   └── seed-perf.ts              # 10.000 bug để đo tìm kiếm
├── src/
│   ├── i18n/{config,request,locale,actions}.ts  # next-intl, không locale trên URL (D21)
│   ├── generated/prisma/                 # Prisma 7 client sinh ra (gitignore, D28)
│   ├── proxy.ts                          # chặn route chưa đăng nhập (Next 16, D27)
│   ├── app/
│   │   ├── (auth)/login/page.tsx         # nút Google + form mật khẩu
│   │   ├── (auth)/register/page.tsx
│   │   ├── api/auth/[...nextauth]/route.ts
│   │   ├── (app)/layout.tsx              # sidebar + topbar + command palette
│   │   ├── (app)/page.tsx                # danh sách dự án
│   │   ├── (app)/projects/new/page.tsx
│   │   ├── (app)/p/[key]/page.tsx        # danh sách bug
│   │   ├── (app)/p/[key]/new/page.tsx
│   │   ├── (app)/p/[key]/[number]/page.tsx
│   │   ├── (app)/p/[key]/settings/members/page.tsx
│   │   ├── (app)/p/[key]/settings/(owner)/{general,template,statuses}/page.tsx  # layout (owner) kiểm Owner ngoài Suspense → Member nhận HTTP 404 thật
│   │   ├── (app)/p/[key]/import/page.tsx
│   │   ├── api/session/expired/route.ts  # JWT còn hạn nhưng user đã xoá → signOut
│   │   └── api/…                         # Route Handlers, bám đúng bảng mục 6 SPEC
│   ├── components/
│   │   ├── ui/                           # shadcn/ui sinh ra — không sửa tay trừ khi cần
│   │   ├── layout/                       # Sidebar, Topbar, CommandPalette
│   │   ├── fields/                       # FieldInput, FieldDisplay, FieldCell theo FieldType
│   │   ├── issues/                       # IssueTable, IssueForm, IssuePanel, Filters…
│   │   ├── template/                     # TemplateBuilder, FieldEditor, FormPreview
│   │   └── import/                       # các bước wizard
│   └── lib/
│       ├── db.ts                         # PrismaClient singleton
│       ├── auth.config.ts                # phần cấu hình Auth.js không đụng DB (dùng cho proxy)
│       ├── auth.ts                       # Auth.js: Google + Credentials, PrismaAdapter, JWT session
│       ├── session.ts                    # requireUser() cho server
│       ├── errors.ts                     # AppError + mã lỗi + toResponse()
│       ├── api.ts                        # handler() bọc route: parse zod, bắt AppError
│       ├── permissions.ts                # requireMember(key), requireOwner(key)
│       ├── admin.ts                      # D60: isSuperadmin / requireSuperadmin (SUPERADMIN_EMAILS)
│       ├── services/                     # TOÀN BỘ logic nghiệp vụ
│       │   ├── users.ts     projects.ts members.ts  invites.ts
│       │   ├── fields.ts    statuses.ts templates.ts
│       │   ├── issues.ts    comments.ts activities.ts attachments.ts
│       │   ├── search.ts    import.ts   export.ts   jobs.ts   # jobs: việc nền import/export (D57)
│       │   ├── github.ts    github-info.ts github-webhook.ts   # D59: GitHub App — kết nối, tạo issue, webhook
│       │   ├── admin.ts                  # D60: super admin — người dùng, Owner dự án, nhật ký
│       ├── validators/                   # zod schema cho input API (tĩnh)
│       ├── fields/                       # Registry FieldType — xem dưới
│       │   ├── registry.ts
│       │   ├── build-schema.ts           # zod động từ TemplateField[]
│       │   └── key.ts                    # slugify label → key, chống trùng
│       ├── search/normalize.ts           # bỏ dấu tiếng Việt (có đ→d), lowercase
│       ├── storage/{index,local,s3}.ts   # put/get/delete/url — đổi backend bằng env
│       ├── excel/{read,write,suggest}.ts # exceljs, gợi ý map cột
│       ├── docx/{read,write,image-size}.ts # D51 import Word; D58 export Word kèm ảnh
│       ├── github/{app,client,signing,body,target-status,urls}.ts # D59: JWT app, token bản cài, ký state / webhook
│       ├── jobs/{runner,progress}.ts     # D57: runner việc nền (instrumentation) + quy đổi % tiến độ
│       ├── client/issue-draft.ts         # D61: nháp form log bug (localStorage), đối chiếu template qua registry
│       └── templates/{web-qa,qa-dev-handoff,bug-report,blank}.json   # nhãn { vi, en } (D24)
└── tests/
    ├── unit/                             # Vitest — lib/*, services/*
    ├── integration/                      # Vitest + DB test thật (services)
    └── e2e/                              # Playwright
```

## Các lớp và chiều phụ thuộc

```
app/(pages) ──► components ──► (fetch /api hoặc server action)
app/api/*  ──► lib/api.ts handler ──► lib/services/* ──► lib/db, lib/fields, lib/search, lib/storage, lib/excel
```

- `services/*` không import gì từ `app/` hay `components/`. Nhận `actor` (user đã xác thực) làm tham số đầu, tự kiểm tra quyền.
- Route handler chỉ: lấy session → parse input bằng zod → gọi service → trả JSON. Không có logic nghiệp vụ.
- Server Action (nếu dùng cho form) gọi đúng service đó.
- `lib/fields/registry.ts` là nơi DUY NHẤT biết cách xử lý từng FieldType.

## Field registry (trái tim của template tuỳ biến)

Mỗi `FieldType` khai báo một object trong registry, mọi nơi khác tra registry thay vì `switch(type)` rải rác:

```ts
interface FieldTypeDef<V> {
  type: FieldType
  labelKey: string                               // key i18n cho builder, vd 'fieldTypes.select'
  zod(field: TemplateField): ZodType<V>          // validate value (bắt buộc / option hợp lệ)
  empty: V | null
  toSearchText(v: V, field): string              // góp vào Issue.searchText
  formatText(v: V, field, ctx): string           // hiển thị / export CSV
  toExcel(v: V, field, ctx): ExcelCellValue      // export xlsx (màu option…)
  fromRaw(raw: unknown, field, ctx): { value?: V; error?: string }  // import
  filter?: { kind: 'options' | 'dateRange' | 'boolean'; toSql(...) } // lọc danh sách
  sortable: boolean
  diff(a: V, b: V): boolean                      // để ghi Activity FIELD_CHANGED
}
```

UI tương ứng ở `components/fields/` cũng là registry: `inputs[type]`, `displays[type]`, `cells[type]`.

## Quy ước chung

- Thời gian lưu UTC; DATE lưu chuỗi `YYYY-MM-DD` trong `values`, không đổi múi giờ.
- ID public của bug là `{project.key}-{number}`; URL dùng `key` + `number`, không lộ cuid.
- Lỗi API: `{ error: { code, message, fields? } }`; không phải thành viên → 404.
- Tiền tố biến môi trường: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID/SECRET`, `AUTH_PASSWORD_ENABLED`, `STORAGE_DRIVER=local|s3`, `S3_*`.
- Chuỗi giao diện chỉ qua `next-intl`; lỗi trả mã + message dịch theo locale request (D25).
