'use client'

// D49 — trình sửa ảnh: cắt, khoanh elip, khung, mũi tên, chữ, bút, che mờ; hoàn tác / làm lại.
// Hình lưu theo toạ độ ẢNH; canvas hiển thị co theo khung, xuất file đúng độ phân giải gốc.
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRightIcon,
  CheckIcon,
  CircleIcon,
  CropIcon,
  EraserIcon,
  GridIcon,
  Loader2Icon,
  PencilIcon,
  Redo2Icon,
  SquareIcon,
  TypeIcon,
  Undo2Icon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { exportImage, renderTo } from '@/lib/annotate/render'
import {
  COLORS,
  COLOR_NAMES,
  active,
  blurBlock,
  canRedo,
  canUndo,
  emptyHistory,
  isMeaningful,
  normRect,
  push,
  redo,
  resolve,
  strokeWidths,
  undo,
  type History,
  type Point,
  type Rect,
  type Shape,
  type Tool,
} from '@/lib/annotate/shapes'
import { cn } from '@/lib/utils'

type Props = {
  open: boolean
  src: string
  fileName: string
  maxBytes: number
  onCancel: () => void
  /** Trả file đã chú thích; component chờ promise để hiện trạng thái đang lưu. */
  onSave: (file: File) => Promise<boolean>
}

const TOOLS: { id: Tool; icon: typeof CropIcon }[] = [
  { id: 'crop', icon: CropIcon },
  { id: 'ellipse', icon: CircleIcon },
  { id: 'rect', icon: SquareIcon },
  { id: 'arrow', icon: ArrowUpRightIcon },
  { id: 'text', icon: TypeIcon },
  { id: 'pen', icon: PencilIcon },
  { id: 'blur', icon: GridIcon },
]

