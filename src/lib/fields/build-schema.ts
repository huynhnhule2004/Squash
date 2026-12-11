// Zod động từ danh sách TemplateField — chạy được cả client (react-hook-form) và server.
import type { ZodType } from 'zod'
import { z } from '@/lib/validators/zod-i18n'
import { fieldDef, type ValidateCtx } from './registry'
import type { FieldLike, IssueValues } from './types'

export type BuildCtx = ValidateCtx & { mode: 'create' | 'patch' }

/**
 * Schema cho `values`:
 * - Chỉ trường chưa archive. Key lạ bị loại (strip).
 * - Giá trị rỗng ("" / [] / null) được chuẩn hoá thành "vắng" (CHECKBOX: false).
 * - create: trường required phải có giá trị. patch: key vắng = không đổi; có mặt mà rỗng + required → lỗi.
 */
export function buildValuesSchema(fields: FieldLike[], ctx: BuildCtx): ZodType<IssueValues> {
  const active = fields.filter((f) => !f.archivedAt)
  return z.record(z.string(), z.unknown()).transform((input, zctx) => {
    const out: IssueValues = {}
    for (const f of active) {
      const def = fieldDef(f.type)
      const present = Object.prototype.hasOwnProperty.call(input, f.key)
      if (ctx.mode === 'patch' && !present) continue
      const raw = input[f.key]
      if (def.isEmpty(raw)) {
        if (f.required) {
          zctx.addIssue({ code: 'custom', path: [f.key], message: 'errors.required' })
          continue
        }
        // rỗng: CHECKBOX ghi false (patch) để bỏ tick; kiểu khác ghi null (patch: xoá key) / bỏ qua (create)
        if (f.type === 'CHECKBOX') out[f.key] = false
        else if (ctx.mode === 'patch') out[f.key] = null
        continue
      }
      const r = def.zod(f, ctx).safeParse(raw)
      if (!r.success) {
        for (const iss of r.error.issues) zctx.addIssue({ code: 'custom', path: [f.key, ...iss.path], message: iss.message })
        continue
      }
      out[f.key] = r.data
    }
    return out
  }) as unknown as ZodType<IssueValues>
}

/** Bỏ các key có giá trị null (patch dùng null để xoá) — dùng khi gộp vào values cũ. */
export function mergeValues(prev: IssueValues, patch: IssueValues): IssueValues {
  const next: IssueValues = { ...prev }
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete next[k]
    else next[k] = v
  }
  return next
}
