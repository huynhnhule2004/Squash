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
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t('toggleSidebar')}>
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-64 flex-col bg-sidebar p-0" closeLabel={tCommon('close')}>
        <SheetHeader className="border-b">
          <SheetTitle>{tCommon('appName')}</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarNav projects={projects} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
