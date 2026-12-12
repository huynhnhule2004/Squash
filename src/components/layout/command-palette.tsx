'use client'

// Tìm toàn cục Ctrl+K (SPEC §4.6): kết quả nhóm theo dự án, mã + tiêu đề + trạng thái + đoạn trích tô đậm.
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { Fragment, useEffect, useState } from 'react'
import { BookOpenIcon, SearchIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { api } from '@/lib/client/api'
import { normalizeVi } from '@/lib/search/normalize'

type Hit = {
  key: string
  projectName: string
  number: number
  code: string
  title: string
  status: { name: string; color: string }
  snippet: string
}

type PostHit = { id: string; key: string; projectName: string; title: string; snippet: string }

/** Tô đậm từ khoá trên văn bản gốc: so khớp sau khi normalize từng ký tự (không dangerouslySetInnerHTML). */
export function Highlight({ text, query }: { text: string; query: string }) {
  const words = normalizeVi(query).split(' ').filter((w) => w.length > 0)
  if (!words.length || !text) return <>{text}</>
  const chars = [...text.normalize('NFC')]
  let norm = ''
  const map: number[] = []
  chars.forEach((c, i) => {
    const n = normalizeVi(c) || (/\s/.test(c) ? ' ' : '')
    for (const ch of n) {
      norm += ch
      map.push(i)
    }
  })
  const mark = new Array(chars.length).fill(false)
  for (const w of words) {
    let from = 0
    for (;;) {
      const at = norm.indexOf(w, from)
      if (at < 0) break
      for (let k = at; k < at + w.length; k++) mark[map[k]] = true
      from = at + w.length
    }
  }
  const parts: { s: string; m: boolean }[] = []
  chars.forEach((c, i) => {
    const last = parts[parts.length - 1]
    if (last && last.m === mark[i]) last.s += c
    else parts.push({ s: c, m: mark[i] })
  })
  return (
    <>
      {parts.map((p, i) =>
        p.m ? (
          <mark key={i} className="rounded-sm bg-highlight px-0.5 text-highlight-foreground">
            {p.s}
          </mark>
        ) : (
          <Fragment key={i}>{p.s}</Fragment>
        ),
      )}
    </>
  )
}

export function CommandPalette() {
  const t = useTranslations('search')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [postHits, setPostHits] = useState<PostHit[]>([])
  const [loading, setLoading] = useState(false)
  // Mục đang chọn: kết quả mới về thì chọn sẵn kết quả đầu để Enter mở luôn
  const [selected, setSelected] = useState('')
  const [syncedHits, setSyncedHits] = useState(hits)
  if (syncedHits !== hits) {
    setSyncedHits(hits)
    setSelected(hits[0]?.code ?? (postHits[0] ? `post-${postHits[0].id}` : ''))
  }

  // Mở lại luôn bắt đầu từ ô trống (QA #13: tránh nối từ khoá cũ)
  const openPalette = () => {
    setQ('')
    setHits([])
    setPostHits([])
    setOpen(true)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => {
          if (!o) {
            setQ('')
            setHits([])
            setPostHits([])
          }
          return !o
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const query = q.trim()
    if (!query) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- xoá kết quả khi ô tìm rỗng
      setHits([])
      setPostHits([])
      return
    }
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const r = await api<{ items: Hit[]; posts?: PostHit[] }>(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: ctrl.signal,
        })
        setPostHits(r.posts ?? [])
        setHits(r.items)
      } catch {
        // bỏ qua (huỷ hoặc lỗi mạng) — giữ kết quả cũ
      } finally {
        setLoading(false)
      }
    }, 150)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [q])

  const postGroups = postHits.reduce<Record<string, { name: string; items: PostHit[] }>>((acc, h) => {
    ;(acc[h.key] ??= { name: h.projectName, items: [] }).items.push(h)
    return acc
  }, {})
  const groups = hits.reduce<Record<string, { name: string; items: Hit[] }>>((acc, h) => {
    ;(acc[h.key] ??= { name: h.projectName, items: [] }).items.push(h)
    return acc
  }, {})

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        // D56: < sm chỉ còn nút icon; từ sm là ô tìm 320px nằm bên trái header
        className="size-9 justify-center gap-2 px-0 text-muted-foreground sm:h-8 sm:w-80 sm:justify-start sm:px-2.5 coarse:size-10 sm:coarse:h-10"
        onClick={() => openPalette()}
        aria-label={t('open')}
      >
        <SearchIcon />
        <span className="hidden truncate sm:inline">{t('placeholder')}</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline coarse:hidden">{t('shortcut')}</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[max(0.5rem,env(safe-area-inset-top))] max-w-[calc(100%-1rem)] translate-y-0 overflow-hidden p-0 sm:top-[12vh] sm:max-w-[640px]" showCloseButton={false}>
          <DialogTitle className="sr-only">{t('open')}</DialogTitle>
          <DialogDescription className="sr-only">{t('hint')}</DialogDescription>
          <Command shouldFilter={false} value={selected} onValueChange={setSelected}>
        <CommandInput value={q} onValueChange={setQ} placeholder={t('placeholder')} />
        <CommandList className="max-h-[min(60vh,480px)]">
          {q.trim() && !loading && hits.length === 0 && postHits.length === 0 && <CommandEmpty>{t('empty')}</CommandEmpty>}
          {!q.trim() && <div className="px-3 py-6 text-center text-sm text-muted-foreground">{t('hint')}</div>}
          {loading && hits.length === 0 && postHits.length === 0 && <div className="px-3 py-6 text-center text-sm text-muted-foreground">{t('searching')}</div>}
          {Object.entries(groups).map(([key, g]) => (
            <CommandGroup key={key} heading={`${g.name} · ${key} · ${g.items.length}`}>
              {g.items.map((h) => (
                <CommandItem
                  key={h.code}
                  value={h.code}
                  onSelect={() => {
                    setOpen(false)
                    router.push(`/p/${h.key}/${h.number}`)
                  }}
                  className="flex flex-col items-start gap-1"
                >
                  <div className="flex w-full items-center gap-2">
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{h.code}</span>
                    <span className="truncate font-medium">
                      <Highlight text={h.title} query={q} />
                    </span>
                    <ColorBadge color={h.status.color} className="ml-auto shrink-0">
                      {h.status.name}
                    </ColorBadge>
                  </div>
                  {h.snippet && h.snippet !== h.title && (
                    <div className="line-clamp-2 text-xs text-muted-foreground">
                      <Highlight text={h.snippet} query={q} />
                    </div>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {q.trim() &&
            Object.entries(postGroups).map(([key, g]) => (
              <CommandGroup key={`post-${key}`} heading={t('postsGroup', { project: `${g.name} · ${key}` })}>
                {g.items.map((h) => (
                  <CommandItem
                    key={h.id}
                    value={`post-${h.id}`}
                    onSelect={() => {
                      setOpen(false)
                      router.push(`/p/${h.key}/knowledge/${h.id}`)
                    }}
                    className="flex flex-col items-start gap-1"
                  >
                    <div className="flex w-full items-center gap-2">
                      <BookOpenIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate font-medium">
                        <Highlight text={h.title} query={q} />
                      </span>
                    </div>
                    {h.snippet && h.snippet !== h.title && (
                      <div className="line-clamp-2 text-xs text-muted-foreground">
                        <Highlight text={h.snippet} query={q} />
                      </div>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
        </CommandList>
          <div className="flex items-center gap-4 border-t px-3 py-2 text-[11px] text-muted-foreground coarse:hidden">
            <span className="flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> {t('kbdNavigate')}
            </span>
            <span className="flex items-center gap-1">
              <Kbd>↵</Kbd> {t('kbdOpen')}
            </span>
            <span className="flex items-center gap-1">
              <Kbd>Esc</Kbd> {t('kbdClose')}
            </span>
          </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-mono text-[10px]">{children}</kbd>
}
