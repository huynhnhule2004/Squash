'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { FileUpIcon, FolderIcon, ListIcon, PlusIcon, SettingsIcon, UsersIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SidebarProject = { id: string; key: string; name: string; role?: 'OWNER' | 'MEMBER' }

function NavLink({
  href,
  active,
  onNavigate,
  children,
}: {
  href: string
  active: boolean
  onNavigate?: () => void
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        active && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
      )}
    >
      {children}
    </Link>
  )
}

/** Sidebar trái (SPEC §5): danh sách dự án + cài đặt dự án hiện tại. */
export function SidebarNav({ projects, onNavigate }: { projects: SidebarProject[]; onNavigate?: () => void }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const currentKey = pathname.match(/^\/p\/([^/]+)/)?.[1]?.toUpperCase()
  const current = projects.find((p) => p.key === currentKey)

  return (
    <nav className="grid gap-4 p-3 text-sm">
      <div className="grid gap-1">
        <div className="flex items-center justify-between px-2 pb-1">
          <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('projects')}</span>
          <Link
            href="/projects/new"
            onClick={onNavigate}
            aria-label={t('newProject')}
            title={t('newProject')}
            className="rounded p-0.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <PlusIcon className="size-4" />
          </Link>
        </div>
        {projects.length === 0 ? (
          <p className="px-2 py-1.5 text-muted-foreground">{t('noProjects')}</p>
        ) : (
          projects.map((p) => (
            <NavLink key={p.id} href={`/p/${p.key}`} active={p.key === currentKey} onNavigate={onNavigate}>
              <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{p.name}</span>
              <span className="ml-auto font-mono text-xs text-muted-foreground">{p.key}</span>
            </NavLink>
          ))
        )}
      </div>

      {current && (
        <div className="grid gap-1">
          <div className="truncate px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {current.name}
          </div>
          <NavLink href={`/p/${current.key}`} active={pathname === `/p/${current.key}`} onNavigate={onNavigate}>
            <ListIcon className="size-4 shrink-0 text-muted-foreground" /> {t('bugs')}
          </NavLink>
          {current.role === 'OWNER' && (
            <>
              <NavLink
                href={`/p/${current.key}/import`}
                active={pathname.startsWith(`/p/${current.key}/import`)}
                onNavigate={onNavigate}
              >
                <FileUpIcon className="size-4 shrink-0 text-muted-foreground" /> {t('import')}
              </NavLink>
              <NavLink
                href={`/p/${current.key}/settings/template`}
                active={pathname.startsWith(`/p/${current.key}/settings`) && !pathname.endsWith('/members')}
                onNavigate={onNavigate}
              >
                <SettingsIcon className="size-4 shrink-0 text-muted-foreground" /> {t('projectSettings')}
              </NavLink>
            </>
          )}
          <NavLink
            href={`/p/${current.key}/settings/members`}
            active={pathname === `/p/${current.key}/settings/members`}
            onNavigate={onNavigate}
          >
            <UsersIcon className="size-4 shrink-0 text-muted-foreground" /> {t('members')}
          </NavLink>
        </div>
      )}
    </nav>
  )
}
