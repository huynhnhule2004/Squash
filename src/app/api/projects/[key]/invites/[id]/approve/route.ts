import { handler } from '@/lib/api'
import * as members from '@/lib/services/members'

type P = { key: string; id: string }

/** D31: Owner duyệt user mật khẩu đã đăng ký đúng email được mời. */
export const POST = handler<P>(async ({ user, params }) => members.approveInvite(user, params.key, params.id))
