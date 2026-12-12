// Gợi ý map cột → trường (skill excel-io). Thuần, dùng được client + server.
import { normalizeVi } from '@/lib/search/normalize'

export const SKIP = '__skip'
export const NEW_FIELD = '__new'
/** Trường hệ thống làm đích map. */
export const SYSTEM_TARGETS = ['title', 'status', 'assignee'] as const
export type SystemTarget = (typeof SYSTEM_TARGETS)[number]
/** Đích: '__sys:title' | '__sys:status' | '__sys:assignee' | fieldKey | '__skip' | '__new' */
export const sys = (t: SystemTarget) => `__sys:${t}`
export const isSys = (target: string): target is `__sys:${SystemTarget}` => target.startsWith('__sys:')

const clean = (s: string) =>
  normalizeVi(s)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** "Mức độ (Severity)" → ["muc do severity", "muc do", "severity"] — bỏ phần trong ngoặc nhưng giữ làm ứng viên phụ. */
export function headerCandidates(h: string): string[] {
  const out = new Set<string>()
  const full = clean(h)
  if (full) out.add(full)
  const outside = clean(h.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '))
  if (outside) out.add(outside)
  for (const m of h.matchAll(/\(([^)]*)\)|\[([^\]]*)\]/g)) {
    const inside = clean(m[1] ?? m[2] ?? '')
    if (inside) out.add(inside)
  }
  return [...out]
}

/** Tên cột hệ thống ở CẢ HAI thứ tiếng (D26) + tên hay gặp trong file thật. */
const SYSTEM_ALIASES: Record<SystemTarget, string[]> = {
  title: ['title', 'tieu de', 'summary', 'mo ta loi', 'ten loi', 'ten bug', 'issue', 'bug', 'mo ta', 'description', 'noi dung loi', 'van de'],
  status: ['status', 'trang thai', 'tinh trang', 'state'],
  assignee: ['assignee', 'nguoi duoc giao', 'nguoi xu ly', 'pic', 'assigned to', 'nguoi phu trach', 'dev phu trach', 'owner'],
}
/** Cột luôn bỏ qua mặc định (D7: ID khi import lại). */
const SKIP_ALIASES = ['id', 'ma', 'ma bug', 'bug id', 'stt', 'no', 'so thu tu', 'nguoi tao', 'reporter', 'ngay tao', 'created', 'created at',
  // "Kết quả" / "Result" đứng một mình trong file test case = Pass/Fail của lần chạy, không phải "Kết quả thực tế" (D44)
  'ket qua', 'result']

/**
 * Nhóm tên đồng nghĩa Việt ↔ Anh cho trường tuỳ biến hay gặp (D43). Trường có tên (hoặc key) thuộc một nhóm thì
 * nhận mọi tên trong nhóm — để file Excel tiếng Việt ghép được vào template đặt tên tiếng Anh và ngược lại.
 * Đã bỏ dấu, chữ thường (qua `clean`). Tránh từ ngắn / mơ hồ (vd "trang" trùng "trang thai").
 */
const FIELD_SYNONYMS: string[][] = [
  ['screen', 'man hinh', 'module', 'module vi tri', 'vi tri', 'chuc nang', 'phan he', 'feature', 'trang man hinh'],
  ['steps', 'steps to reproduce', 'reproduce steps', 'cac buoc', 'buoc', 'buoc tai hien', 'cac buoc tai hien', 'buoc thuc hien', 'cac buoc thuc hien', 'thao tac'],
  ['expected result', 'expected', 'ket qua mong muon', 'ket qua mong doi', 'ket qua mong doi dung', 'ket qua dung', 'mong doi', 'mong muon'],
  ['actual result', 'actual', 'ket qua thuc te', 'thuc te', 'hien trang'],
  ['severity', 'muc do', 'muc do nghiem trong', 'do nghiem trong'],
  ['priority', 'muc do', 'do uu tien', 'muc do uu tien', 'uu tien'],
  ['type', 'loai', 'loai loi', 'phan loai', 'bug type', 'issue type'],
  ['test data', 'du lieu test', 'du lieu kiem thu', 'data url', 'du lieu'],
  ['evidence', 'bang chung', 'hinh anh', 'anh chup', 'anh minh hoa', 'screenshot', 'screenshots', 'images'],
  ['test environment', 'environment', 'moi truong', 'moi truong test'],
  ['test date', 'ngay test', 'ngay kiem tra', 'ngay phat hien', 'ngay kiem thu'],
  ['dev note', 'ghi chu dev', 'phan hoi dev', 'phan hoi cua dev', 'dev comment', 'dev feedback'],
  ['fix date', 'ngay fix', 'ngay sua'],
  ['retest date', 'ngay retest', 'ngay test lai', 'ngay kiem tra lai'],
  ['note', 'notes', 'ghi chu', 'comment'],
  ['round', 'vong test', 'vong', 'lan test', 'dot test'],
]

