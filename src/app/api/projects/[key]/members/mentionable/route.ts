import { handler } from '@/lib/api'
import { mentionableMembers } from '@/lib/services/posts'

type P = { key: string }

/** GET thành viên để gợi ý khi gõ "@" (D52) — mọi thành viên; người ngoài 404. */
export const GET = handler<P>(async ({ user, params }) => ({ items: await mentionableMembers(user, params.key) }))
