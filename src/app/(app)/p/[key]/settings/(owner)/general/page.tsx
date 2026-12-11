import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ProjectGeneralForm } from '@/components/projects/project-general-form'
import { getProject } from '@/lib/services/projects'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav')
  return { title: t('general') }
}

export default async function GeneralSettingsPage({ params }: PageProps<'/p/[key]/settings/general'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (!ctx.isOwner) notFound()
  const p = await getProject(ctx.user, ctx.project.key)
  return (
    <ProjectGeneralForm
      projectKey={p.key}
      initial={{ name: p.name, description: p.description ?? '' }}
      archived={!!p.archivedAt}
    />
  )
}
