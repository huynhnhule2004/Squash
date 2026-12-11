import 'server-only'
import { prisma } from '@/lib/db'

// D47: tách riêng để fields.ts / issues.ts dùng mà không import vòng với services/github.ts.
/** Dự án đã nối repo chưa (cho mọi thành viên — chỉ boolean + tên repo, không có token). */
export async function githubInfo(projectId: string): Promise<{ connected: boolean; repo: string | null }> {
  const p = await prisma.project.findUnique({
    where: { id: projectId },
    select: { githubRepo: true, githubTokenEnc: true },
  })
  const connected = !!(p?.githubRepo && p.githubTokenEnc)
  return { connected, repo: connected ? (p?.githubRepo ?? null) : null }
}
