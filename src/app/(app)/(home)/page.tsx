import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { FileUpIcon, FolderOpenIcon, PlusIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { MemberAvatar } from '@/components/common/member-avatar'
import { ProjectTable } from '@/components/home/project-table'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { countMyClaimedInvites } from '@/lib/services/invites'
import { homeFeed, listProjectsWithStats } from '@/lib/services/projects'
import { requireUser } from '@/lib/session'

// Trang chủ (SPEC §5, D56): bảng dự án (tìm / lọc vai trò / sắp xếp) + cột phải "Giao cho tôi" và "Bug mới nhất".
export default async function HomePage() {
  const user = await requireUser()
  const [projects, claimed, feed] = await Promise.all([listProjectsWithStats(user), countMyClaimedInvites(user.id), homeFeed(user)])
  const t = await getTranslations('home')
  const format = await getFormatter()
  const active = projects.filter((p) => !p.archivedAt)
  const withMine = active.filter((p) => p.mineCount > 0).length
  const rows = projects.map((p) => ({ ...p, archivedAt: p.archivedAt?.toISOString() ?? null, updatedAt: p.updatedAt.toISOString() }))

  return (
    <div className="mx-auto grid w-full max-w-[1400px] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-0.5">
          <h1 className="text-2xl font-semibold tracking-tight">{t('greeting', { name: user.name })}</h1>
          <p className="text-sm text-muted-foreground">
            {t.rich('greetingAssigned', {
              count: feed.assignedTotal,
              projects: withMine,
              b: (chunks) => <b className="font-semibold text-foreground">{chunks}</b>,
            })}
          </p>
        </div>
        {active.length > 0 && (
          <Button asChild>
            <Link href="/projects/new">
              <PlusIcon /> {t('createProject')}
            </Link>
          </Button>
        )}
      </div>

      {claimed > 0 && (
        <Alert>
          <AlertDescription>{t('awaitingApproval', { count: claimed })}</AlertDescription>
        </Alert>
      )}

      {active.length === 0 && projects.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
          <FolderOpenIcon className="size-10 text-muted-foreground" />
          <h2 className="font-medium">{t('emptyTitle')}</h2>
          <p className="max-w-md text-sm text-muted-foreground">{t('emptyDescription')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/projects/new">
                <PlusIcon /> {t('createProject')}
              </Link>
            </Button>
            {/* SPEC §5: trống → nút tạo + import (tạo dự án rồi vào thẳng wizard import) */}
            <Button asChild variant="outline">
              <Link href="/projects/new?next=import">
                <FileUpIcon /> {t('createAndImport')}
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <ProjectTable projects={rows} />
          <aside className="grid content-start gap-4">
            <FeedCard title={t('assignedTitle')} count={feed.assignedTotal} empty={t('assignedEmpty')}>
              {feed.assigned.map((i) => (
                <li key={i.code}>
                  <Link href={i.href} className="flex items-start gap-2.5 px-4 py-2.5 text-[13px] hover:bg-muted">
                    <span className="mt-0.5 w-16 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{i.code}</span>
                    <span className="line-clamp-2 min-w-0 flex-1">{i.title}</span>
                    <ColorBadge color={i.status.color} className="shrink-0">
                      {i.status.name}
                    </ColorBadge>
                  </Link>
                </li>
              ))}
            </FeedCard>
            <FeedCard title={t('latestTitle')} hint={t('latestHint')} empty={t('latestEmpty')}>
              {feed.latest.map((i) => (
                <li key={i.code}>
                  <Link href={i.href} className="flex items-center gap-2.5 px-4 py-2 text-[13px] hover:bg-muted" title={`${i.code} · ${i.projectName}`}>
                    <MemberAvatar id={i.reporter.id} name={i.reporter.name} image={i.reporter.image} />
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{format.dateTime(i.createdAt, { day: '2-digit', month: '2-digit' })}</span>
                  </Link>
                </li>
              ))}
            </FeedCard>
          </aside>
        </div>
      )}
    </div>
  )
}

async function FeedCard({
  title,
  count,
  hint,
  empty,
  children,
}: {
  title: string
  count?: number
  hint?: string
  empty: string
  children: React.ReactNode[]
}) {
  return (
    <section className="overflow-hidden rounded-lg border bg-card" aria-label={title}>
      <h2 className="flex items-baseline gap-2 border-b px-4 py-3 text-sm font-semibold">
        {title}
        {count !== undefined && <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>}
        {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      </h2>
      {children.length ? <ul className="py-1">{children}</ul> : <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{empty}</p>}
    </section>
  )
}
