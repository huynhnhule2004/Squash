import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ImportWizard } from '@/components/import/import-wizard'
import { getTemplate } from '@/lib/services/fields'
import { listPresets } from '@/lib/services/import'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('import')
  return { title: t('title') }
}

export default async function ImportPage({ params }: PageProps<'/p/[key]/import'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (!ctx.isOwner || ctx.readOnly) notFound()
  const [template, presets, t] = await Promise.all([
    getTemplate(ctx.user, ctx.project.key),
    listPresets(ctx.user, ctx.project.key),
    getTranslations('import'),
  ])
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4">
      <div>
        <p className="font-mono text-xs text-muted-foreground">{ctx.project.key}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      <ImportWizard
        projectKey={ctx.project.key}
        fields={template.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, required: f.required, options: f.options.map((o) => o.value) }))}
        statuses={template.statuses.map((s) => ({ id: s.id, name: s.name, color: s.color }))}
        presets={presets.map((p) => ({ id: p.id, name: p.name, mapping: p.mapping }))}
      />
    </div>
  )
}
