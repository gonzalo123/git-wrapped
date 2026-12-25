import { describe, it, expect, vi, afterEach } from 'vitest'
import { options, settings } from '../src/cli/options.ts'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixture } from '../src/fixture.ts'
import { analyze } from '../src/analysis/index.ts'
import { localDraft, verify } from '../src/story/editor.ts'
import { makePlan } from '../src/story/plan.ts'
const path = join(mkdtempSync(join(tmpdir(), 'git-options-')), 'prefs.json')
writeFileSync(
  path,
  JSON.stringify({ provider: 'bedrock', model: 'saved', language: 'en', region: 'eu-west-1' }),
)
const parse = (...args: string[]) => options([...args, '--config', path, '--non-interactive'])!
afterEach(() => vi.unstubAllEnvs())
describe('CLI', () => {
  it('subcomando y precedencia', async () => {
    vi.stubEnv('BEDROCK_MODEL_ID', 'via-env')
    expect(parse('generate', 'preview').name).toBe('preview')
    expect(parse('luna-lab').style.language).toBe('en')
    expect((await settings(parse('luna-lab'))).model).toBe('via-env')
    expect((await settings(parse('generate', 'preview', '--model', 'flag'))).model).toBe('flag')
  })
  it('traversal, secrets, custom', () => {
    for (const args of [
      ['generate', '../demo'],
      ['render', '--variant', '../'],
      ['user', '--api-key', 'fake'],
      ['user', '--tone', 'custom'],
    ])
      expect(() => parse(...args)).toThrow()
  })
  it('midnight and beat map', () => {
    const s = fixture()
    s.commits = s.commits.slice(0, 12).map((c) => ({ ...c, at: '2024-01-03T23:01:00Z' }))
    const { metrics: m, insights: h } = analyze(s)
    expect(h.items.some((x) => x.id === 'hourPeak')).toBe(true)
    const style = { language: 'en', seed: 22, tone: 'professional' } as const,
      d = { s, m, h }
    const b = verify(d, style, localDraft(d, style))
    const p = makePlan(d, b, 'both', undefined, [5.2])
    expect(p.shots[0].frames).toBe(156)
    expect(p.shots.find((x) => x.type === 'clock')?.hero).toBe('00:00')
  })
})
