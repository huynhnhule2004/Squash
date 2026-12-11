// Chạy trước mỗi file test integration: trỏ DATABASE_URL sang DB test riêng (không đụng DB dev).
import 'dotenv/config'

const testUrl = process.env.DATABASE_URL_TEST
if (!testUrl) throw new Error('DATABASE_URL_TEST is not set (xem .env.example)')
process.env.DATABASE_URL = testUrl
