// Áp mọi migration lên DB test một lần trước khi chạy integration test.
import 'dotenv/config'
import { execSync } from 'node:child_process'

export default function setup() {
  const url = process.env.DATABASE_URL_TEST
  if (!url) throw new Error('DATABASE_URL_TEST is not set (xem .env.example)')
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: url },
  })
}
