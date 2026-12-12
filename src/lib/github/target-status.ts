// D59: hàm thuần — trạng thái Squash khi issue GitHub bị đóng / mở lại.

/** Đóng issue → trạng thái đầu tiên của nhóm DONE; mở lại → trạng thái mặc định (nếu không thuộc DONE) hoặc đầu tiên của nhóm OPEN. */
export function targetStatus(
  statuses: { id: string; category: string; isDefault: boolean; order: number }[],
  currentId: string,
  state: 'closed' | 'open',
): string | null {
  const current = statuses.find((s) => s.id === currentId)
  const isDone = current?.category === 'DONE'
  if (state === 'closed') {
    if (isDone) return null
    return statuses.filter((s) => s.category === 'DONE').sort((a, b) => a.order - b.order)[0]?.id ?? null
  }
  if (!isDone) return null
  const def = statuses.find((s) => s.isDefault && s.category !== 'DONE')
  if (def) return def.id
  return (
    statuses.filter((s) => s.category === 'OPEN').sort((a, b) => a.order - b.order)[0]?.id ??
    statuses.filter((s) => s.category !== 'DONE').sort((a, b) => a.order - b.order)[0]?.id ??
    null
  )
}