export function ImageAnnotator({ open, src, fileName, maxBytes, onCancel, onSave }: Props) {
  const t = useTranslations('annotate')
  const tAll = useTranslations()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [tool, setTool] = useState<Tool>('ellipse')
  const [color, setColor] = useState<string>(COLORS[0])
  const [widthIdx, setWidthIdx] = useState(1)
  const [history, setHistory] = useState<History>(emptyHistory)
  const [draft, setDraft] = useState<Shape | null>(null)
  const [cropDraft, setCropDraft] = useState<Rect | null>(null)
  const [textAt, setTextAt] = useState<{ at: Point; screen: { left: number; top: number } } | null>(null)
  const [textValue, setTextValue] = useState('')
  const [saving, setSaving] = useState(false)
  const dragStart = useRef<Point | null>(null)

  // Tải ảnh (cùng origin /api/files → canvas không bị "tainted", xuất được)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    const el = new Image()
    el.onload = () => !cancelled && setImg(el)
    el.onerror = () => !cancelled && setLoadError(true)
    el.src = src
    return () => {
      cancelled = true
    }
  }, [open, src])

  const imgW = img?.naturalWidth ?? 0
  const imgH = img?.naturalHeight ?? 0
  const widths = useMemo(() => strokeWidths(imgW, imgH), [imgW, imgH])
  const steps = useMemo(() => active(history), [history])
  const frame = useMemo(() => resolve(steps, imgW, imgH).frame, [steps, imgW, imgH])

  // Vẽ lại mỗi khi ảnh / lịch sử / hình đang kéo đổi
  useEffect(() => {
    const c = canvasRef.current
    if (!c || !img) return
    if (c.width !== frame.w) c.width = frame.w
    if (c.height !== frame.h) c.height = frame.h
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    renderTo(ctx, img, imgW, imgH, steps, draft ?? undefined)
    if (cropDraft) {
      // làm tối phần sẽ bị cắt bỏ
      ctx.save()
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.beginPath()
      ctx.rect(0, 0, frame.w, frame.h)
      ctx.rect(cropDraft.x, cropDraft.y, cropDraft.w, cropDraft.h)
      ctx.fill('evenodd')
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = Math.max(1, widths[0] / 2)
      ctx.setLineDash([widths[0] * 3, widths[0] * 2])
      ctx.strokeRect(cropDraft.x, cropDraft.y, cropDraft.w, cropDraft.h)
      ctx.restore()
    }
  }, [img, imgW, imgH, steps, draft, cropDraft, frame, widths])

  /** Toạ độ con trỏ → toạ độ khung ảnh hiện tại. */
  const toImage = useCallback(
    (e: React.PointerEvent | PointerEvent): Point => {
      const c = canvasRef.current!
      const r = c.getBoundingClientRect()
      return {
        x: Math.max(0, Math.min(frame.w, ((e.clientX - r.left) / r.width) * frame.w)),
        y: Math.max(0, Math.min(frame.h, ((e.clientY - r.top) / r.height) * frame.h)),
      }
    },
    [frame],
  )

  const commitText = useCallback(() => {
    if (textAt && textValue.trim()) {
      const size = Math.max(16, widths[widthIdx] * 7)
      setHistory((h) => push(h, { type: 'shape', shape: { kind: 'text', at: textAt.at, text: textValue.trim(), color, size } }))
    }
    setTextAt(null)
    setTextValue('')
  }, [textAt, textValue, widths, widthIdx, color])

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!img || saving || e.button !== 0) return
    if (textAt) commitText()
    const p = toImage(e)
    if (tool === 'text') {
      // chặn mousedown mặc định: nếu không, canvas lấy focus ngay sau khi ô chữ hiện → ô chữ blur → biến mất
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      setTextAt({ at: p, screen: { left: e.clientX - r.left, top: e.clientY - r.top } })
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = p
    const w = widths[widthIdx]
    if (tool === 'pen') setDraft({ kind: 'pen', points: [p], color, width: w })
    else if (tool === 'blur') setDraft({ kind: 'blur', rect: { ...p, w: 0, h: 0 }, block: blurBlock(imgW, imgH) })
    else if (tool === 'crop') setCropDraft({ ...p, w: 0, h: 0 })
    else setDraft({ kind: tool, from: p, to: p, color, width: w })
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const start = dragStart.current
    if (!start) return
    const p = toImage(e)
    if (tool === 'crop') return setCropDraft(normRect(start, p))
    setDraft((d) => {
      if (!d) return d
      if (d.kind === 'pen') return { ...d, points: [...d.points, p] }
      if (d.kind === 'blur') return { ...d, rect: normRect(start, p) }
      if (d.kind === 'text') return d
      return { ...d, to: p }
    })
  }

  function onPointerUp() {
    if (!dragStart.current) return
    dragStart.current = null
    if (tool === 'crop') return // chờ bấm "Áp dụng"
    if (draft && isMeaningful(draft)) setHistory((h) => push(h, { type: 'shape', shape: draft }))
    setDraft(null)
  }

  function applyCrop() {
    if (cropDraft && cropDraft.w >= 4 && cropDraft.h >= 4) setHistory((h) => push(h, { type: 'crop', rect: cropDraft }))
    setCropDraft(null)
  }

  const doUndo = useCallback(() => {
    setCropDraft(null)
    setHistory(undo)
  }, [])
  const doRedo = useCallback(() => setHistory(redo), [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) doRedo()
        else doUndo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        doRedo()
      } else if (e.key === 'Enter' && cropDraft) {
        e.preventDefault()
        applyCrop()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // applyCrop đọc cropDraft mới nhất qua closure của lần render này
  })

  async function save() {
    const c = canvasRef.current
    if (!c || !img) return
    commitText()
    setSaving(true)
    try {
      // vẽ lại sạch (không có khung cắt đang kéo) trước khi xuất
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      renderTo(ctx, img, imgW, imgH, active(history))
      const blob = await exportImage(c, maxBytes)
      const ext = blob.type === 'image/jpeg' ? 'jpg' : 'png'
      const base = fileName.replace(/\.[a-z0-9]+$/i, '') || 'image'
      const ok = await onSave(new File([blob], `${base}-annotated.${ext}`, { type: blob.type }))
      if (!ok) setSaving(false)
    } catch {
      setSaving(false)
    }
  }

  const dirty = history.steps.length > 0 && history.cursor > 0

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onCancel()}>
      <DialogContent
        className="flex h-[92vh] max-w-[min(96vw,1400px)] flex-col gap-2 p-3 sm:max-w-[min(96vw,1400px)]"
        closeLabel={tAll('common.close')}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t('title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('description')}</DialogDescription>

        {/* Thanh công cụ */}
        <div className="flex flex-wrap items-center gap-1 pr-8" role="toolbar" aria-label={t('title')}>
          {TOOLS.map(({ id, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={tool === id ? 'default' : 'ghost'}
              aria-pressed={tool === id}
              title={t(`tools.${id}`)}
              onClick={() => {
                if (textAt) commitText()
                setCropDraft(null)
                setTool(id)
              }}
            >
              <Icon /> <span className="hidden lg:inline">{t(`tools.${id}`)}</span>
            </Button>
          ))}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <div className="flex items-center gap-1" role="radiogroup" aria-label={t('color')}>
            {COLORS.map((c, ci) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={t(`colors.${COLOR_NAMES[ci]}`)}
                onClick={() => setColor(c)}
                className={cn('size-6 rounded-full border-2 border-background ring-1 ring-border dark:ring-foreground/40', color === c && 'ring-2 ring-primary')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex items-center gap-0.5" role="radiogroup" aria-label={t('width')}>
            {widths.map((w, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={widthIdx === i}
                aria-label={t('widthN', { n: i + 1 })}
                onClick={() => setWidthIdx(i)}
                className={cn('flex size-7 items-center justify-center rounded-md hover:bg-accent', widthIdx === i && 'bg-accent')}
              >
                <span className="block w-4 rounded-full bg-foreground" style={{ height: 2 + i * 2 }} />
              </button>
            ))}
          </div>
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <Button type="button" size="sm" variant="ghost" onClick={doUndo} disabled={!canUndo(history)} title={t('undo')}>
            <Undo2Icon /> <span className="sr-only">{t('undo')}</span>
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={doRedo} disabled={!canRedo(history)} title={t('redo')}>
            <Redo2Icon /> <span className="sr-only">{t('redo')}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCropDraft(null)
              setHistory(emptyHistory())
            }}
            disabled={!history.steps.length}
          >
            <EraserIcon /> <span className="hidden sm:inline">{t('clear')}</span>
          </Button>
        </div>

        {/* Vùng ảnh */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-muted/60">
          {loadError ? (
            <p className="text-sm text-destructive">{t('loadError')}</p>
          ) : !img ? (
            <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-label={tAll('common.loading')} />
          ) : (
            <div className="relative max-h-full max-w-full">
              <canvas
                ref={canvasRef}
                data-testid="annotate-canvas"
                className={cn('block max-h-[calc(92vh-9rem)] max-w-full touch-none select-none', tool === 'text' ? 'cursor-text' : 'cursor-crosshair')}
                style={{ aspectRatio: `${frame.w} / ${frame.h}` }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              />
              {textAt && (
                <Input
                  autoFocus
                  aria-label={t('textPlaceholder')}
                  placeholder={t('textPlaceholder')}
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  // blur ngay sau khi mở (focus nhảy về canvas do click) không được đóng ô chữ rỗng
                  onBlur={() => {
                    if (textValue.trim()) commitText()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commitText()
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      setTextAt(null)
                      setTextValue('')
                    }
                  }}
                  className="absolute h-8 w-56 bg-background/95 shadow-md"
                  style={{ left: textAt.screen.left, top: textAt.screen.top, color }}
                />
              )}
              {cropDraft && cropDraft.w >= 4 && cropDraft.h >= 4 && (
                <div className="absolute right-2 bottom-2 flex gap-1">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setCropDraft(null)}>
                    <XIcon /> {tAll('common.cancel')}
                  </Button>
                  <Button type="button" size="sm" onClick={applyCrop}>
                    <CheckIcon /> {t('applyCrop')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{t(`hints.${tool}`)}</p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
              {tAll('common.cancel')}
            </Button>
            <Button type="button" onClick={save} disabled={!img || saving || (!dirty && !textValue.trim())}>
              {saving ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} {t('save')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
