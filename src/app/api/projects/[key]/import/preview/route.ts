import { handler } from '@/lib/api'
import { previewImport } from '@/lib/services/import'
import { importSelection } from '@/lib/validators/import'

type P = { key: string }

/** POST { fileId, sheets, headerRow, mapping } → 20 dòng đầu + lỗi + giá trị cần map (SPEC §6). */
export const POST = handler<P>(async ({ user, params, json }) => previewImport(user, params.key, importSelection.parse(await json())))
