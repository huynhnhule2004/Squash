import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRightIcon } from 'lucide-react'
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
    <div className="mx-auto grid w-full max-w-6xl gap-4">
      <div className="grid gap-1">
        <nav aria-label="breadcrumb" className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Link href={`/p/${ctx.project.key}`} className="truncate hover:text-foreground">
            {ctx.project.name}
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden />
          <span>{t('newTitle')}</span>
        </nav>
        <h1 className="text-2xl font-semibold tracking-tight">{t('newTitle')}</h1>
        <p className="text-xs text-muted-foreground">{t('newSubtitle')}</p>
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
