'use client'

import Link from 'next/link'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { ArrowUpDownIcon, SearchIcon, SettingsIcon } from 'lucide-react'
import { ProjectAvatar } from '@/components/layout/project-avatar'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { normalizeVi } from '@/lib/search/normalize'
import { cn } from '@/lib/utils'

export type HomeProject = {
  id: string
  key: string
  name: string
  description: string | null
  archivedAt: string | null
  role: 'OWNER' | 'MEMBER'
  openCount: number
  mineCount: number
  updatedAt: string
}

type Sort = 'updated' | 'open' | 'name'
type RoleFilter = 'all' | 'OWNER' | 'MEMBER'

// D56: trang chủ dạng bảng — tìm (không dấu), lọc vai trò, sắp xếp; số 0 hiện "—" để dự án có bug nổi lên.
export function ProjectTable({ projects }: { projects: HomeProject[] }) {
  const t = useTranslations('home')
  const format = useFormatter()
  const [q, setQ] = useState('')
  const [role, setRole] = useState<RoleFilter>('all')
  const [sort, setSort] = useState<Sort>('updated')

  const rows = useMemo(() => {
    const nq = normalizeVi(q.trim())
    const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true })
    return projects
      .filter((p) => role === 'all' || p.role === role)
      .filter((p) => !nq || normalizeVi(`${p.name} ${p.key}`).includes(nq))
      .sort((a, b) =>
        sort === 'name'
          ? collator.compare(a.name, b.name)
          : sort === 'open'
            ? b.openCount - a.openCount || collator.compare(a.name, b.name)
            : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
  }, [projects, q, role, sort])

  const counts = { all: projects.length, OWNER: projects.filter((p) => p.role === 'OWNER').length, MEMBER: projects.filter((p) => p.role === 'MEMBER').length }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('findProject')}
            aria-label={t('findProject')}
            className="h-8 pl-8 text-[13px]"
          />
        </div>
        <div role="group" aria-label={t('colRole')} className="flex items-center rounded-md border bg-muted/60 p-0.5">
          {(['all', 'OWNER', 'MEMBER'] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={role === r}
              onClick={() => setRole(r)}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                role === r && 'bg-background font-medium text-foreground shadow-sm dark:bg-input/60',
              )}
            >
              {r === 'all' ? t('filterAll') : r === 'OWNER' ? t('filterOwner') : t('filterMember')}
              {r === 'all' && <span className="text-xs text-muted-foreground tabular-nums">{counts.all}</span>}
            </button>
          ))}
        </div>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger size="sm" aria-label={t('sortLabel')} className="ml-auto h-8 border-transparent shadow-none hover:bg-muted dark:bg-transparent">
            <ArrowUpDownIcon className="size-3.5" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="updated">{t('sortUpdated')}</SelectItem>
            <SelectItem value="open">{t('sortOpen')}</SelectItem>
            <SelectItem value="name">{t('sortName')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full table-fixed text-[13px]">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="h-8 px-3 text-left font-medium">
                {t('colProject')}
              </th>
              <th scope="col" className="hidden w-24 px-2 text-left font-medium sm:table-cell">
                {t('colRole')}
              </th>
              <th scope="col" className="w-20 px-2 text-right font-medium">
                {t('colOpen')}
              </th>
              <th scope="col" className="hidden w-28 px-2 text-right font-medium md:table-cell">
                {t('colMine')}
              </th>
              <th scope="col" className="hidden w-28 px-3 text-right font-medium sm:table-cell">
                {t('colUpdated')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  {t('noProjectMatch')}
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr key={p.id} className="group relative border-t first:border-t-0 hover:bg-muted">
                  <td className="px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <ProjectAvatar name={p.name} projectKey={p.key} className="size-8 rounded-md text-sm" />
                      <div className="grid min-w-0">
                        <span className="flex min-w-0 items-baseline gap-2">
                          {/* link phủ cả dòng (after:inset-0) — một điểm Tab, đọc được bằng trình đọc màn hình */}
                          <Link
                            href={`/p/${p.key}`}
                            title={p.name}
                            className="truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                          >
                            {p.name}
                          </Link>
                          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{p.key}</span>
                          {p.archivedAt && <Badge variant="secondary">{t('archived')}</Badge>}
                        </span>
                        {p.description && <span className="truncate text-xs text-muted-foreground">{p.description}</span>}
                        {p.archivedAt && p.role === 'OWNER' && (
                          // D10: dự án lưu trữ không có ở sidebar → lối vào cài đặt ở đây
                          <Link
                            href={`/p/${p.key}/settings/general`}
                            className="relative z-10 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                          >
                            <SettingsIcon className="size-3" /> {t('manageArchived')}
                          </Link>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-2 sm:table-cell">
                    <Badge variant="outline" className="font-normal">
                      {p.role === 'OWNER' ? t('roleOwner') : t('roleMember')}
                    </Badge>
                  </td>
                  <td className="px-2 text-right text-sm font-medium tabular-nums">{p.openCount ? format.number(p.openCount) : <Dash />}</td>
                  <td className="hidden px-2 text-right md:table-cell">
                    {p.mineCount ? (
                      <span className="inline-flex h-5 min-w-6 items-center justify-center rounded-full bg-primary/12 px-1.5 text-xs font-medium text-primary tabular-nums dark:bg-primary/20">
                        {p.mineCount}
                      </span>
                    ) : (
                      <Dash />
                    )}
                  </td>
                  <td className="hidden px-3 text-right text-xs text-muted-foreground sm:table-cell" title={format.dateTime(new Date(p.updatedAt), 'dateTime')}>
                    {format.relativeTime(new Date(p.updatedAt))}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Dash() {
  return (
    <span className="text-muted-foreground/50" aria-label="0">
      —
    </span>
  )
}
