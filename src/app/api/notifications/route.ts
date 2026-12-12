import { handler } from '@/lib/api'
import { listNotifications } from '@/lib/services/notifications'

/** GET thông báo của tôi (D52): { unread, items[30] } */
export const GET = handler(async ({ user }) => listNotifications(user))
