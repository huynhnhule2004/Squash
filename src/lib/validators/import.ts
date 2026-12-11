import { FIELD_TYPES } from '@/lib/fields/types'
import { z } from './zod-i18n'

/** Cấu hình map (SPEC §3 ImportPreset.mapping + mở rộng cho wizard). */
export const importMapping = z.object({
  /** header → '__sys:title' | '__sys:status' | '__sys:assignee' | fieldKey | '__skip' | '__new' */
  columns: z.record(z.string(), z.string().max(100)),
  /** đích → { giá trị thô: option / statusId / '__new' } */
  values: z.record(z.string(), z.record(z.string(), z.string().max(200))).default({}),
  /** cột '__new' → kiểu trường mới */
  newFields: z.record(z.string(), z.object({ label: z.string().trim().min(1).max(100), type: z.enum(FIELD_TYPES) })).default({}),
  /** ghi tên sheet vào trường (vd Screen) */
  sheetField: z.string().max(100).nullable().default(null),
})
export type ImportMapping = z.infer<typeof importMapping>

export const importSelection = z.object({
  fileId: z.string().min(1).max(64),
  sheets: z.array(z.string().max(200)).min(1).max(100),
  headerRow: z.number().int().min(0).max(1000).default(0),
  /** Dòng tiêu đề riêng cho từng sheet (chọn nhiều sheet); thiếu → tự đoán */
  headerRows: z.record(z.string().max(200), z.number().int().min(0).max(1000)).optional(),
  mapping: importMapping,
  /** D46: chế độ "giữ nguyên cột của file" — ô trống ở trường bắt buộc của template không chặn dòng */
  keepColumns: z.boolean().optional(),
})
export type ImportSelection = z.infer<typeof importSelection>

export const importCommitInput = importSelection.extend({
  /** 'skip' = bỏ dòng lỗi; 'blank' = nhập kèm trường trống (bỏ giá trị lỗi, không kiểm required) */
  onError: z.enum(['skip', 'blank']).default('skip'),
  presetName: z.string().trim().max(100).optional(),
})
export type ImportCommitInput = z.infer<typeof importCommitInput>

export const presetInput = z.object({ name: z.string().trim().min(1).max(100), mapping: importMapping })
