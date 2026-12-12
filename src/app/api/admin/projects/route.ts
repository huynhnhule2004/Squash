import { handler } from '@/lib/api'
import { listProjects } from '@/lib/services/admin'
import { adminProjectsQuery } from '@/lib/validators/admin'

/** GET ?q=&noOwner=1&page= — dự án + Owner + số thành viên / bug (không có nội dung bug). D60 */
export const GET = handler(async ({ user, searchParams }) => listProjects(user, adminProjectsQuery.parse(searchParams)))
