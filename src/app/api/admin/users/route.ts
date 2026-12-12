import { handler } from '@/lib/api'
import { listUsers } from '@/lib/services/admin'
import { adminUsersQuery } from '@/lib/validators/admin'

/** GET ?q=&status=all|active|disabled&page= — danh sách người dùng (super admin; khác → 404). D60 */
export const GET = handler(async ({ user, searchParams }) => listUsers(user, adminUsersQuery.parse(searchParams)))
