// Giới hạn đọc file import — chống file nhỏ làm treo / hết RAM server (security review GĐ2–6 #3).
export type ImportLimits = {
  maxUncompressedBytes: number
  maxZipEntries: number
  maxSheets: number
  maxRows: number
  maxCols: number
  maxImages: number
  maxImageBytesTotal: number
}

export const IMPORT_LIMITS: ImportLimits = {
  /** tổng dung lượng sau giải nén của file xlsx (zip) */
  maxUncompressedBytes: 300 * 1024 * 1024,
  maxZipEntries: 5000,
  maxSheets: 50,
  /** dòng / cột thực có dữ liệu mỗi sheet */
  maxRows: 20000,
  maxCols: 200,
  maxImages: 500,
  maxImageBytesTotal: 200 * 1024 * 1024,
}

export class ImportLimitError extends Error {
  constructor(public readonly reason: string) {
    super(reason)
    this.name = 'ImportLimitError'
  }
}

/**
 * Đọc central directory của zip (xlsx) để biết tổng kích thước sau giải nén TRƯỚC khi exceljs nạp vào RAM.
 * Không giải nén gì. Zip64 / không đọc được → coi như vượt giới hạn (từ chối an toàn).
 */
export function assertZipWithinLimits(buf: Buffer, limits = IMPORT_LIMITS) {
  // End Of Central Directory: chữ ký 0x06054b50, nằm trong 22 + 65535 byte cuối
  const minEocd = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= minEocd; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ImportLimitError('zip: no EOCD')
  const entries = buf.readUInt16LE(eocd + 10)
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (entries === 0xffff || cdOffset === 0xffffffff) throw new ImportLimitError('zip64 not supported')
  if (entries > limits.maxZipEntries) throw new ImportLimitError('too many zip entries')
  if (cdOffset + cdSize > buf.length) throw new ImportLimitError('zip: bad central directory')
  let p = cdOffset
  let total = 0
  for (let n = 0; n < entries; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ImportLimitError('zip: bad entry')
    const uncompressed = buf.readUInt32LE(p + 24)
    if (uncompressed === 0xffffffff) throw new ImportLimitError('zip64 entry')
    total += uncompressed
    if (total > limits.maxUncompressedBytes) throw new ImportLimitError('uncompressed size too large')
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    p += 46 + nameLen + extraLen + commentLen
  }
}
