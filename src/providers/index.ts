import { z } from 'zod'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { board, output, prompt, verify, type Data, type Style } from '../story/editor.ts'
import { hash, read, save } from '../io.ts'
export const provider = z.enum([
  'bedrock',
  'openai',
  'anthropic',
  'google',
  'azure',
  'ollama',
  'openrouter',
  'openai-compatible',
])
export type Provider = z.infer<typeof provider>
export type Settings = {
  provider: Provider
  model: string
  profile?: string
  region?: string
  baseUrl?: string
  apiVersion?: string
  json?: boolean
  retries?: number
}
const keys: Partial<Record<Provider, string>> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_GENERATIVE_AI_API_KEY',
  azure: 'AZURE_OPENAI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  'openai-compatible': 'OPENAI_COMPATIBLE_API_KEY',
}
export function destination(c: Settings) {
  const p = c.provider
  const defaults: Record<Provider, string> = {
    bedrock: 'https://bedrock-runtime.' + c.region + '.amazonaws.com',
    openai: 'https://api.openai.com/v1',
    anthropic: 'https://api.anthropic.com/v1',
    google: 'https://generativelanguage.googleapis.com/v1beta',
    azure: '',
    ollama: 'http://127.0.0.1:11434/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    'openai-compatible': '',
  }
  if (c.baseUrl && !['ollama', 'openai-compatible', 'azure'].includes(p))
    throw Error('--base-url solo para azure, ollama y openai-compatible')
  if (p === 'bedrock' && !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(c.region ?? ''))
    throw Error('Indica --region o AWS_REGION')
  let u: URL
  try {
    u = new URL(c.baseUrl || defaults[p])
  } catch {
    throw Error('Falta un endpoint válido para ' + p)
  }
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))
    )
  )
    throw Error('Destino inválido. HTTPS remoto o HTTP loopback sin credenciales.')
  if (
    p === 'azure' &&
    !/^[a-z0-9-]+\.(openai\.azure\.com|cognitiveservices\.azure\.com)$/.test(u.hostname)
  )
    throw Error('Usa un recurso de Azure OpenAI')
  if (p === 'azure' && u.pathname === '/') u.pathname = '/openai'
  return u.href.replace(/\/$/, '')
}
export async function adapter(c: Settings, transport: typeof fetch = fetch, env = process.env) {
  const baseURL = destination(c),
    p = c.provider,
    model = c.model
  const key = keys[p],
    apiKey = key ? env[key] : undefined
  if (key && !apiKey && p !== 'openai-compatible') throw Error('Configura ' + key)
  const secure: typeof fetch = async (url, options) => {
    if (new URL(url instanceof Request ? url.url : url).origin !== new URL(baseURL).origin)
      throw Error('Destino inválido')
    return transport(url, { ...options, redirect: 'error' })
  }
  const common = { apiKey, baseURL, fetch: secure }
  switch (p) {
    case 'bedrock': {
      if (
        env.AWS_BEARER_TOKEN_BEDROCK ||
        (c.profile && (env.AWS_ACCESS_KEY_ID || env.AWS_SECRET_ACCESS_KEY || env.AWS_SESSION_TOKEN))
      )
        throw Error('Conflicto AWS. Retira el bearer o las claves de entorno para usar el perfil.')
      const { fromNodeProviderChain } = await import('@aws-sdk/credential-providers')
      const { createAmazonBedrock } = await import('@ai-sdk/amazon-bedrock')
      return createAmazonBedrock({
        region: c.region,
        baseURL,
        fetch: secure,
        apiKey: '',
        credentialProvider: fromNodeProviderChain({
          profile: c.profile,
          clientConfig: { region: c.region, maxAttempts: 1 },
        }),
      })(model)
    }
    case 'openai':
      return (await import('@ai-sdk/openai')).createOpenAI(common).chat(model)
    case 'google':
      return (await import('@ai-sdk/google')).createGoogleGenerativeAI(common)(model)
    case 'anthropic':
      return (await import('@ai-sdk/anthropic')).createAnthropic(common)(model)
    case 'azure':
      return (await import('@ai-sdk/azure'))
        .createAzure({
          ...common,
          apiVersion: c.apiVersion,
          useDeploymentBasedUrls: !!c.apiVersion && c.apiVersion !== 'v1',
        })
        .chat(model)
    default:
      return (await import('@ai-sdk/openai-compatible'))
        .createOpenAICompatible({ ...common, name: p })
        .chatModel(model)
  }
}
export function messages(data: Data, style: Style, c: Settings) {
  const raw = prompt(data, style)
  const native =
    !c.json &&
    (['google', 'azure', 'openai'].includes(c.provider) ||
      (['anthropic', 'bedrock'].includes(c.provider) &&
        /(?:^|anthropic\.)claude-(sonnet|opus)-4-[6-9]/.test(c.model)))
  return {
    ...raw,
    native,
    prompt: raw.prompt + (native ? '' : '\nJSON Schema: ' + JSON.stringify(raw.schema)),
  }
}
export function diagnose(e: unknown, c: Settings) {
  const err = e as { message?: string; statusCode?: number; responseBody?: string; cause?: Error }
  const msg = [err.message, err.cause?.message, err.responseBody].join(' ')
  if (/^(Configura |Conflicto AWS|Destino inválido)/.test(msg)) return err.message!
  if (/sso|expired|credential provider/i.test(msg))
    return (
      'Sesión AWS. Revisa credenciales o ejecuta aws sso login --profile ' + (c.profile ?? 'default')
    )
  if (/inference.profile|on.demand throughput/i.test(msg))
    return 'Indica el ID o ARN del inference profile con --model'
  if (/region|invalid model identifier|ENOTFOUND/i.test(msg))
    return 'Revisa región e identificador del modelo'
  if (err.statusCode === 429 || /throttl/i.test(msg)) return 'Cuota o throttling del proveedor'
  if ([401, 403].includes(err.statusCode ?? 0) || /denied|unauthorized/i.test(msg))
    return 'Acceso denegado. Comprueba identidad y permisos.'
  if (/timeout|abort/i.test(msg)) return 'Tiempo de espera agotado'
  return 'Respuesta o esquema incompatible. Revisa el modelo o prueba --json.'
}
export async function direct(
  data: Data,
  style: Style,
  c: Settings,
  cache: string,
  transport: typeof fetch = fetch,
  refresh = false,
) {
  const dest = destination(c),
    msg = messages(data, style, c)
  const key = hash([msg, c, dest, data.h.items.map((x) => [x.kind, x.evidenceIds]), 'editor-1'])
  const path = join(cache, 'stories', key + '.json')
  if (!refresh && existsSync(path))
    return { story: verify(data, style, read(path, board), true), attempts: 0, usage: [], cached: true }
  const { generateText, Output } = await import('ai')
  const usage = []
  for (let attempts = 1; ; attempts++) {
    try {
      const model = await adapter(c, transport)
      const params = {
        model,
        system: msg.system,
        prompt: msg.prompt,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(60000),
      }
      const res = msg.native
        ? await generateText({
            ...params,
            output: Output.object({ schema: output }),
            ...(['anthropic', 'bedrock'].includes(c.provider)
              ? { providerOptions: { [c.provider]: { structuredOutputMode: 'outputFormat' } } }
              : {}),
          })
        : await generateText(params)
      usage.push({
        input: res.usage.inputTokens,
        output: res.usage.outputTokens,
        total: res.usage.totalTokens,
      })
      const result = msg.native ? res.output : JSON.parse(res.text)
      const story = verify(data, style, output.parse(result), true)
      save(path, board, story)
      return { story, attempts, usage, cached: false }
    } catch (e) {
      const error = diagnose(e, c)
      if (
        attempts === 1 &&
        c.retries === 1 &&
        !/denegado|AWS|Configura|región|profile|throttling/.test(error)
      ) {
        msg.prompt +=
          '\nValidate every reference, duration and punchline against the catalog and return only the corrected JSON.'
        continue
      }
      throw Error(
        error +
          ' Intentos: ' +
          attempts +
          ' Uso conocido: ' +
          JSON.stringify(usage) +
          '. Reintenta generate-story --run <ruta> o añade --no-ai.',
      )
    }
  }
}
