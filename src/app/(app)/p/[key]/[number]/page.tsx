import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { IssueDetail } from '@/components/issues/issue-detail'
import { isAppError } from '@/lib/errors'
import { getIssueDetailDto } from '@/lib/services/issue-detail-dto'
import { loadProjectContext } from '@/lib/services/project-context'
import { issueNumberSchema } from '@/lib/validators/issues'

async function load(key: string, numberRaw: string) {
  const ctx = await loadProjectContext(key)
  const n = issueNumberSchema.safeParse(numberRaw)
  if (!n.success) notFound()
  try {
    return await getIssueDetailDto(ctx.user, ctx.project.key, n.data)
  } catch (e) {
    if (isAppError(e) && e.code === 'NOT_FOUND') notFound()
    throw e
  }
}

export async function generateMetadata({ params }: PageProps<'/p/[key]/[number]'>): Promise<Metadata> {
  const { key, number } = await params
  const d = await load(key, number)
  return { title: `${d.issue.code} ${d.issue.title}` }
}

export default async function IssuePage({ params }: PageProps<'/p/[key]/[number]'>) {
  const { key, number } = await params
  const data = await load(key, number)
  return (
    <div className="mx-auto w-full max-w-6xl">
      <IssueDetail data={data} />
    </div>
  )
}
