import { redirect } from 'next/navigation'
import { loadProjectContext } from '@/lib/services/project-context'

export default async function SettingsIndex({ params }: PageProps<'/p/[key]/settings'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  redirect(`/p/${ctx.project.key}/settings/${ctx.isOwner ? 'template' : 'members'}`)
}
