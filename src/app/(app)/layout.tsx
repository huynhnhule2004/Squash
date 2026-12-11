import { CommandPalette } from '@/components/layout/command-palette'
import { Logo } from '@/components/layout/logo'
import { MobileSidebar } from '@/components/layout/mobile-sidebar'
import { SidebarNav } from '@/components/layout/sidebar'
import { UserMenu } from '@/components/layout/user-menu'
import { listMyProjects } from '@/lib/services/projects'
import { requireUser } from '@/lib/session'

// Bố cục chung (SPEC §5): sidebar trái + thanh trên có menu tài khoản.
// Ô tìm toàn cục / Ctrl+K thuộc GĐ4.
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const user = await requireUser()
  const projects = await listMyProjects(user.id)

  return (
    <div className="flex min-h-svh">
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Logo />
        </div>
        <SidebarNav projects={projects} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 border-b px-4">
          <MobileSidebar projects={projects} />
          <div className="md:hidden">
            <Logo />
          </div>
          <div className="flex min-w-0 flex-1 justify-center px-2">
            <CommandPalette />
          </div>
          <div className="flex items-center gap-2">
            <UserMenu user={{ name: user.name, email: user.email, image: user.image }} />
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  )
}
