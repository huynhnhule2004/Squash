import { CommandPalette } from '@/components/layout/command-palette'
import { JobsIndicator } from '@/components/layout/jobs-indicator'
import { Logo } from '@/components/layout/logo'
import { MobileSidebar } from '@/components/layout/mobile-sidebar'
import { NotificationBell } from '@/components/layout/notification-bell'
import { SidebarNav } from '@/components/layout/sidebar'
import { UserMenu } from '@/components/layout/user-menu'
import { isSuperadmin } from '@/lib/admin'
import { hasPasswordLogin } from '@/lib/services/users'
import { listMyProjects } from '@/lib/services/projects'
import { requireUser } from '@/lib/session'

// Bố cục chung (SPEC §5): sidebar trái + thanh trên có menu tài khoản.
// Ô tìm toàn cục / Ctrl+K thuộc GĐ4.
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const user = await requireUser()
  const [projects, hasPassword] = await Promise.all([listMyProjects(user.id), hasPasswordLogin(user.id)])

  return (
    <div className="flex min-h-dvh">
      {/* D56: sidebar 232px cố định từ lg; dưới lg là sheet trượt (MobileSidebar) */}
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground lg:flex">
        <div className="flex h-12 shrink-0 items-center px-4">
          <Logo />
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <SidebarNav projects={projects} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[calc(3rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b bg-background/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4">
          <MobileSidebar projects={projects} />
          <div className="lg:hidden">
            <Logo compact />
          </div>
          <div className="flex min-w-0 flex-1 justify-end sm:justify-start">
            <CommandPalette />
          </div>
          <div className="flex items-center gap-1.5">
            <JobsIndicator />
            <NotificationBell />
            <UserMenu user={{ name: user.name, email: user.email, image: user.image }} isAdmin={isSuperadmin(user)} hasPassword={hasPassword} />
          </div>
        </header>
        <main className="flex-1 px-4 py-5 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] sm:px-6">{children}</main>
      </div>
    </div>
  )
}
