import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { MembersManager } from '@/components/projects/members-manager'
import { listMembers } from '@/lib/services/members'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('members')
  return { title: t('title') }
}

export default async function MembersPage({ params }: PageProps<'/p/[key]/settings/members'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const data = await listMembers(ctx.user, ctx.project.key)
  return (
    <MembersManager
      projectKey={ctx.project.key}
      currentUserId={ctx.user.id}
      now={new Date().toISOString()}
      canManage={ctx.isOwner && !ctx.readOnly}
      members={data.members.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() }))}
      pendingInvites={data.pendingInvites.map((i) => ({ id: i.id, email: i.email, role: i.role }))}
      awaitingApproval={data.awaitingApproval.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        claimedName: i.claimedBy?.name ?? '',
      }))}
    />
  )
}
