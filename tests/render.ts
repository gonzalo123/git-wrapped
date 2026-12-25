import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { snapshot, metrics, insights, plan } from '../src/schema.ts'
import { save, read } from '../src/io.ts'
import { fixture } from '../src/fixture.ts'
import { board } from '../src/story/editor.ts'
import { analyze } from '../src/analysis/index.ts'
import { preview } from '../src/preview/server.ts'
mkdirSync('out', { recursive: true })
const dir = mkdtempSync(resolve('out/check-'))
const s = fixture('small')
s.login = 'x'.repeat(39)
s.repos[0].name = 'w'.repeat(100)
const { metrics: m, insights: h } = analyze(s)
save(join(dir, 'snapshot.json'), snapshot, s)
save(join(dir, 'metrics.json'), metrics, m)
save(join(dir, 'insights.json'), insights, h)
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  WRAPPED_BROWSER: process.env.WRAPPED_BROWSER,
  CI: '1',
  OPENAI_API_KEY: 'SENTINEL_TEST_KEY',
}
function cli(command: string, ...args: string[]) {
  return execFileSync(
    process.execPath,
    ['--import', 'tsx', 'src/cli/index.ts', command, '--run', dir, ...args],
    { env, encoding: 'utf8' },
  )
}
assert(!cli('generate-story', '--no-ai', '--inspect-prompt').includes('SENTINEL'))
cli('generate-story', '--no-ai', '--language', 'en')
const file = join(dir, 'storyboard.json'),
  b = read(file, board)
const mp = join(dir, 'metrics.json'),
  original = readFileSync(mp)
const audio = join(dir, 'silence.wav')
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'anullsrc=r=44100:cl=stereo',
  '-t',
  '35',
  audio,
])
cli('render', '--audio', audio, '--bpm', '110', '--format', 'both')
const p = read(join(dir, 'render-plan.json'), plan)
for (const form of ['vertical', 'landscape']) {
  const movie = join(dir, form + '.mp4')
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', movie], {
      encoding: 'utf8',
    }),
  )
  const [stream] = probe.streams
  assert.equal(stream.codec_name, 'h264')
  assert.equal(stream.r_frame_rate, '30/1')
  assert.equal(stream.width, form === 'vertical' ? 1080 : 1920)
  assert.equal(stream.height, form === 'vertical' ? 1920 : 1080)
  assert.equal(Number(stream.nb_frames), p.frames)
  assert.equal(probe.streams[1].codec_name, 'aac')
  for (const n of [0, p.frames - 1]) {
    const frame = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      movie,
      '-vf',
      'select=eq(n\\,' + n + ')',
      '-frames:v',
      '1',
      '-vcodec',
      'png',
      '-f',
      'image2pipe',
      '-',
    ])
    assert((await sharp(frame).stats()).channels[0].stdev > 5)
  }
}
b.scenes.at(-1)!.punchline = 'Encore, dear keyboard!'
save(file, board, b)
cli('render', '--format', 'vertical', '--frame', String(p.frames - 1))
assert(
  !readFileSync(join(dir, 'vertical.png')).equals(
    readFileSync(join(dir, 'vertical-' + (p.frames - 1) + '.png')),
  ),
)
assert(original.equals(readFileSync(mp)))
const server = await preview(dir, p)
try {
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port
  for (const path of ['/', '/player.js', '/player.css', '/plan', '/track.wav']) {
    const r = await fetch(url + path)
    assert.equal(r.status, 200)
    if (path !== '/track.wav')
      assert(!/SENTINEL_TEST_KEY|AWS_SECRET_ACCESS_KEY|OPENAI_API_KEY/.test(await r.text()))
  }
  assert.equal((await fetch(url + '/snapshot.json')).status, 404)
} finally {
  server.close()
}
console.log('Render OK', dir)
