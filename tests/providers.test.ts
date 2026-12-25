import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  direct,
  provider,
  destination,
  diagnose,
  adapter,
  messages,
  type Provider,
  type Settings,
} from '../src/providers/index.ts'
import { fixture } from '../src/fixture.ts'
import { analyze } from '../src/analysis/index.ts'
import { localDraft } from '../src/story/editor.ts'
const s = fixture('small'),
  { metrics: m, insights: h } = analyze(s),
  data = { s, m, h }
const style = { language: 'en', tone: 'friendly', seed: 42 } as const
const arn = 'arn:aws:bedrock:eu-west-1:123456789012:application-inference-profile/xyz:123'
const hosts = {
  bedrock: 'bedrock-runtime.eu-west-1.amazonaws.com',
  openai: 'api.openai.com',
  google: 'generativelanguage.googleapis.com',
  anthropic: 'api.anthropic.com',
  azure: 'fake.openai.azure.com',
  ollama: '127.0.0.1',
  openrouter: 'openrouter.ai',
  'openai-compatible': 'example.invalid',
}
const keys = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'OPENROUTER_API_KEY',
  'AZURE_OPENAI_API_KEY',
  'OPENAI_COMPATIBLE_API_KEY',
]
beforeEach(() => {
  for (const k of keys) vi.stubEnv(k, 'SENTINEL-' + k)
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'EXAMPLE')
    .stubEnv('AWS_SECRET_ACCESS_KEY', 'dummy')
    .stubEnv('AWS_SESSION_TOKEN', 'fake-session')
    .stubEnv('AWS_PROFILE', undefined)
    .stubEnv('AWS_BEARER_TOKEN_BEDROCK', undefined)
})
afterEach(() => vi.unstubAllEnvs())
function config(p: Provider): Settings {
  return {
    provider: p,
    model: p === 'bedrock' ? arn : 'test-model',
    region: 'eu-west-1',
    baseUrl:
      p === 'azure'
        ? 'https://fake.openai.azure.com'
        : p === 'openai-compatible'
          ? 'https://example.invalid/v1'
          : undefined,
  }
}
const cache = () => mkdtempSync(join(tmpdir(), 'git-model-'))
function response(p: Provider, text: string) {
  if (p === 'bedrock')
    return Response.json({
      output: { message: { role: 'assistant', content: [{ text }] } },
      stopReason: 'end_turn',
      usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
    })
  if (p === 'google')
    return Response.json({
      candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2, totalTokenCount: 3 },
    })
  if (p === 'anthropic')
    return Response.json({
      type: 'message',
      role: 'assistant',
      model: 'test-model',
      id: 'msg_dummy',
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 2 },
    })
  return Response.json({
    id: '1',
    model: 'test-model',
    created: 1,
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
  })
}
it.each(provider.options)('%s · wire request, isolation and cache', async (p) => {
  const c = config(p),
    dir = cache()
  let count = 0,
    target = '',
    body = '',
    headers = ''
  const fake: typeof fetch = async (url, options) => {
    count++
    target = String(url)
    body = String(options?.body)
    headers = JSON.stringify(Object.fromEntries(new Headers(options?.headers)))
    return response(p, JSON.stringify(localDraft(data, style)))
  }
  const result = await direct(data, style, c, dir, fake)
  expect(result.attempts).toBe(1)
  expect(new URL(target).hostname).toBe(hosts[p])
  expect(body).not.toContain('SENTINEL')
  expect(body).not.toContain('"tools"')
  expect(body).toContain('metricIds')
  if (p === 'bedrock') {
    expect(decodeURIComponent(target)).toContain(arn)
    expect(headers).toContain('fake-session')
  } else if (p === 'ollama') expect(headers).not.toContain('SENTINEL')
  else
    expect(headers + target).toContain(
      'SENTINEL-' +
        {
          google: keys[2],
          anthropic: keys[1],
          azure: keys[4],
          openai: keys[0],
          openrouter: keys[3],
          'openai-compatible': keys[5],
        }[p],
    )
  expect((await direct(data, style, c, dir, fake)).attempts).toBe(0)
  expect(count).toBe(1)
})
it.each(provider.options)('%s · malformed, reference, timeout and auth', async (p) => {
  const c = config(p)
  expect(messages(data, style, c).schema).toHaveProperty('properties')
  for (const mode of ['auth', 'timeout', 'bad', 'ref']) {
    let n = 0
    await expect(
      direct(data, style, c, cache(), async () => {
        n++
        if (mode === 'auth') return Response.json({ error: { message: 'SENTINEL' } }, { status: 401 })
        if (mode === 'timeout') throw Error('timeout')
        const d = localDraft(data, style)
        d.scenes[1].metricIds = ['unknown']
        return response(p, mode === 'bad' ? 'invalid' : JSON.stringify(d))
      }),
    ).rejects.toThrow(mode === 'auth' ? 'denegado' : 'Intentos')
    expect(n).toBe(1)
  }
})
it('AWS conflict and diagnoses, HTTPS only, repair once', async () => {
  const c = config('bedrock')
  await expect(adapter({ ...c, profile: 'demo' })).rejects.toThrow('Conflicto')
  for (const [msg, expected] of [
    ['expired', 'sso login'],
    ['region', 'región'],
    ['on-demand throughput', 'profile'],
    ['throttling', 'Cuota'],
  ])
    expect(diagnose(Error(msg), c)).toContain(expected)
  expect(() => destination({ ...config('ollama'), baseUrl: 'http://remote.invalid' })).toThrow()
  let n = 0
  await direct(data, style, { ...config('ollama'), retries: 1 }, cache(), async () =>
    response('ollama', n++ ? JSON.stringify(localDraft(data, style)) : 'oops'),
  )
  expect(n).toBe(2)
})
it('Bedrock native Claude mode sends a schema and no tools', async () => {
  let wire = ''
  const c = { ...config('bedrock'), model: 'eu.anthropic.claude-sonnet-4-6' }
  await direct(data, style, c, cache(), async (_, req) => {
    wire = String(req?.body)
    return response('bedrock', JSON.stringify(localDraft(data, style)))
  })
  expect(wire).toContain('metricIds')
  expect(wire).not.toContain('toolConfig')
  expect(wire).toMatch(/outputConfig|output_config/)
})
