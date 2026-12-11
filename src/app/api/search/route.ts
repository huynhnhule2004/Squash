import { handler } from '@/lib/api'
import { globalSearch } from '@/lib/services/search'
import { z } from '@/lib/validators/zod-i18n'

const query = z.object({ q: z.string().max(200).default('') })

/** GET /api/search?q= — tìm toàn cục, tối đa 30 kết quả (SPEC §6). */
export const GET = handler(async ({ user, searchParams }) => {
  const { q } = query.parse(searchParams)
  return { items: await globalSearch(user, q) }
})
