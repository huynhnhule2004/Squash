import { handler } from '@/lib/api'
import { markAllNotificationsRead } from '@/lib/services/notifications'

export const POST = handler(async ({ user }) => markAllNotificationsRead(user))
