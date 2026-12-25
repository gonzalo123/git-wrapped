import sharp from 'sharp'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { write } from '../io.ts'
import type { Plan } from '../schema.ts'
export async function sheet(p: Plan, dir: string, form: string, transitions = false) {
  const v = form === 'vertical'
  const w = v ? 216 : 384,
    h = v ? 384 : 216,
    cols = transitions ? 3 : v ? 5 : 4
  const frames = transitions
    ? p.shots.slice(1, 5).flatMap((s) => [s.start - 1, s.start + 5, s.start + 18])
    : p.shots.map((s) => s.start + s.frames - 18)
  const filter =
    'select=' +
    frames.map((n) => 'eq(n\\,' + n + ')').join('+') +
    ',scale=' +
    w +
    ':' +
    h +
    ',tile=' +
    cols +
    'x' +
    Math.ceil(frames.length / cols)
  const png = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      join(dir, form + '.mp4'),
      '-vf',
      filter,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-',
    ],
    { maxBuffer: 20e6 },
  )
  await sharp(png).metadata()
  write(join(dir, form + (transitions ? '-transitions' : '-contact') + '.png'), png)
}
