import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import type { z } from 'zod'
export function hash(x: unknown) {
  return createHash('sha256').update(JSON.stringify(x)).digest('hex')
}
export function write(path: string, data: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID()
  writeFileSync(tmp, data, { mode: 0o600, flag: 'wx' })
  renameSync(tmp, path)
}
export function save<T>(path: string, schema: z.ZodType<T>, data: T) {
  write(path, JSON.stringify(schema.parse(data), null, 2) + '\n')
}
export function read<T>(path: string, schema: z.ZodType<T>) {
  try {
    return schema.parse(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    throw new Error('No se pudo leer o validar ' + path)
  }
}
