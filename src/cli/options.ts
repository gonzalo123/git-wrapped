import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { z } from 'zod'
import { read, save } from '../io.ts'
import { language, tone, format, login, slug } from '../schema.ts'
import { provider, type Settings } from '../providers/index.ts'
export const help = `git-wrapped [generate] LOGIN | collect LOGIN | analyze | generate-story | preview | render | doctor | demo
generate = collect + analyze + generate-story + render. Usa generate LOGIN para nombres reservados.
demo crea datos sintéticos sin red. doctor revisa la instalación sin inferencias.
collect/generate: --year YYYY (actual) --timezone IANA (UTC) --out DIR (nueva ejecución)
  --include-private (solo tu cuenta, recuentos locales) --refresh (ignora caché)
analyze/generate: --gap-days N (pausa de regreso, 60)
analyze/generate-story/preview/render: --run DIR (ejecución existente)
guion: --variant NOMBRE (también preview/render) --seed N --language es|en
  --tone friendly|professional|sarcastic|roast|custom --instructions TEXTO
  --no-ai (reglas locales) --allow-private-aggregates (autoriza enviar recuentos privados)
  --provider bedrock|openai|anthropic|google|azure|openrouter|ollama|openai-compatible
  --model ID --region AWS_REGION --profile AWS_PROFILE --base-url URL (Azure, Ollama o compatible)
  --json (sin esquema nativo) --retries 0|1 --refresh (otra inferencia, usa variante nueva)
  --dry-run (generate recoge datos, generate-story sin red, sin IA ni render)
  --inspect-prompt (implica dry-run, mensajes y esquema)
vídeo: --format vertical|landscape|both (preview muestra uno) --audio RUTA
  --bpm N --audio-offset SEGUNDOS (fase del pulso) --beat-map JSON (segundos)
  render --scene ID | --frame N (desde cero) | --contact-sheet (requiere ffmpeg)
global: --config JSON --non-interactive --help. Secretos solo en entorno o proveedores nativos.`
const bool = [
  'no-ai',
  'include-private',
  'allow-private-aggregates',
  'refresh',
  'non-interactive',
  'inspect-prompt',
  'dry-run',
  'json',
  'contact-sheet',
  'help',
]
const str = [
  'year',
  'timezone',
  'out',
  'run',
  'language',
  'tone',
  'instructions',
  'provider',
  'model',
  'region',
  'profile',
  'base-url',
  'config',
  'format',
  'seed',
  'variant',
  'audio',
  'audio-offset',
  'beat-map',
  'bpm',
  'gap-days',
  'retries',
  'scene',
  'frame',
]
const prefs = z
  .strictObject({
    language,
    tone,
    provider,
    model: z.string().min(1).max(400),
    region: z.string(),
    profile: z.string().regex(/^[\w.-]+$/),
    timezone: z.string(),
    format,
    seed: z.coerce.number().int(),
    'base-url': z.string(),
    'no-ai': z.boolean(),
  })
  .partial()
