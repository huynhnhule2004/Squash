'use client'

// D49 — trình sửa ảnh: cắt, khoanh elip, khung, mũi tên, chữ, bút, che mờ; hoàn tác / làm lại.
// Hình lưu theo toạ độ ẢNH; canvas hiển thị co theo khung, xuất file đúng độ phân giải gốc.
// D54 — cắt kiểu Zalo: khung hiện sẵn cả ảnh, kéo góc / cạnh / bên trong, lưới 3×3, chọn tỉ lệ.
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
  RotateCcwIcon,
  Redo2Icon,
  SquareIcon,
  TypeIcon,
  Undo2Icon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ASPECTS, HANDLE_CURSOR, aspectRatio, dragCrop, fitAspect, hitHandle, isFullFrame, type Aspect, type Handle } from '@/lib/annotate/crop'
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
  /** Khung cắt (khác null khi đang ở công cụ cắt), toạ độ khung ảnh hiện tại. */
  const [cropDraft, setCropDraft] = useState<Rect | null>(null)
  const [aspect, setAspect] = useState<Aspect>(null)
  const [hoverCursor, setHoverCursor] = useState<string | null>(null)
  const prevTool = useRef<Tool>('ellipse')
  const cropDrag = useRef<{ handle: Handle; start: Rect; grab: Point } | null>(null)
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
  }, [img, imgW, imgH, steps, draft, frame])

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

  function commitText() {
    if (textAt && textValue.trim()) {
      const size = Math.max(16, widths[widthIdx] * 7)
      setHistory((h) => push(h, { type: 'shape', shape: { kind: 'text', at: textAt.at, text: textValue.trim(), color, size } }))
    }
    setTextAt(null)
    setTextValue('')
  }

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
    if (tool === 'crop' && cropDraft) {
      const handle = hitHandle(cropDraft, p, handleTolerance(e.currentTarget))
      // ngoài khung → vẽ khung mới từ điểm bấm (kéo góc dưới phải)
      cropDrag.current = handle
        ? { handle, start: cropDraft, grab: p }
        : { handle: 'se', start: { ...p, w: 0, h: 0 }, grab: p }
      return
    }
    dragStart.current = p
    const w = widths[widthIdx]
    if (tool === 'pen') setDraft({ kind: 'pen', points: [p], color, width: w })
    else if (tool === 'blur') setDraft({ kind: 'blur', rect: { ...p, w: 0, h: 0 }, block: blurBlock(imgW, imgH) })
    else if (tool !== 'crop') setDraft({ kind: tool, from: p, to: p, color, width: w })
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === 'crop' && cropDraft) {
      const p = toImage(e)
      const d = cropDrag.current
      if (d) {
        const ratio = aspectRatio(aspect, frame.w, frame.h)
        setCropDraft(dragCrop(d.start, d.handle, p, d.grab, frame.w, frame.h, ratio, minCrop))
      } else {
        const h = hitHandle(cropDraft, p, handleTolerance(e.currentTarget))
        setHoverCursor(h ? HANDLE_CURSOR[h] : null)
      }
      return
    }
    const start = dragStart.current
    if (!start) return
    const p = toImage(e)
    setDraft((d) => {
      if (!d) return d
      if (d.kind === 'pen') return { ...d, points: [...d.points, p] }
      if (d.kind === 'blur') return { ...d, rect: normRect(start, p) }
      if (d.kind === 'text') return d
      return { ...d, to: p }
    })
  }

  function onPointerUp() {
    cropDrag.current = null
    if (!dragStart.current) return
    dragStart.current = null
    if (draft && isMeaningful(draft)) setHistory((h) => push(h, { type: 'shape', shape: draft }))
    setDraft(null)
  }

  /** Bán kính bắt tay nắm: ~16px màn hình quy ra toạ độ ảnh. */
  function handleTolerance(c: HTMLCanvasElement) {
    const r = c.getBoundingClientRect()
    return r.width ? (16 * frame.w) / r.width : 16
  }
  const minCrop = Math.max(8, Math.round(Math.min(frame.w, frame.h) / 40))

  function enterCrop() {
    if (tool !== 'crop') prevTool.current = tool
    setTool('crop')
    setCropDraft(fitAspect(frame.w, frame.h, aspectRatio(aspect, frame.w, frame.h)))
  }
  function exitCrop() {
    setCropDraft(null)
    setHoverCursor(null)
    setTool(prevTool.current)
  }
  function chooseAspect(a: Aspect) {
    setAspect(a)
    setCropDraft(fitAspect(frame.w, frame.h, aspectRatio(a, frame.w, frame.h)))
  }
  function applyCrop() {
    if (cropDraft && !isFullFrame(cropDraft, frame.w, frame.h)) {
      const r = { x: Math.round(cropDraft.x), y: Math.round(cropDraft.y), w: Math.round(cropDraft.w), h: Math.round(cropDraft.h) }
      if (r.w >= 4 && r.h >= 4) setHistory((h) => push(h, { type: 'crop', rect: r }))
    }
    exitCrop()
  }

  // hoàn tác / làm lại đổi khung ảnh → thoát chế độ cắt trước
  function doUndo() {
    if (cropDraft) exitCrop()
    setHistory(undo)
  }
  function doRedo() {
    if (cropDraft) exitCrop()
    setHistory(redo)
  }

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
      } else if (e.key === 'Escape' && cropDraft) {
        e.preventDefault()
        exitCrop()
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
    // đang mở khung cắt mà bấm Lưu → cắt luôn theo khung (như Zalo bấm Xong)
    let steps = active(history)
    if (cropDraft && !isFullFrame(cropDraft, frame.w, frame.h)) {
      const r = { x: Math.round(cropDraft.x), y: Math.round(cropDraft.y), w: Math.round(cropDraft.w), h: Math.round(cropDraft.h) }
      steps = [...steps, { type: 'crop', rect: r }]
      const f = resolve(steps, imgW, imgH).frame
      c.width = f.w
      c.height = f.h
    }
    setSaving(true)
    try {
      // vẽ lại sạch (không có khung cắt đang kéo) trước khi xuất
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      renderTo(ctx, img, imgW, imgH, steps)
      const blob = await exportImage(c, maxBytes)
      const ext = blob.type === 'image/jpeg' ? 'jpg' : 'png'
      const base = fileName.replace(/\.[a-z0-9]+$/i, '') || 'image'
      const ok = await onSave(new File([blob], `${base}-annotated.${ext}`, { type: blob.type }))
      if (!ok) setSaving(false)
    } catch {
      setSaving(false)
    }
  }

  const dirty = (history.steps.length > 0 && history.cursor > 0) || (!!cropDraft && !isFullFrame(cropDraft, frame.w, frame.h))
  const pct = (v: number, of: number) => `${(v / of) * 100}%`

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onCancel()}>
      <DialogContent
        className="flex h-[92vh] max-w-[min(96vw,1400px)] flex-col gap-2 p-3 sm:max-w-[min(96vw,1400px)]"
        closeLabel={tAll('common.close')}
        onInteractOutside={(e) => e.preventDefault()}
        // Esc trong chế độ cắt chỉ thoát cắt, không đóng trình sửa
        onEscapeKeyDown={(e) => cropDraft && e.preventDefault()}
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
                if (id === 'crop') return enterCrop()
                setCropDraft(null)
                setHoverCursor(null)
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
              if (cropDraft) exitCrop()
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
                style={{ aspectRatio: `${frame.w} / ${frame.h}`, ...(tool === 'crop' ? { cursor: hoverCursor ?? 'crosshair' } : {}) }}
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
              {cropDraft && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="crop-overlay">
                  <div
                    className="absolute border border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] [&>span]:drop-shadow-[0_0_1px_rgba(0,0,0,0.8)]"
                    data-testid="crop-box"
                    style={{
                      left: pct(cropDraft.x, frame.w),
                      top: pct(cropDraft.y, frame.h),
                      width: pct(cropDraft.w, frame.w),
                      height: pct(cropDraft.h, frame.h),
                    }}
                  >
                    {/* lưới 1/3 */}
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/50" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/50" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/50" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/50" />
                    {/* tay nắm góc hình chữ L */}
                    <span className="absolute top-0 left-0 size-6 border-t-4 border-l-4 border-white" />
                    <span className="absolute top-0 right-0 size-6 border-t-4 border-r-4 border-white" />
                    <span className="absolute bottom-0 left-0 size-6 border-b-4 border-l-4 border-white" />
                    <span className="absolute right-0 bottom-0 size-6 border-r-4 border-b-4 border-white" />
                    {/* tay nắm giữa cạnh */}
                    <span className="absolute top-0 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-white" />
                    <span className="absolute bottom-0 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-white" />
                    <span className="absolute top-1/2 left-0 h-8 w-1 -translate-y-1/2 rounded-full bg-white" />
                    <span className="absolute top-1/2 right-0 h-8 w-1 -translate-y-1/2 rounded-full bg-white" />
                    <span className="absolute top-3 left-1/2 -translate-x-1/2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[11px] text-white tabular-nums">
                      {t('cropSize', { w: Math.round(cropDraft.w), h: Math.round(cropDraft.h) })}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {cropDraft ? (
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="crop-bar">
            <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={t('aspectLabel')}>
              {ASPECTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={aspect === a.value}
                  onClick={() => chooseAspect(a.value)}
                  className={cn(
                    'h-8 rounded-full border px-3 text-xs font-medium transition-colors hover:bg-accent',
                    aspect === a.value && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
                  )}
                >
                  {t(`aspect.${a.id}`)}
                </button>
              ))}
              <Button type="button" size="sm" variant="ghost" onClick={() => chooseAspect(aspect)} title={t('resetCrop')}>
                <RotateCcwIcon /> <span className="hidden sm:inline">{t('resetCrop')}</span>
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <p className="hidden text-xs text-muted-foreground xl:block">{t('hints.crop')}</p>
              <Button type="button" variant="ghost" onClick={exitCrop}>
                <XIcon /> {tAll('common.cancel')}
              </Button>
              <Button type="button" onClick={applyCrop}>
                <CheckIcon /> {t('applyCrop')}
              </Button>
            </div>
          </div>
        ) : (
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
        )}
      </DialogContent>
    </Dialog>
  )
}
