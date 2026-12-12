'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { MenuIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { SidebarNav, type SidebarProject } from './sidebar'

/** Sidebar dạng Sheet cho màn hình hẹp (mobile chỉ cần xem được — SPEC §5). */
export function MobileSidebar({ projects }: { projects: SidebarProject[] }) {
  const t = useTranslations('nav')
  const tCommon = useTranslations('common')
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('toggleSidebar')}>
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="flex w-[272px] flex-col bg-sidebar p-0 pb-[env(safe-area-inset-bottom)] text-sidebar-foreground"
        closeLabel={tCommon('close')}
      >
        <SheetHeader className="h-12 justify-center px-4 py-0">
          <SheetTitle className="text-[15px]">{tCommon('appName')}</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col">
          <SidebarNav projects={projects} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
