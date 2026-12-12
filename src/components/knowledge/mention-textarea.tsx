'use client'

import { useTranslations } from 'next-intl'
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { UsersIcon } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/client/api'
import { activeMentionQuery, filterMembers, findMentions } from '@/lib/mentions'
import { cn } from '@/lib/utils'

export type MentionUser = { id: string; name: string; email: string }

/** Thành viên dự án cho gợi ý @ — tải một lần cho cả trang (bài + bình luận). */
const MembersCtx = createContext<MentionUser[] | null>(null)

export function MentionMembersProvider({ projectKey, children }: { projectKey: string; children: React.ReactNode }) {
  const [members, setMembers] = useState<MentionUser[] | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    api<{ items: MentionUser[] }>(`/api/projects/${projectKey}/members/mentionable`, { signal: ctrl.signal })
      .then((r) => setMembers(r.items))
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [projectKey])
  return <MembersCtx.Provider value={members}>{children}</MembersCtx.Provider>
}

export function useMentionMembers() {
  return useContext(MembersCtx) ?? []
}

type Option = { kind: 'all' } | { kind: 'user'; user: MentionUser }

/**
 * D52 — Textarea có gợi ý tag: gõ "@" → danh sách thành viên + "@all" ngay dưới ô; ↑ ↓ chọn, Enter / Tab chèn,
 * Esc đóng. Chèn "@Tên " vào văn bản (dạng đọc được, server nhận diện lại theo tên).
 */
export function MentionTextarea({
  value,
  onChange,
  onKeyDown,
  className,
  ...rest
}: Omit<React.ComponentProps<'textarea'>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('knowledge')
  const members = useMentionMembers()
  const ref = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const [q, setQ] = useState<{ from: number; query: string } | null>(null)
  const [active, setActive] = useState(0)
  const pendingCaret = useRef<number | null>(null)

  const users = q ? filterMembers(members, q.query, 6) : []
  const showAll = !!q && ('all'.startsWith(q.query.toLowerCase()) || /^t[aấ]t?( ?c[aả]?)?$/i.test(q.query))
  const options: Option[] = q
    ? [...(showAll ? [{ kind: 'all' as const }] : []), ...users.map((user) => ({ kind: 'user' as const, user }))]
    : []
  const open = options.length > 0

  function sync(el: HTMLTextAreaElement) {
    const next = activeMentionQuery(el.value, el.selectionStart ?? el.value.length)
    setQ(next)
    setActive(0)
  }

  function pick(o: Option) {
    const el = ref.current
    if (!el || !q) return
    const caret = el.selectionStart ?? value.length
    const label = o.kind === 'all' ? 'all' : o.user.name
    const next = `${value.slice(0, q.from)}@${label} ${value.slice(caret)}`
    onChange(next)
    setQ(null)
    // đặt con trỏ ngay sau khi React ghi value mới (useLayoutEffect) — không đợi khung hình sau:
    // gõ tiếp nhanh trước requestAnimationFrame thì con trỏ bị kéo lùi, chữ chèn sai chỗ
    pendingCaret.current = q.from + label.length + 2
    el.focus()
  }

  useLayoutEffect(() => {
    const el = ref.current
    const pos = pendingCaret.current
    if (!el || pos === null) return
    pendingCaret.current = null
    el.setSelectionRange(pos, pos)
  }, [value])

  return (
    <div className="relative">
      <Textarea
        {...rest}
        ref={ref}
        value={value}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onChange={(e) => {
          onChange(e.target.value)
          sync(e.target)
        }}
        onClick={(e) => sync(e.currentTarget)}
        onBlur={() => setTimeout(() => setQ(null), 150)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
              return
            }
            if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
              e.preventDefault()
              pick(options[Math.min(active, options.length - 1)])
              return
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setQ(null)
              return
            }
          }
          onKeyDown?.(e)
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('mentionList')}
          className="absolute top-full left-0 z-50 mt-1 grid w-72 max-w-full gap-0.5 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {options.map((o, i) => (
            <li
              key={o.kind === 'all' ? '__all' : o.user.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(o)
              }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded px-2 py-1.5',
                i === active && 'bg-accent text-accent-foreground',
              )}
            >
              {o.kind === 'all' ? (
                <>
                  <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="font-medium">@all</span>
                  <span className="truncate text-xs text-muted-foreground">{t('mentionAll')}</span>
                </>
              ) : (
                <>
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium">
                    {o.user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="truncate font-medium">{o.user.name}</span>
                  <span className="ml-auto truncate text-xs text-muted-foreground">{o.user.email}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Tô màu tag trong văn bản thường (bình luận). */
export function MentionText({ text, members }: { text: string; members: { id: string; name: string }[] }) {
  return <>{withMentions(text, members)}</>
}

export function withMentions(text: string, members: { id: string; name: string }[]): React.ReactNode[] {
  const hits = findMentions(text, members)
  if (!hits.length) return [text]
  const chars = [...text]
  const out: React.ReactNode[] = []
  let last = 0
  hits.forEach((h, i) => {
    if (h.start > last) out.push(chars.slice(last, h.start).join(''))
    out.push(
      <span key={`m${i}`} className="rounded bg-primary/10 px-1 font-medium text-primary" data-mention={h.userId}>
        {h.text}
      </span>,
    )
    last = h.end
  })
  if (last < chars.length) out.push(chars.slice(last).join(''))
  return out
}
