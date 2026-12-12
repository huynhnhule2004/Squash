import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { ArchiveIcon, FileUpIcon, FolderOpenIcon, PlusIcon, SettingsIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { countMyClaimedInvites } from '@/lib/services/invites'
import { listProjectsWithStats } from '@/lib/services/projects'
import { requireUser } from '@/lib/session'

type ProjectRow = Awaited<ReturnType<typeof listProjectsWithStats>>[number]

// Danh sách dự án (SPEC §5): thẻ dự án (tên, key, số bug đang mở, cập nhật gần nhất), nút Tạo dự án.
export default async function HomePage() {
  const user = await requireUser()
  const [projects, claimed] = await Promise.all([listProjectsWithStats(user), countMyClaimedInvites(user.id)])
  const t = await getTranslations('home')
  const active = projects.filter((p) => !p.archivedAt)
  const archived = projects.filter((p) => p.archivedAt)

  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('greeting', { name: user.name })}</p>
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

      {active.length === 0 ? (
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
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((p) => (
            <ProjectCard key={p.id} p={p} />
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <section className="grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <ArchiveIcon className="size-4" /> {t('archivedSection')}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {archived.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

async function ProjectCard({ p }: { p: ProjectRow }) {
  const t = await getTranslations('home')
  const format = await getFormatter()
  return (
    <li>
      <Link
        href={`/p/${p.key}`}
        className="flex h-full flex-col gap-2 rounded-lg border bg-card p-4 transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="line-clamp-2 font-medium break-words" title={p.name}>
              {p.name}
            </div>
            <div className="font-mono text-xs text-muted-foreground">{p.key}</div>
          </div>
          <div className="flex shrink-0 gap-1">
            {p.archivedAt && <Badge variant="secondary">{t('archived')}</Badge>}
            {p.role === 'OWNER' && <Badge variant="outline">{t('roleOwner')}</Badge>}
          </div>
        </div>
        {p.description && <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{t('openCount', { count: p.openCount })}</span>
          <span>{t('updated', { time: format.relativeTime(p.updatedAt) })}</span>
        </div>
      </Link>
      {/* D10: Owner bỏ lưu trữ ở trang Chung — dự án archive không có trong sidebar nên cần lối vào ở đây */}
      {p.archivedAt && p.role === 'OWNER' && (
        <Link
          href={`/p/${p.key}/settings/general`}
          className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          <SettingsIcon className="size-3" /> {t('manageArchived')}
        </Link>
      )}
    </li>
  )
}
