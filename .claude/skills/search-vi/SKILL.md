---
name: search-vi
description: Tìm kiếm tiếng Việt có dấu/không dấu cho Squash — normalizeVi, Issue.searchText, pg_trgm, tìm theo mã bug (OVF-12), tìm toàn cục Ctrl+K, đoạn trích tô đậm, đo hiệu năng 10.000 bug < 300ms. Dùng khi làm GĐ4 hoặc bất cứ thứ gì đụng tới searchText.
---

# Tìm kiếm tiếng Việt

Quyết định gốc: D5, D6 trong `docs/DECISIONS.md`.

## `normalizeVi(s)` — `src/lib/search/normalize.ts`
```ts
export function normalizeVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}
```
Test unit bắt buộc: "Tràn chữ" → "tran chu"; "ĐĂNG KÝ" → "dang ky"; chuỗi đã NFC và NFD cho cùng kết quả; emoji / ký tự lạ không làm vỡ.

## `searchText`
- `buildSearchText(issue, fields)` = `normalizeVi([key-number, title, ...giá trị text của các trường].join(' '))`, giá trị lấy qua `registry[type].toSearchText`.
- Gồm: TEXT, TEXTAREA, URL, SELECT/MULTISELECT (nhãn option), NUMBER. Không gồm: DATE, CHECKBOX, IMAGES, USER.
- Gọi ở **mọi** chỗ ghi Issue: create, patch, bulk, import, merge option. Hàm service ghi Issue mà quên → bug. Gom vào 1 helper `writeIssue()` nếu được.

## Truy vấn
1. `q` khớp `/^([A-Za-z]{2,6})-(\d+)$/` → tra `project.key = upper($1) AND number = $2` trong các dự án user là thành viên. Có kết quả → đặt đầu.
2. `nq = normalizeVi(q)`. Tách từ theo khoảng trắng; mỗi từ phải xuất hiện (`AND`):
   ```sql
   SELECT i.id, i.number, i.title, p.key, s.name, s.color,
          similarity(i."searchText", $nq) AS score
   FROM "Issue" i
   JOIN "Project" p ON p.id = i."projectId"
   JOIN "ProjectMember" m ON m."projectId" = p.id AND m."userId" = $userId
   JOIN "Status" s ON s.id = i."statusId"
   WHERE i."deletedAt" IS NULL AND p."archivedAt" IS NULL
     AND i."searchText" ILIKE '%' || $word1 || '%'
     AND i."searchText" ILIKE '%' || $word2 || '%'
   ORDER BY score DESC, i."updatedAt" DESC
   LIMIT 30
   ```
   Dùng `Prisma.sql` / `$queryRaw` tagged template — **không** nối chuỗi. Escape `%` và `_` trong từ khoá.
   `ILIKE '%x%'` dùng được index GIN `gin_trgm_ops` khi từ ≥ 3 ký tự.
3. Tìm trong dự án (`/api/projects/:key/issues?q=`) dùng cùng điều kiện, kết hợp với bộ lọc khác.

## Đoạn trích tô đậm
- Server trả `snippet` là văn bản **gốc** (≤ 160 ký tự quanh chỗ khớp đầu tiên). Để tìm vị trí trên văn bản gốc: normalize **từng ký tự** gốc (NFC trước) và dựng mảng ánh xạ `normIndex → origIndex`; đừng giả định chuỗi gốc và chuỗi normalize cùng độ dài.
- Client tô đậm bằng cách so khớp normalize từng ký tự, render `<mark>`; **không** dùng `dangerouslySetInnerHTML`.

## Hiệu năng (Xong khi GĐ4)
1. `npm run seed:perf` (10.000 bug, văn bản tiếng Việt ngẫu nhiên có dấu).
2. Script đo `scripts/bench-search.ts`: chạy 20 truy vấn khác nhau (có dấu, không dấu, mã bug, 2 từ), in p50/p95. Yêu cầu p95 < 300ms (đo thời gian service, không tính mạng).
3. Nếu chậm: `EXPLAIN ANALYZE` truy vấn, kiểm tra index trigram có được dùng; đảm bảo đã `ANALYZE "Issue"` sau seed.
Ghi kết quả đo vào nhật ký PROGRESS.md.
