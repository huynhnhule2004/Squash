import 'server-only'
import { prisma } from '@/lib/db'

/**
 * Xử lý lời mời đang chờ của email khi user đăng ký / đăng nhập.
 * D31: email đã xác minh (Google) → thành ProjectMember ngay + xoá invite.
 *      email chưa xác minh (mật khẩu) → chỉ đánh dấu "chờ Owner duyệt" (claimedById), không vào dự án.
 * Idempotent: gọi lại không lỗi, không tạo trùng.
 */
export async function acceptPendingInvites(userId: string, email: string): Promise<{ joined: number; claimed: number }> {
  const normalized = email.trim().toLowerCase()
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { emailVerified: true, email: true, disabledAt: true } })
    // D60: tài khoản bị khoá không tự vào dự án qua lời mời
    if (!user || user.email !== normalized || user.disabledAt) return { joined: 0, claimed: 0 }
    const invites = await tx.projectInvite.findMany({ where: { email: normalized } })
    if (invites.length === 0) return { joined: 0, claimed: 0 }

    if (user.emailVerified) {
      await tx.projectMember.createMany({
        data: invites.map((i) => ({ projectId: i.projectId, userId, role: i.role })),
        skipDuplicates: true,
      })
      await tx.projectInvite.deleteMany({ where: { id: { in: invites.map((i) => i.id) } } })
      return { joined: invites.length, claimed: 0 }
    }

    const toClaim = invites.filter((i) => i.claimedById !== userId)
    if (toClaim.length) {
      await tx.projectInvite.updateMany({
        where: { id: { in: toClaim.map((i) => i.id) } },
        data: { claimedById: userId, claimedAt: new Date() },
      })
    }
    return { joined: 0, claimed: toClaim.length }
  })
}

/** Số lời mời user đang chờ Owner duyệt (để hiện thông báo ở trang chủ). */
export async function countMyClaimedInvites(userId: string) {
  return prisma.projectInvite.count({ where: { claimedById: userId } })
}
