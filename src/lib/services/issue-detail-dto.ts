import 'server-only'
import type { Actor } from '@/lib/permissions'
import { getIssue } from './issues'

/** Chi tiết bug dạng JSON-an-toàn (Date → ISO) cho Client Component. */
export async function getIssueDetailDto(actor: Actor & { id: string }, key: string, number: number) {
  const d = await getIssue(actor, key, number)
  return {
    project: d.project,
    role: d.role,
    canDelete: d.canDelete,
    currentUserId: actor.id,
    issue: { ...d.issue, createdAt: d.issue.createdAt.toISOString(), updatedAt: d.issue.updatedAt.toISOString() },
    github: d.github,
    reporter: d.reporter,
    fields: d.fields.map((f) => ({ ...f, archivedAt: f.archivedAt ? new Date(f.archivedAt).toISOString() : null })),
    statuses: d.statuses,
    members: d.members,
    attachments: d.attachments.map((a) => ({
      id: a.id,
      url: a.url,
      fileName: a.fileName,
      mimeType: a.mimeType,
      fieldKey: a.fieldKey,
    })),
    comments: d.comments.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    activities: d.activities.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
  }
}
