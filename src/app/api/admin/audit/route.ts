import { handler } from '@/lib/api'
import { listAudit } from '@/lib/services/admin'
import { z } from '@/lib/validators/zod-i18n'

/** GET ?page= — nhật ký thao tác super admin. D60 */
export const GET = handler(async ({ user, searchParams }) =>
  listAudit(user, z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(searchParams).page),
)
