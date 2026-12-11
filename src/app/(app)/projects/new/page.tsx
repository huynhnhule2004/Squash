import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { NewProjectForm } from '@/components/projects/new-project-form'
import { listMyProjects } from '@/lib/services/projects'
import { requireUser } from '@/lib/session'
import { listBuiltinTemplates } from '@/lib/templates'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('projects')
  return { title: t('newTitle') }
}

export default async function NewProjectPage() {
  const user = await requireUser()
  const [projects, locale, t] = await Promise.all([listMyProjects(user.id), getLocale(), getTranslations('projects')])
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('newTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('newSubtitle')}</p>
      </div>
      <NewProjectForm templates={listBuiltinTemplates(locale)} projects={projects} />
    </div>
  )
}
