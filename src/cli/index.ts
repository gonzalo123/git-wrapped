#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, globSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { z } from 'zod'
import { VERSION } from 'remotion'
import { options, settings, type Options } from './options.ts'
import { base, metrics, insights, snapshot, slug, plan, type Snapshot } from '../schema.ts'
import { read, save, write, hash } from '../io.ts'
import { fixture } from '../fixture.ts'
import { collect, token } from '../github/collect.ts'
import { analyze } from '../analysis/index.ts'
import { localDraft, board, verify, type Data } from '../story/editor.ts'
import { makePlan } from '../story/plan.ts'
import { direct, messages, destination } from '../providers/index.ts'
const manifest = z.strictObject({
  ...base,
  created: z.string(),
  updated: z.string(),
  node: z.string(),
  remotion: z.string(),
  version: z.string(),
  source: z.string(),
  provider: z.string(),
  model: z.string(),
  attempts: z.number(),
  usage: z.array(
    z.object({
      input: z.number().optional(),
      output: z.number().optional(),
      total: z.number().optional(),
    }),
  ),
  files: z.array(z.string()),
})
const cache = resolve('.cache/git-wrapped')
function report(root: string, s: Snapshot, d?: Data) {
  write(
    join(root, 'report.md'),
    `# Git Wrapped · @${s.login} · ${s.year} ${s.synthetic ? '· DEMO SINTÉTICA' : ''}

Intervalo [${s.start}, ${s.end}) en ${s.timezone}. Captura ${s.captured}.
Fuentes · ${s.sources.join(', ')}.
Cobertura · ${JSON.stringify(s.coverage)}. ${s.warnings.join('. ')}

El calendario suma acciones públicas por fecha GitHub, incluidas revisiones, PR e issues. Descartamos totales diarios mixtos y actividad restringida. No equivale al perfil.
REST verifica el ID del autor y usa fechas de autoría. La rama por defecto, los filtros temporales del servidor y los límites de muestreo pueden excluir commits. Un SHA replicado cuenta una vez en el total y una por proyecto. No se estiman horas trabajadas.
Límites · 50 proyectos por grupo y mes, 100 registros por grupo, 1000 propios y 40 ramas de hasta 1000 commits. Hasta 180 peticiones secuenciales.
${s.includePrivate ? 'Recuentos privados separados solo en local por defecto · ' + JSON.stringify(s.privateCounts) : 'Solo repositorios públicos.'}

${d && !d.h.items.length ? 'Sin actividad pública observable en las fuentes disponibles.' : ''}
${d?.m.items.map((x) => '- **' + x.id + '** · ' + (Array.isArray(x.value) ? 'ver metrics.json' : (x.value ?? 'sin datos')) + ' ' + x.unit + ' (' + x.coverage + ') — ' + x.definition).join('\n') ?? ''}
`,
  )
}
function assets(o: Options, dir: string) {
  const v = o.values
  let audio: string | undefined
  if (v.audio) {
    audio = z
      .string()
      .regex(/^track\.(mp3|wav|m4a|aac|ogg)$/)
      .parse('track' + extname(String(v.audio)).toLowerCase())
    write(join(dir, audio), readFileSync(String(v.audio)))
  }
  const off = z.coerce
    .number()
    .min(-60)
    .max(60)
    .parse(v['audio-offset'] ?? 0)
  const bpm = z.coerce.number().min(20).max(400).optional().parse(v.bpm)
  const beats = v['beat-map']
    ? read(String(v['beat-map']), z.array(z.number().nonnegative()).max(20000))
    : bpm
      ? Array.from({ length: 2000 }, (_, i) => (60 * i) / bpm)
      : []
  return { audio, beats: beats.map((x) => x + off).sort((a, b) => a - b) }
}
async function browser() {
  const path =
    process.env.WRAPPED_BROWSER ||
    globSync(
      'node_modules/.remotion/chrome-headless-shell/**/{chrome-headless-shell,headless_shell,chrome-headless-shell.exe}',
    )
      .sort()
      .at(-1)
  if (!path || !existsSync(path))
    throw Error('Prepara Chromium con npm run browser o npx remotion browser ensure')
  return resolve(path)
}
async function run(o: Options) {
  const { cmd, values: v, style } = o
  if (o.dry && !['demo', 'generate', 'generate-story'].includes(cmd))
    throw Error('--dry-run y --inspect-prompt requieren generate o generate-story')
  if (o.variant && ['collect', 'analyze'].includes(cmd))
    throw Error('Las variantes empiezan en generate-story')
  if (cmd === 'doctor') {
    if (o.p && !o.noAI) {
      try {
        const cfg = await settings({ ...o, interactive: false })
        console.log('Destino', destination(cfg), 'modelo configurado. No se comprueba la sesión remota.')
      } catch (e) {
        console.log(e instanceof Error ? e.message : 'Configuración incompleta')
      }
    }
    console.log(
      'Node',
      process.version,
      'Remotion',
      VERSION,
      'Chromium',
      await browser(),
      'GitHub',
      token() ? 'configurado' : 'sin token · usa gh auth login',
      'IA',
      o.noAI ? 'local' : (o.p ?? 'sin configurar'),
      'ffmpeg',
      spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0 ? 'OK' : 'opcional, ausente',
    )
    return
  }
  const fresh = ['generate', 'demo', 'collect'].includes(cmd)
  if (!fresh && !v.run) throw Error('Indica --run DIR')
  const id = randomUUID()
  const demo = cmd === 'demo' ? fixture('active', id) : undefined
  const root = resolve(
    String(
      fresh
        ? (v.out ??
            join(
              'out',
              o.name ?? demo!.login,
              String(demo?.year ?? o.year),
              (o.includePrivate ? 'private-' : '') + id,
            ))
        : v.run,
    ),
  )
  const dir = o.variant ? join(root, 'variants', o.variant) : root
  const file = (name: string) => join(dir, name + '.json')
  if (fresh && existsSync(root) && readdirSync(root).length)
    throw Error('--out debe estar vacío. Para reanudar usa --run o elige otra ruta.')
  console.log('Ejecución', root)
  const snap = join(root, 'snapshot.json')
  const s = fresh
    ? (demo ?? (await collect({ ...o, login: o.name!, runId: id, cache })))
    : read(snap, snapshot)
  if (fresh) {
    save(snap, snapshot, s)
    report(root, s)
  }
  const now = new Date().toISOString()
  const meta = existsSync(file('manifest'))
    ? read(file('manifest'), manifest)
    : {
        schemaVersion: 1 as const,
        runId: s.runId,
        input: hash(s),
        created: now,
        updated: now,
        node: process.version,
        remotion: VERSION,
        version: '0.1.0',
        source: s.synthetic ? 'synthetic' : 'github',
        provider: 'none',
        model: '',
        attempts: 0,
        usage: [] as z.infer<typeof manifest>['usage'],
        files: [] as string[],
      }
  function finish(silent = false) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    meta.updated = new Date().toISOString()
    meta.files = [
      ...new Set([
        'manifest.json',
        ...readdirSync(dir, { withFileTypes: true })
          .filter(
            (x) =>
              x.isFile() &&
              /^(?:snapshot|metrics|insights|storyboard|render-plan|report|vertical|landscape|track)[.-]/.test(
                x.name,
              ),
          )
          .map((x) => x.name),
      ]),
    ].sort()
    save(file('manifest'), manifest, meta)
    if (!silent) console.log('Informe', join(root, 'report.md'))
  }
  if (cmd === 'collect') {
    finish()
    return
  }
  const mp = join(root, 'metrics.json'),
    hp = join(root, 'insights.json')
  if (fresh || cmd === 'analyze') {
    const a = analyze(s, o.gap)
    save(mp, metrics, a.metrics)
    save(hp, insights, a.insights)
    report(root, s, { s, m: a.metrics, h: a.insights })
    if (cmd === 'analyze') {
      finish()
      return
    }
  }
  const d: Data = { s, m: read(mp, metrics), h: read(hp, insights) }
  if (d.m.input !== hash(s) || [d.m, d.h].some((x) => x.runId !== s.runId))
    throw Error('Entradas desactualizadas. Ejecuta analyze --run DIR.')
  if (fresh || cmd === 'generate-story') {
    if (fresh) finish(!o.dry)
    if (!o.dry && existsSync(file('storyboard')))
      throw Error('El guion ya existe. Usa --variant NOMBRE para conservarlo.')
    const cfg = o.noAI || (!o.p && o.dry) ? undefined : await settings(o)
    const msg = messages(d, style, cfg ?? { provider: 'ollama', model: '' })
    if (o.dry) {
      console.log({
        coverage: s.coverage,
        scenes: d.h.items.map((a) => a.id),
        provider: cfg?.provider ?? (o.noAI ? 'local' : 'sin configurar'),
        destination: cfg ? destination(cfg) : dir,
        bytes: Buffer.byteLength(JSON.stringify(msg)),
      })
      if (v['inspect-prompt']) console.log(JSON.stringify(msg, null, 2))
      return
    }
    let b
    if (cfg) {
      const res = await direct(
        d,
        style,
        cfg,
        join(cache, s.includePrivate ? 'private' : 'public'),
        fetch,
        o.refresh,
      )
      b = res.story
      Object.assign(meta, {
        provider: cfg.provider,
        model: cfg.model,
        attempts: res.attempts,
        usage: res.usage,
      })
      console.log('Intentos IA', res.attempts, 'tokens', res.usage)
    } else b = verify(d, style, localDraft(d, style))
    save(file('storyboard'), board, b)
  }
  const b = read(file('storyboard'), board)
  if (b.runId !== s.runId || b.input !== hash([d.m, d.h]))
    throw Error('El guion corresponde a otro análisis. Genera una variante.')
  console.log('Guion', file('storyboard'))
  const prev = existsSync(file('render-plan')) ? read(file('render-plan'), plan) : undefined
  const { audio, beats } = assets(o, dir)
  const p = makePlan(
    d,
    b,
    v.format ? o.format : (prev?.format ?? o.format),
    audio ?? prev?.audio,
    beats.length ? beats : prev?.beats,
  )
  if (cmd === 'preview') {
    await (await import('../preview/server.ts')).preview(dir, p)
    return
  }
  save(file('render-plan'), plan, p)
  finish(cmd !== 'generate-story')
  if (cmd === 'generate-story') return
  const executable = await browser()
  const src = import.meta.filename.endsWith('.ts')
  const frame = z.coerce
    .number()
    .int()
    .min(0)
    .max(p.frames - 1)
    .optional()
    .parse(v.frame)
  const scene = slug.optional().parse(v.scene)
  if (scene && frame !== undefined) throw Error('Elige --scene o --frame para extraer un fragmento.')
  if (scene && !p.shots.some((s) => s.id === scene)) throw Error('Escena desconocida')
  const child = spawnSync(
    process.execPath,
    [
      ...(src ? ['--import', 'tsx'] : []),
      join(import.meta.dirname, '../render/worker.' + (src ? 'ts' : 'js')),
      dir,
      String(frame ?? ''),
      scene ?? '',
      v['contact-sheet'] ? '1' : '',
      executable,
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
        LANG: 'en_US.UTF-8',
      },
      stdio: 'inherit',
    },
  )
  if (child.status !== 0) throw Error('Render interrumpido. Repite render --run ' + root)
  finish()
}
try {
  const o = options(process.argv.slice(2))
  if (o) await run(o)
} catch (e) {
  console.error(
    e instanceof z.ZodError
      ? 'Datos u opciones inválidos. Revisa ' +
          e.issues.map((x) => x.path.join('.') || x.code).join(', ')
      : e instanceof Error && 'code' in e && String(e.code).startsWith('ERR_PARSE_ARGS')
        ? 'Argumentos inválidos. Consulta --help.'
        : e instanceof Error
          ? e.message
          : 'Error inesperado',
  )
  process.exitCode = 1
}
