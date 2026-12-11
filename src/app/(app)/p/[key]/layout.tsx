import { getTranslations } from 'next-intl/server'
import { ArchiveIcon } from 'lucide-react'
import { loadProjectContext } from '@/lib/services/project-context'

export default async function ProjectLayout({ children, params }: LayoutProps<'/p/[key]'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const t = await getTranslations('projects')
  return (
    <div className="grid gap-4">
      {ctx.readOnly && (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <ArchiveIcon className="size-4 shrink-0" />
          {t('archivedBanner')}
        </div>
      )}
      {children}
    </div>
  )
}