export const configPath = join(homedir(), '.config/git-wrapped/config.json')
export function options(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries(
      [...bool, ...str].map((k) => [
        k,
        { type: bool.includes(k) ? ('boolean' as const) : ('string' as const) },
      ]),
    ),
  })
  const [op, arg] = positionals
  const explicit = [
    'demo',
    'generate',
    'collect',
    'analyze',
    'generate-story',
    'preview',
    'render',
    'doctor',
  ].includes(op)
  const cmd = explicit ? op : 'generate'
  if (values.help || !op) {
    console.log(help)
    return
  }
  if (positionals.length > (explicit && ['generate', 'collect'].includes(cmd) ? 2 : 1))
    throw Error('Sobran argumentos. Consulta --help.')
  const path = String(values.config || configPath)
  const config = values.config || existsSync(path) ? read(path, prefs) : {}
  const env = process.env
  function get(k: string, fallback?: string) {
    const val =
      values[k] ??
      env['WRAPPED_' + k.toUpperCase().replaceAll('-', '_')] ??
      fallback ??
      config[k as keyof typeof config]
    return val === undefined ? undefined : String(val)
  }
  const demo = cmd === 'demo',
    name = ['generate', 'collect'].includes(cmd) ? login.parse(explicit ? arg : op) : undefined
  const p = provider.optional().parse(get('provider'))
  const modelVar =
    p === 'bedrock'
      ? 'BEDROCK_MODEL_ID'
      : p === 'azure'
        ? 'AZURE_OPENAI_DEPLOYMENT'
        : p?.toUpperCase().replaceAll('-', '_') + '_MODEL'
  const zone = get('timezone') ?? 'UTC'
  if (!Intl.supportedValuesOf('timeZone').includes(zone))
    new Intl.DateTimeFormat('en', { timeZone: zone })
  const year = z.coerce
    .number()
    .int()
    .parse(
      get('year') ??
        new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric' }).format(new Date()),
    )
  const dry = !!(values['dry-run'] || values['inspect-prompt'])
  const style = {
    language: language.parse(get('language') ?? 'es'),
    tone: tone.parse(get('tone') ?? 'friendly'),
    seed: z.coerce
      .number()
      .int()
      .parse(get('seed') ?? 42),
    instructions: z.string().min(1).max(500).optional().parse(values.instructions),
    allowPrivateAggregates: !!values['allow-private-aggregates'],
  }
  const noAI = demo || !!values['no-ai'] || (!values.provider && get('no-ai') === 'true')
  if (
    ['generate', 'generate-story', 'demo'].includes(cmd) &&
    style.tone === 'custom' &&
    !style.instructions
  )
    throw Error('El tono custom exige --instructions.')
  const baseUrl =
    values['base-url'] ||
    env.WRAPPED_BASE_URL ||
    (p === 'azure'
      ? env.AZURE_OPENAI_ENDPOINT ||
        (env.AZURE_OPENAI_RESOURCE_NAME
          ? 'https://' + env.AZURE_OPENAI_RESOURCE_NAME + '.openai.azure.com'
          : undefined)
      : p === 'ollama'
        ? env.OLLAMA_BASE_URL
        : p === 'openai-compatible'
          ? env.OPENAI_COMPATIBLE_BASE_URL
          : undefined) ||
    (config.provider === p ? config['base-url'] : undefined)
  const model =
    values.model ||
    env.WRAPPED_MODEL ||
    env[modelVar] ||
    (config.provider === p ? config.model : undefined)
  if (values['base-url'] && !['azure', 'ollama', 'openai-compatible'].includes(p ?? ''))
    throw Error('Este proveedor usa su destino oficial. Retira --base-url.')
  return {
    cmd,
    name,
    config,
    path,
    p,
    model: model ? String(model) : undefined,
    modelVar,
    noAI,
    style,
    dry,
    baseUrl: baseUrl ? String(baseUrl) : undefined,
    year,
    timezone: zone,
    includePrivate: !!values['include-private'],
    refresh: !!values.refresh,
    profile: get('profile', env.AWS_PROFILE),
    region: get('region', env.AWS_REGION ?? env.AWS_DEFAULT_REGION),
    interactive: !!process.stdin.isTTY && !env.CI && !values['non-interactive'] && !dry,
    gap: z.coerce
      .number()
      .int()
      .positive()
      .parse(values['gap-days'] ?? 60),
    variant: slug.optional().parse(values.variant),
    format: format.parse(get('format') ?? 'vertical'),
    values,
  }
}
export type Options = NonNullable<ReturnType<typeof options>>
export async function settings(o: Options): Promise<Settings> {
  const rl = o.interactive
    ? createInterface({ input: process.stdin, output: process.stdout })
    : undefined
  let asked = false
  async function required(val: string | undefined, flag: string) {
    if (val) return val
    if (!rl) throw Error('Falta --' + flag + '. Configúralo o usa --no-ai.')
    asked = true
    return z
      .string()
      .min(1)
      .parse((await rl.question('--' + flag + ' > ')).trim())
  }
  try {
    const p = provider.parse(await required(o.p, 'provider'))
    const model = prefs.shape.model
      .unwrap()
      .parse(
        await required(
          o.model ||
            process.env[
              p === 'bedrock'
                ? 'BEDROCK_MODEL_ID'
                : p === 'azure'
                  ? 'AZURE_OPENAI_DEPLOYMENT'
                  : p.toUpperCase().replaceAll('-', '_') + '_MODEL'
            ],
          'model',
        ),
      )
    const region = p === 'bedrock' ? await required(o.region, 'region') : undefined
    const profile = p === 'bedrock' ? prefs.shape.profile.parse(o.profile) : undefined
    const baseUrl = ['azure', 'openai-compatible'].includes(p)
      ? await required(o.baseUrl, 'base-url')
      : p === 'ollama'
        ? o.baseUrl
        : undefined
    if (
      asked &&
      rl &&
      /^s/i.test(await rl.question('¿Guardar proveedor, modelo y preferencias sin secretos? [s/N] '))
    )
      save(o.path, prefs, {
        provider: p,
        model,
        region,
        profile,
        language: o.style.language,
        tone: o.style.tone,
        format: o.format,
      })
    return {
      provider: p,
      model,
      region,
      profile,
      baseUrl,
      json: !!o.values.json,
      retries: z.coerce
        .number()
        .int()
        .min(0)
        .max(1)
        .parse(o.values.retries ?? 0),
      apiVersion: p === 'azure' ? process.env.AZURE_OPENAI_API_VERSION : undefined,
    }
  } finally {
    rl?.close()
  }
}
