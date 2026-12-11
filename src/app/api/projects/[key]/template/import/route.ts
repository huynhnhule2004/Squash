import { handler } from '@/lib/api'
import * as templates from '@/lib/services/templates'

type P = { key: string }

/** Nhập template JSON (D12: gộp, bỏ qua key đã có). Body = nội dung file JSON. */
export const POST = handler<P>(async ({ user, params, json, locale }) =>
  templates.importTemplate(user, params.key, await json(), locale),
)
