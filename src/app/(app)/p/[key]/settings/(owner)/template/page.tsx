import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { TemplateBuilder } from '@/components/template/template-builder'
import { getTemplate } from '@/lib/services/fields'
import { listMemberOptions } from '@/lib/services/members'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('template')
  return { title: t('title') }
}

export default async function TemplatePage({ params }: PageProps<'/p/[key]/settings/template'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (!ctx.isOwner) notFound()
  const [template, members] = await Promise.all([
    getTemplate(ctx.user, ctx.project.key, { includeArchived: true }),
    listMemberOptions(ctx.project.id),
  ])
  return (
    <TemplateBuilder
      projectKey={ctx.project.key}
      readOnly={ctx.readOnly}
      fields={template.fields.map((f) => ({ ...f, archivedAt: f.archivedAt ? new Date(f.archivedAt).toISOString() : null }))}
      statuses={template.statuses}
      members={members}
    />
  )
}
