import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { IssueForm } from '@/components/issues/issue-form'
import { getIssueFormData } from '@/lib/services/issues'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('issues')
  return { title: t('newTitle') }
}

export default async function NewIssuePage({ params }: PageProps<'/p/[key]/new'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const data = await getIssueFormData(ctx.user, ctx.project.key)
  const t = await getTranslations('issues')
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <p className="font-mono text-xs text-muted-foreground">{ctx.project.key}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('newTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('shortcutHint')}</p>
      </div>
      <IssueForm
        projectKey={ctx.project.key}
        fields={data.fields}
        statuses={data.statuses}
        members={data.members}
        currentUserId={ctx.user.id}
        readOnly={ctx.readOnly}
        github={data.github}
      />
    </div>
  )
}
