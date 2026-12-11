import 'server-only'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'

export type Actor = { id: string }

export type ProjectAccess = {
  project: { id: string; key: string; name: string; archivedAt: Date | null }
  role: 'OWNER' | 'MEMBER'
}

/**
 * Kiểm tra actor là thành viên dự án `key`. Không phải thành viên (hoặc dự án không tồn tại) → 404 (SPEC §4.2).
 * `write: true` → dự án đã archive thì 409 PROJECT_ARCHIVED (D10).
 */
export async function requireMember(actor: Actor, key: string, opts: { write?: boolean } = {}): Promise<ProjectAccess> {
  const normalized = String(key ?? '').toUpperCase()
  if (!/^[A-Z][A-Z0-9]{1,5}$/.test(normalized)) throw AppError.notFound()
  const m = await prisma.projectMember.findFirst({
    where: { userId: actor.id, project: { key: normalized } },
    select: { role: true, project: { select: { id: true, key: true, name: true, archivedAt: true } } },
  })
  if (!m) throw AppError.notFound()
  if (opts.write && m.project.archivedAt) throw AppError.archived()
  return { project: m.project, role: m.role }
}

/** Như requireMember nhưng phải là OWNER — thành viên thường → 403. */
export async function requireOwner(actor: Actor, key: string, opts: { write?: boolean } = {}): Promise<ProjectAccess> {
  const access = await requireMember(actor, key, opts)
  if (access.role !== 'OWNER') throw AppError.forbidden()
  return access
}
