import { sheet } from './contact.ts'
import { copyFileSync, renameSync } from 'node:fs'
import { bundle } from '@remotion/bundler'
import { selectComposition, renderMedia, renderStill, openBrowser } from '@remotion/renderer'
import { join } from 'node:path'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { plan } from '../schema.ts'
const dir = process.argv[2]
const p = plan.parse(JSON.parse(readFileSync(join(dir, 'render-plan.json'), 'utf8')))
const publicDir = mkdtempSync(join(tmpdir(), 'git-film-'))
if (p.audio) copyFileSync(join(dir, p.audio), join(publicDir, p.audio))
const serveUrl = await bundle({
  entryPoint: join(
    import.meta.dirname,
    '../video/root.' + (import.meta.filename.endsWith('.ts') ? 'tsx' : 'js'),
  ),
  publicDir,
  enableCaching: false,
})
const browser = await openBrowser('chrome', { browserExecutable: process.argv[6] })
try {
  for (const form of p.format === 'both' ? ['vertical', 'landscape'] : [p.format]) {
    const inputProps = { p, wide: form === 'landscape' }
    const opts = { browserExecutable: process.argv[6], serveUrl, inputProps, puppeteerInstance: browser }
    const composition = await selectComposition({ ...opts, id: 'Wrapped' })
    const frame = process.argv[3],
      scene = process.argv[4]
    const shot = scene ? p.shots.find((x) => x.id === scene) : undefined
    if (scene && !shot) throw Error('Escena desconocida')
    if (frame) {
      await renderStill({
        ...opts,
        composition,
        frame: Number(frame),
        output: join(dir, form + '-' + frame + '.png'),
        imageFormat: 'png',
      })
      console.log(join(dir, form + '-' + frame + '.png'))
      continue
    }
    const stem = join(dir, form + (scene ? '-' + scene : ''))
    const output = stem + '.png'
    await renderStill({
      ...opts,
      composition,
      frame: shot ? shot.start + shot.frames - 15 : p.frames - 1,
      output: output + '.tmp.png',
      imageFormat: 'png',
    })
    await renderMedia({
      ...opts,
      composition,
      codec: 'h264',
      outputLocation: stem + '.tmp.mp4',
      frameRange: shot ? [shot.start, shot.start + shot.frames - 1] : undefined,
      concurrency: 5,
      crf: 18,
    })
    renameSync(stem + '.tmp.mp4', stem + '.mp4')
    renameSync(output + '.tmp.png', output)
    console.log(stem + '.mp4', output)
    if (process.argv[5] && !scene) {
      await sheet(p, dir, form)
      await sheet(p, dir, form, true)
    }
  }
} finally {
  await browser.close({ silent: true })
  rmSync(publicDir, { recursive: true })
  rmSync(serveUrl, { recursive: true })
}
