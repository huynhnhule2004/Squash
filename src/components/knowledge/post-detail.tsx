'use client'

import { MemberAvatar } from '@/components/common/member-avatar'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeftIcon, PencilIcon, PinIcon, PinOffIcon, Trash2Icon, AtSignIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { Button } from '@/components/ui/button'
import { MentionMembersProvider, MentionTextarea, useMentionMembers, withMentions } from './mention-textarea'
import { api, errorMessage } from '@/lib/client/api'
import type { PostTypeValue } from '@/lib/validators/posts'
import { Markdown } from './markdown'
import { PostTypeBadge } from './post-type-badge'
import { useCommentHash } from '@/components/knowledge/use-comment-hash'

type Person = { id: string; name: string | null }
export type PostDetailData = {
  id: string
  type: PostTypeValue
  title: string
  body: string
  author: Person
  pinnedAt: string | null
  createdAt: string
  updatedAt: string
  images: { id: string; url: string; fileName: string; mimeType: string }[]
  comments: {
    id: string
    body: string
    createdAt: string
    updatedAt: string
    author: Person
  }[]
  can: { edit: boolean; delete: boolean; pin: boolean }
}

export function PostDetail({
  projectKey,
  post,
  currentUserId,
  isOwner,
  readOnly,
}: {
  projectKey: string
  post: PostDetailData
  currentUserId: string
  isOwner: boolean
  readOnly: boolean
}) {
  const t = useTranslations('knowledge')
  const tAll = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const base = `/api/projects/${projectKey}/posts/${post.id}`
  const edited = new Date(post.updatedAt).getTime() - new Date(post.createdAt).getTime() > 1000

  async function togglePin() {
    try {
      await api(`${base}/pin`, {
        method: 'PUT',
        body: { pinned: !post.pinnedAt },
      })
      toast.success(post.pinnedAt ? t('unpinnedDone') : t('pinnedDone'))
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <MentionMembersProvider projectKey={projectKey}>
      <div className="mx-auto grid w-full max-w-[760px] gap-6">
        <div className="grid gap-3">
          <Link
            href={`/p/${projectKey}/knowledge`}
            className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" /> {t('back')}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <PostTypeBadge type={post.type} />
            {post.pinnedAt && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                <PinIcon className="size-3" /> {t('pinned')}
              </span>
            )}
            {!readOnly && (
              <div className="ml-auto flex flex-wrap gap-1">
                {post.can.pin && (
                  <Button size="sm" variant="ghost" onClick={() => void togglePin()} aria-label={post.pinnedAt ? t('unpin') : t('pin')}>
                    {post.pinnedAt ? <PinOffIcon /> : <PinIcon />}{' '}
                    <span className="sr-only sm:not-sr-only">{post.pinnedAt ? t('unpin') : t('pin')}</span>
                  </Button>
                )}
                {post.can.edit && (
                  <Button size="sm" variant="ghost" asChild>
                    <Link href={`/p/${projectKey}/knowledge/${post.id}/edit`} aria-label={t('edit')}>
                      <PencilIcon /> <span className="sr-only sm:not-sr-only">{t('edit')}</span>
                    </Link>
                  </Button>
                )}
                {post.can.delete && (
                  <Confirm
                    title={t('delete')}
                    description={t('deleteConfirm')}
                    confirmLabel={tAll('common.delete')}
                    onConfirm={async () => {
                      try {
                        await api(base, { method: 'DELETE' })
                        toast.success(t('deleted'))
                        router.push(`/p/${projectKey}/knowledge`)
                        router.refresh()
                      } catch (e) {
                        toast.error(errorMessage(e, tAll))
                      }
                    }}
                    trigger={
                      <Button size="sm" variant="ghost" aria-label={t('delete')} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                        <Trash2Icon /> <span className="sr-only sm:not-sr-only">{tAll('common.delete')}</span>
                      </Button>
                    }
                  />
                )}
              </div>
            )}
          </div>
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-pretty break-words">{post.title}</h1>
          <p className="text-xs text-muted-foreground">
            {t('byline', {
              name: post.author.name ?? '—',
              time: format.dateTime(new Date(post.createdAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
            {edited && ` · ${t('edited')}`}
          </p>
        </div>

        {post.body && <Markdown source={post.body} projectKey={projectKey} />}

        {post.images.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {post.images.map((img) => (
              <a
                key={img.id}
                href={img.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden rounded-md border"
              >
                {img.mimeType.startsWith('video/') ? (
                  <video src={img.url} controls className="aspect-video w-full bg-black" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- ảnh người dùng qua /api/files
                  <img src={img.url} alt={img.fileName} className="aspect-video w-full object-cover" />
                )}
              </a>
            ))}
          </div>
        )}

        <PostComments
          base={base}
          comments={post.comments}
          currentUserId={currentUserId}
          isOwner={isOwner}
          readOnly={readOnly}
          onChanged={() => router.refresh()}
        />
      </div>
    </MentionMembersProvider>
  )
}

function PostComments({
  base,
  comments,
  currentUserId,
  isOwner,
  readOnly,
  onChanged,
}: {
  base: string
  comments: PostDetailData['comments']
  currentUserId: string
  isOwner: boolean
  readOnly: boolean
  onChanged: () => void
}) {
  const t = useTranslations('issues')
  const tK = useTranslations('knowledge')
  const tAll = useTranslations()
  const format = useFormatter()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')
  const sending = useRef(false)
  const members = useMentionMembers()
  // Mở từ thông báo (#c-<id>): cuộn tới bình luận + tô sáng (điều hướng client không kích hoạt :target)
  const focused = useCommentHash(comments.length)

  async function send() {
    if (!body.trim() || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      await api(`${base}/comments`, { body: { body } })
      setBody('')
      toast.success(t('commentAdded'))
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  async function saveEdit(id: string) {
    if (!editBody.trim() || sending.current) return
    sending.current = true
    try {
      await api(`${base}/comments/${id}`, {
        method: 'PATCH',
        body: { body: editBody },
      })
      setEditingId(null)
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      sending.current = false
    }
  }

  return (
    <section className="grid gap-3 border-t pt-4">
      <h2 className="font-medium">{tK('comments', { count: comments.length })}</h2>
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noComments')}</p>
      ) : (
        <ul className="grid gap-3">
          {comments.map((c) => {
            const mine = c.author.id === currentUserId
            const edited = new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1000
            return (
              <li
                key={c.id}
                id={`c-${c.id}`}
                data-focused={focused === c.id || undefined}
                className="flex scroll-mt-20 gap-3 rounded-lg p-2 data-[focused]:bg-accent data-[focused]:ring-2 data-[focused]:ring-primary"
              >
                <MemberAvatar id={c.author.id} name={c.author.name ?? '?'} className="mt-0.5 size-7 text-[11px]" />
                <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium">{c.author.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {format.relativeTime(new Date(c.createdAt))}
                    {edited && ` · ${t('edited')}`}
                  </span>
                  {!readOnly && (
                    <span className="ml-auto flex gap-1">
                      {mine && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('editComment')}
                          onClick={() => {
                            setEditingId(c.id)
                            setEditBody(c.body)
                          }}
                        >
                          <PencilIcon />
                        </Button>
                      )}
                      {(mine || isOwner) && (
                        <Confirm
                          title={t('deleteComment')}
                          description={t('deleteCommentConfirm')}
                          confirmLabel={tAll('common.delete')}
                          onConfirm={async () => {
                            try {
                              await api(`${base}/comments/${c.id}`, {
                                method: 'DELETE',
                              })
                              toast.success(t('commentDeleted'))
                              onChanged()
                            } catch (e) {
                              toast.error(errorMessage(e, tAll))
                            }
                          }}
                          trigger={
                            <Button size="icon-sm" variant="ghost" aria-label={t('deleteComment')}>
                              <Trash2Icon />
                            </Button>
                          }
                        />
                      )}
                    </span>
                  )}
                </div>
                {editingId === c.id ? (
                  <div className="grid gap-2">
                    <MentionTextarea
                      value={editBody}
                      onChange={setEditBody}
                      rows={3}
                      aria-label={t('editComment')}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault()
                          void saveEdit(c.id)
                        }
                        if (e.key === 'Escape') setEditingId(null)
                      }}
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void saveEdit(c.id)}>
                        {tAll('common.save')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        {tAll('common.cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm break-words whitespace-pre-wrap">{withMentions(c.body, members)}</p>
                )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {!readOnly && (
        <div className="grid rounded-lg border bg-card transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <MentionTextarea
            value={body}
            rows={3}
            placeholder={t('commentPlaceholder')}
            aria-label={tK('comments', { count: comments.length })}
            className="resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
            onChange={setBody}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="flex items-center gap-2 border-t px-2 py-1.5">
            <Button type="button" variant="ghost" size="icon-sm" aria-label="@" onClick={() => setBody((b) => (b && !/\s$/.test(b) ? `${b} @` : `${b}@`))}>
              <AtSignIcon />
            </Button>
            <span className="text-xs text-muted-foreground coarse:hidden">{t('sendHint')}</span>
            <Button className="ml-auto" size="sm" disabled={busy || !body.trim()} onClick={() => void send()}>
              {t('send')}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
