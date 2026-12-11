import 'server-only'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Module storage (SPEC §2): bọc nơi lưu file để đổi backend bằng env. D9: VPS → mặc định đĩa local.
// Thêm S3/MinIO sau: cài driver mới cùng interface, chọn bằng STORAGE_DRIVER.
export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<Buffer | null>
  delete(key: string): Promise<void>
}

function safeJoin(root: string, key: string) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes('..')) throw new Error('invalid storage key')
  const full = path.resolve(root, key)
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error('invalid storage key')
  return full
}

class LocalDriver implements StorageDriver {
  constructor(private readonly root: string) {}
  async put(key: string, data: Buffer) {
    const full = safeJoin(this.root, key)
    await mkdir(path.dirname(full), { recursive: true })
    await writeFile(full, data)
  }
  async get(key: string) {
    try {
      const full = safeJoin(this.root, key)
      await stat(full)
      return await readFile(full)
    } catch {
      return null
    }
  }
  async delete(key: string) {
    try {
      await rm(safeJoin(this.root, key), { force: true })
    } catch {
      // best-effort
    }
  }
}

let driver: StorageDriver | undefined

/**
 * Thư mục upload tuyệt đối. Ghép bằng path.join từ process.cwd() lúc chạy (không path.resolve(<biến env>) trực tiếp)
 * để bundler không coi là "truy cập file động" rồi kéo cả project vào bản build standalone.
 */
function uploadRoot() {
  const dir = process.env.UPLOAD_DIR || 'uploads'
  return path.isAbsolute(dir) ? dir : path.join(/* turbopackIgnore: true */ process.cwd(), dir)
}

export function storage(): StorageDriver {
  if (driver) return driver
  const kind = process.env.STORAGE_DRIVER ?? 'local'
  if (kind !== 'local') throw new Error(`STORAGE_DRIVER=${kind} is not supported yet (only "local")`)
  driver = new LocalDriver(uploadRoot())
  return driver
}
