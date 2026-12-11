import { getTranslations } from 'next-intl/server'
import { SettingsTabs } from '@/components/projects/settings-tabs'
import { loadProjectContext } from '@/lib/services/project-context'

export default async function SettingsLayout({ children, params }: LayoutProps<'/p/[key]/settings'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const t = await getTranslations('nav')
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4">
      <div>
        <p className="font-mono text-xs text-muted-foreground">{ctx.project.key}</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {ctx.project.name} · {t('projectSettings')}
        </h1>
      </div>
      <SettingsTabs projectKey={ctx.project.key} isOwner={ctx.isOwner} />
      {children}
    </div>
  )
}
