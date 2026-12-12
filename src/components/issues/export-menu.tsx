'use client'

import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { DownloadIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api, errorMessage } from '@/lib/client/api'
import { markAutoDownload, notifyJobsChanged } from '@/lib/client/jobs'
import type { FieldLike } from '@/lib/fields/types'

/**
 * Export đúng các bug đang lọc (SPEC §4.7): giữ nguyên query trên URL, thêm format + splitBy.
 * D57: chạy nền — xếp hàng rồi theo dõi ở biểu tượng Import / Export trên cùng; xong tự tải về.
 */
export function ExportMenu({ projectKey, fields }: { projectKey: string; fields: FieldLike[] }) {
  const t = useTranslations('list')
  const tAll = useTranslations()
  const sp = useSearchParams()
  const [splitBy, setSplitBy] = useState('')
  const selectFields = fields.filter((f) => f.type === 'SELECT')

  const href = (format: 'xlsx' | 'csv' | 'docx') => {
    const q = new URLSearchParams(sp.toString())
    q.delete('page')
    q.delete('issue')
    q.set('format', format)
    if (splitBy && format === 'xlsx') q.set('splitBy', splitBy)
    return `/api/projects/${projectKey}/export/jobs?${q.toString()}`
  }

  async function start(format: 'xlsx' | 'csv' | 'docx') {
    try {
      const r = await api<{ jobId: string }>(href(format), { method: 'POST' })
      markAutoDownload(r.jobId)
      notifyJobsChanged()
      toast.info(tAll('jobs.exportQueued'))
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <DownloadIcon /> {t('export')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onSelect={() => void start('xlsx')}>{t('exportXlsx')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void start('csv')}>{t('exportCsv')}</DropdownMenuItem>
        {/* D58: Word kèm ảnh nhúng — import ngược lại được */}
        <DropdownMenuItem onSelect={() => void start('docx')}>{t('exportDocx')}</DropdownMenuItem>
        {selectFields.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('exportSplitBy')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={splitBy} onValueChange={setSplitBy}>
              <DropdownMenuRadioItem value="" onSelect={(e) => e.preventDefault()}>
                {t('exportNoSplit')}
              </DropdownMenuRadioItem>
              {selectFields.map((f) => (
                <DropdownMenuRadioItem key={f.key} value={f.key} onSelect={(e) => e.preventDefault()}>
                  {f.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
