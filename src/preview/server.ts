import { createServer } from 'node:http'
import { build } from 'esbuild'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { Plan } from '../schema.ts'
export async function preview(dir: string, p: Plan) {
  const { outputFiles } = await build({
    entryPoints: [
      join(import.meta.dirname, 'player.' + (import.meta.filename.endsWith('.ts') ? 'tsx' : 'js')),
    ],
    write: false,
    bundle: true,
    outdir: 'public',
    minify: true,
    jsx: 'automatic',
    loader: { '.woff2': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const files = new Map<string, [string, Uint8Array | string]>([
    [
      '/',
      [
        'text/html; charset=utf-8',
        '<!doctype html><meta name="viewport" content="width=device-width"><title>Git Wrapped</title><link rel="stylesheet" href="/player.css"><style>body{margin:0;background:#11101c;display:grid;place-items:center;height:100dvh}</style><div id="root"></div><script src="/player.js"></script>',
      ],
    ],
    ['/plan', ['application/json', JSON.stringify(p)]],
  ])
  for (const f of outputFiles) {
    const css = f.path.endsWith('.css')
    files.set(css ? '/player.css' : '/player.js', [css ? 'text/css' : 'text/javascript', f.contents])
  }
  if (p.audio)
    files.set('/' + p.audio, [
      'audio/' + ({ mp3: 'mpeg', m4a: 'mp4' }[p.audio.split('.')[1]] ?? p.audio.split('.')[1]),
      readFileSync(join(dir, p.audio)),
    ])
  const server = createServer((req, res) => {
    const asset = files.get(req.url ?? '')
    if (!asset || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(404).end()
      return
    }
    res
      .writeHead(200, {
        'Content-Type': asset[0],
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' data:; font-src data:; img-src 'self' data:; frame-ancestors 'none'",
      })
      .end(asset[1])
  })
  server.listen(0, '127.0.0.1', () => {
    const addr = server.address()
    if (addr && typeof addr !== 'string') console.log('http://127.0.0.1:' + addr.port + '/')
  })
  return server
}
