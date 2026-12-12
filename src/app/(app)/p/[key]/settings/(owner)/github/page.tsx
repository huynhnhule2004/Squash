import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { cookies } from 'next/headers'
import { GithubSettingsForm } from '@/components/projects/github-settings-form'
import { GITHUB_ALLOWED_COOKIE, getGithubSettings } from '@/lib/services/github'
import { loadProjectContext } from '@/lib/services/project-context'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav')
  return { title: t('github') }
}

// D47 + D59 — layout (owner) đã chặn Member bằng 404 thật; service vẫn tự kiểm Owner.
export default async function GithubSettingsPage({ params }: PageProps<'/p/[key]/settings/github'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  const s = await getGithubSettings(ctx.user, ctx.project.key, (await cookies()).get(GITHUB_ALLOWED_COOKIE)?.value)
  return <GithubSettingsForm projectKey={ctx.project.key} initial={s} archived={ctx.readOnly} />
}
