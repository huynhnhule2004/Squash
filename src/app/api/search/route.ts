import { handler } from '@/lib/api'
import { searchPosts } from '@/lib/services/posts'
import { globalSearch } from '@/lib/services/search'
import { z } from '@/lib/validators/zod-i18n'

const query = z.object({ q: z.string().max(200).default('') })

/** GET /api/search?q= — tìm toàn cục, tối đa 30 kết quả (SPEC §6). */
export const GET = handler(async ({ user, searchParams }) => {
  const { q } = query.parse(searchParams)
  const [items, posts] = await Promise.all([globalSearch(user, q), searchPosts(user, q)])
  return { items, posts }
})
