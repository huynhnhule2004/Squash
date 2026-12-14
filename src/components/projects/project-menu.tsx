'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArchiveIcon, EllipsisIcon, SettingsIcon, Trash2Icon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { DeleteProjectDialog } from '@/components/projects/delete-project-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api, errorMessage } from '@/lib/client/api'

/** D64: menu "…" cạnh tên dự án ở thanh bên (chỉ Owner): Cài đặt, Đóng dự án, Xoá vĩnh viễn. */
export function ProjectMenu({ projectKey, name, onNavigate }: { projectKey: string; name: string; onNavigate?: () => void }) {
  const t = useTranslations('projects')
  const tNav = useTranslations('nav')
  const tAll = useTranslations()
  const router = useRouter()
  const [closing, setClosing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function close() {
    try {
      await api(`/api/projects/${projectKey}`, { method: 'PATCH', body: { archived: true } })
      toast.success(t('archivedDone'))
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={tNav('projectActions', { name })}
          title={tNav('projectActions', { name })}
          className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 hover:bg-sidebar-border hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none group-focus-within/proj:opacity-100 group-hover/proj:opacity-100 data-[state=open]:opacity-100 coarse:size-9 coarse:opacity-100"
        >
          <EllipsisIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="right" className="w-48">
          <DropdownMenuItem asChild>
            <Link href={`/p/${projectKey}/settings/general`} onClick={onNavigate}>
              <SettingsIcon /> {tNav('projectSettings')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setClosing(true)}>
            <ArchiveIcon /> {t('archiveButton')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
            <Trash2Icon /> {t('deleteButton')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm
        open={closing}
        onOpenChange={setClosing}
        title={t('archiveConfirm', { name })}
        description={t('archiveDescription')}
        confirmLabel={t('archiveButton')}
        destructive={false}
        onConfirm={close}
      />
      <DeleteProjectDialog projectKey={projectKey} name={name} open={deleting} onOpenChange={setDeleting} />
    </>
  )
}