function withSynonyms(names: string[]): string[] {
  const out = new Set(names)
  for (const group of FIELD_SYNONYMS) if (group.some((g) => out.has(g))) group.forEach((g) => out.add(g))
  return [...out]
}

export type FieldTarget = { key: string; label: string }

/**
 * Gợi ý đích cho từng header: khớp chính xác (trường tuỳ biến → hệ thống) trước, sau đó khớp chứa.
 * Mỗi đích chỉ được dùng một lần. Không khớp → SKIP.
 */
export function suggestMapping(headers: string[], fields: FieldTarget[], extraLabels: Partial<Record<SystemTarget, string[]>> = {}): Record<string, string> {
  const own = (f: FieldTarget) => [...headerCandidates(f.label), clean(f.key.replace(/_/g, ' '))]
  const targets: { target: string; names: string[] }[] = [
    // tên của chính trường trước (khớp thẳng ưu tiên), rồi trường kèm từ đồng nghĩa (D43)
    ...fields.map((f) => ({ target: f.key, names: own(f) })),
    ...SYSTEM_TARGETS.map((t) => ({
      target: sys(t),
      names: [...SYSTEM_ALIASES[t], ...(extraLabels[t] ?? []).map(clean)],
    })),
    ...fields.map((f) => ({ target: f.key, names: withSynonyms(own(f)) })),
  ]
  const used = new Set<string>()
  const result: Record<string, string> = {}
  const pass = (match: (cand: string, name: string) => boolean) => {
    for (const h of headers) {
      if (result[h]) continue
      const cands = headerCandidates(h)
      if (cands.some((c) => SKIP_ALIASES.includes(c))) {
        result[h] = SKIP
        continue
      }
      for (const t of targets) {
        if (used.has(t.target)) continue
        if (cands.some((c) => t.names.some((n) => n && match(c, n)))) {
          result[h] = t.target
          used.add(t.target)
          break
        }
      }
    }
  }
  pass((c, n) => c === n)
  pass((c, n) => c.length >= 4 && n.length >= 4 && (c.includes(n) || n.includes(c)))
  for (const h of headers) result[h] ??= SKIP
  return result
}

/** Gợi ý cho nhiều sheet: đoán từng sheet riêng, gộp theo tên cột (cột đã map ở sheet nào đó thì giữ đích đó). */
export function mergeSuggestions(sheetHeaders: string[][], fields: FieldTarget[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const headers of sheetHeaders) {
    for (const [h, t] of Object.entries(suggestMapping(headers, fields))) {
      if (out[h] === undefined || (out[h] === SKIP && t !== SKIP)) out[h] = t
    }
  }
  return out
}

/** Số cột của một sheet tự map được vào trường / hệ thống — để chọn sẵn sheet chứa bug (D44). */
export function mappingScore(headers: string[], fields: FieldTarget[]): number {
  return Object.values(suggestMapping(headers, fields)).filter((t) => t !== SKIP).length
}

/**
 * Gợi ý map giá trị thô → option: khớp chính xác (không phân biệt hoa thường), rồi theo luật ngoặc:
 * "Fixed (Đã sửa)" → "Fixed"; "Đã sửa (Fixed)" → "Fixed".
 */
export function suggestOption(raw: string, options: string[]): string | undefined {
  const byNorm = new Map(options.map((o) => [clean(o), o]))
  for (const c of headerCandidates(raw)) {
    const hit = byNorm.get(c)
    if (hit) return hit
  }
  // File mẫu chép nguyên quy trình "New → Open → … → Closed" / "New /" vào ô → giá trị đang chọn là đoạn đầu (D55)
  const first = raw.split(/→|->|=>|⇒|\/|>|\|/)[0]
  if (first && first.trim() !== raw.trim()) {
    for (const c of headerCandidates(first)) {
      const hit = byNorm.get(c)
      if (hit) return hit
    }
  }
  return undefined
}
