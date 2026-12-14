'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpenIcon, ChevronDownIcon, FileUpIcon, HomeIcon, ListIcon, PlusIcon, SearchIcon, SettingsIcon, UsersIcon } from 'lucide-react'
import { ProjectMenu } from '@/components/projects/project-menu'
import { api } from '@/lib/client/api'
import { normalizeVi } from '@/lib/search/normalize'
import { cn } from '@/lib/utils'
import { ProjectAvatar } from './project-avatar'

export type SidebarProject = { id: string; key: string; name: string; role?: 'OWNER' | 'MEMBER'; openCount?: number }

function NavLink({
  href,
  active,
  onNavigate,
  children,
  title,
}: {
  href: string
  active: boolean
  onNavigate?: () => void
  children: React.ReactNode
  title?: string
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={title}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group/nav flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground transition-colors coarse:h-11',
        'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        'focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none',
        // icon mờ; mục đang chọn: nền accent + icon cam
        '[&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground',
        active && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground [&>svg]:text-sidebar-primary',
      )}
    >
      {children}
    </Link>
  )
}

/** D50: số bài tri thức chưa đọc — tải lại khi đổi trang (mở bài → hết "chưa đọc"). */
function useUnread(key: string | undefined, pathname: string) {
  const [state, setState] = useState<{ key?: string; count: number }>({ count: 0 })
  useEffect(() => {
    if (!key) return
    const ctrl = new AbortController()
    api<{ count: number }>(`/api/projects/${key}/posts/unread`, { signal: ctrl.signal })
      .then((r) => setState({ key, count: r.count }))
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [key, pathname])
  return state.key === key ? state.count : 0
}

const COLLAPSE_KEY = 'squash.sidebar.projectsCollapsed'

/**
 * Sidebar trái (SPEC §5, D56): menu của dự án đang mở ở trên; danh sách mọi dự án ở dưới — thu gọn được,
 * tìm được (không dấu), cuộn trong khung riêng nên không đẩy menu dự án đi mất.
 */
export function SidebarNav({ projects, onNavigate }: { projects: SidebarProject[]; onNavigate?: () => void }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const currentKey = pathname.match(/^\/p\/([^/]+)/)?.[1]?.toUpperCase()
  const current = projects.find((p) => p.key === currentKey)
  const unread = useUnread(current?.key, pathname)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(false)

  // nhớ trạng thái thu gọn theo trình duyệt (tiện ích cá nhân, không cần lưu server)
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1')
      } catch {
        // chế độ riêng tư / chặn storage → mặc định mở
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])
  function toggleCollapsed() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1')
      } catch {
        // bỏ qua
      }
      return !c
    })
  }

  const filtered = useMemo(() => {
    const q = normalizeVi(query.trim())
    if (!q) return projects
    return projects.filter((p) => normalizeVi(`${p.name} ${p.key}`).includes(q))
  }, [projects, query])

  // Danh sách dự án cuộn riêng → đưa dự án đang mở vào tầm nhìn (chỉ cuộn khung danh sách, không cuộn trang)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = listRef.current
    const el = box?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!box || !el) return
    if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2
  }, [currentKey, collapsed])

  const showSearch = projects.length > 6

  return (
    <nav className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3 text-sm">
      <NavLink href="/" active={pathname === '/'} onNavigate={onNavigate}>
        <HomeIcon /> {t('allProjects')}
      </NavLink>

      {current && (
        <div className="grid min-w-0 gap-0.5" aria-label={t('currentProject')} role="group">
          <div className="flex min-w-0 items-center gap-2 px-2 pt-1 pb-1.5" title={`${current.name} · ${current.key}`}>
            <ProjectAvatar name={current.name} projectKey={current.key} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{current.name}</span>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{current.key}</span>
          </div>
          <NavLink href={`/p/${current.key}`} active={pathname === `/p/${current.key}` || /^\/p\/[^/]+\/\d+$/.test(pathname) || pathname.endsWith('/new')} onNavigate={onNavigate}>
            <ListIcon /> <span className="flex-1 truncate">{t('bugs')}</span>
            {!!current.openCount && (
              <span className="text-[11px] text-muted-foreground tabular-nums" title={t('openBugs', { count: current.openCount })}>
                {current.openCount}
              </span>
            )}
          </NavLink>
          <NavLink href={`/p/${current.key}/knowledge`} active={pathname.startsWith(`/p/${current.key}/knowledge`)} onNavigate={onNavigate}>
            <BookOpenIcon /> <span className="flex-1 truncate">{t('knowledge')}</span>
            {unread > 0 && (
              <span
                className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums"
                aria-label={t('unreadCount', { count: unread })}
                title={t('unreadCount', { count: unread })}
                data-testid="knowledge-unread"
              >
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </NavLink>
          {current.role === 'OWNER' && (
            <>
              <NavLink href={`/p/${current.key}/import`} active={pathname.startsWith(`/p/${current.key}/import`)} onNavigate={onNavigate}>
                <FileUpIcon /> <span className="truncate">{t('import')}</span>
              </NavLink>
              <NavLink
                href={`/p/${current.key}/settings/template`}
                active={pathname.startsWith(`/p/${current.key}/settings`) && !pathname.endsWith('/members')}
                onNavigate={onNavigate}
              >
                <SettingsIcon /> <span className="truncate">{t('projectSettings')}</span>
              </NavLink>
            </>
          )}
          <NavLink href={`/p/${current.key}/settings/members`} active={pathname === `/p/${current.key}/settings/members`} onNavigate={onNavigate}>
            <UsersIcon /> <span className="truncate">{t('members')}</span>
          </NavLink>
        </div>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-1 pr-1">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="sidebar-project-list"
            title={t('toggleProjects')}
            className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none coarse:h-10"
          >
            <ChevronDownIcon className={cn('size-3.5 shrink-0 transition-transform', collapsed && '-rotate-90')} />
            <span className="truncate">
              {t('projects')} · {projects.length}
            </span>
          </button>
          <Link
            href="/projects/new"
            onClick={onNavigate}
            aria-label={t('newProject')}
            title={t('newProject')}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none coarse:size-10"
          >
            <PlusIcon className="size-4" />
          </Link>
        </div>

        {!collapsed && (
          <div id="sidebar-project-list" className="flex min-h-0 min-w-0 flex-1 flex-col gap-1">
            {showSearch && (
              <label className="relative mx-0.5 block">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <span className="sr-only">{t('findProject')}</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('findProject')}
                  className="h-7 w-full rounded-md border bg-background pr-2 pl-7 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring coarse:h-10 coarse:text-base"
                />
              </label>
            )}
            {projects.length === 0 ? (
              <p className="px-2 py-1.5 text-muted-foreground">{t('noProjects')}</p>
            ) : filtered.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('noProjectMatch')}</p>
            ) : (
              <div
                ref={listRef}
                className="relative grid min-h-0 min-w-0 content-start gap-0.5 overflow-y-auto overscroll-contain"
                data-testid="project-nav"
              >
                {filtered.map((p) => (
                  <div key={p.id} className="group/proj relative min-w-0">
                    <NavLink href={`/p/${p.key}`} active={p.key === currentKey} onNavigate={onNavigate} title={`${p.name} · ${p.key}`}>
                      <ProjectAvatar name={p.name} projectKey={p.key} />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <span
                        className={cn(
                          'shrink-0 font-mono text-[11px] text-muted-foreground',
                          p.role === 'OWNER' && 'group-focus-within/proj:invisible group-hover/proj:invisible coarse:invisible',
                        )}
                      >
                        {p.key}
                      </span>
                    </NavLink>
                    {/* D64: Owner — menu Cài đặt / Đóng / Xoá, hiện khi rê chuột (luôn hiện trên màn cảm ứng) */}
                    {p.role === 'OWNER' && <ProjectMenu projectKey={p.key} name={p.name} onNavigate={onNavigate} />}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  )
}
