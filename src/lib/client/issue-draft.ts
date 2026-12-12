// D61 — bản nháp form log bug: lưu localStorage theo user + dự án, khôi phục khi mở lại form.
// Hàm thuần (sanitize) tách riêng để test; mọi truy cập storage bọc try/catch (chế độ ẩn danh / bị chặn).
import type { UploadedFile } from '@/components/fields/images-input'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'

export const DRAFT_PREFIX = 'squash:draft:'
/** Nháp cũ hơn 7 ngày bị bỏ */
export const DRAFT_TTL_MS = 7 * 24 * 3600 * 1000
/** Ảnh đã tải lên nhưng chưa gắn bug bị dọn sau 24h (D2) → ảnh quá 20h trong nháp bị bỏ khi khôi phục */
export const DRAFT_FILE_TTL_MS = 20 * 3600 * 1000

export type DraftFile = UploadedFile & { at: number }

export type IssueDraft = {
  v: 1
  savedAt: number
  title: string
  statusId: string
  assigneeId: string | null
  values: Record<string, unknown>
  files: Record<string, DraftFile>
  createOnGithub?: boolean
}

export const draftKey = (userId: string, projectKey: string) => `${DRAFT_PREFIX}${userId}:${projectKey}`

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function readDraft(key: string): IssueDraft | null {
  try {
    const raw = storage()?.getItem(key)
    if (!raw) return null
    const d = JSON.parse(raw) as IssueDraft
    return d && d.v === 1 && typeof d.savedAt === 'number' ? d : null
  } catch {
    return null
  }
}

export function writeDraft(key: string, d: IssueDraft) {
  try {
    storage()?.setItem(key, JSON.stringify(d))
  } catch {
    /* hết quota / bị chặn → bỏ qua, form vẫn dùng được */
  }
}

export function clearDraft(key: string) {
  try {
    storage()?.removeItem(key)
  } catch {
    /* bỏ qua */
  }
}

/** Đăng xuất → xoá mọi nháp trên máy (máy dùng chung). */
export function clearAllDrafts() {
  const s = storage()
  if (!s) return
  try {
    const keys: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(DRAFT_PREFIX)) keys.push(k)
    }
    for (const k of keys) s.removeItem(k)
  } catch {
    /* bỏ qua */
  }
}

/** Nháp có nội dung đáng giữ không (so với form trống). */
export function draftHasContent(d: Pick<IssueDraft, 'title' | 'values'>, empty: Record<string, unknown>): boolean {
  if (d.title.trim()) return true
  return Object.entries(d.values).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(empty[k]))
}

/**
 * Đối chiếu nháp với template hiện tại: bỏ trường đã xoá / lưu trữ, trạng thái / người giao không còn,
 * ảnh quá hạn. Trả null nếu nháp hết hạn hoặc không còn gì.
 */
export function sanitizeDraft(
  d: IssueDraft | null,
  ctx: {
    fields: FieldLike[]
    statuses: StatusLike[]
    members: MemberLike[]
    empty: Record<string, unknown>
    defaultStatus: string
    now?: number
  },
): IssueDraft | null {
  if (!d) return null
  const now = ctx.now ?? Date.now()
  if (now - d.savedAt > DRAFT_TTL_MS) return null

  const files: Record<string, DraftFile> = {}
  for (const [id, f] of Object.entries(d.files ?? {})) if (f && now - f.at <= DRAFT_FILE_TTL_MS) files[id] = f

  const activeMembers = new Set(ctx.members.filter((m) => !m.former).map((m) => m.id))
  // Kiểm từng giá trị bằng zod của registry (option đã xoá, người không còn trong dự án, ảnh quá hạn…) → sai thì về trống
  const vctx = {
    memberIds: activeMembers,
    attachmentIds: new Set(Object.keys(files)),
  }
  const values: Record<string, unknown> = { ...ctx.empty }
  for (const f of ctx.fields) {
    if (!d.values || !(f.key in d.values)) continue
    const v = d.values[f.key]
    const def = fieldDef(f.type)
    if (def.isEmpty(v)) continue
    if (def.zod(f, vctx).safeParse(v).success) values[f.key] = v
  }

  const out: IssueDraft = {
    v: 1,
    savedAt: d.savedAt,
    title: typeof d.title === 'string' ? d.title : '',
    statusId: ctx.statuses.some((s) => s.id === d.statusId) ? d.statusId : ctx.defaultStatus,
    assigneeId: d.assigneeId && activeMembers.has(d.assigneeId) ? d.assigneeId : null,
    values,
    files,
    createOnGithub: d.createOnGithub,
  }
  return draftHasContent(out, ctx.empty) ? out : null
}
