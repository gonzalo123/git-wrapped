import { classify, empty, range } from './github/common.ts'
import { hash } from './io.ts'
import { snapshot } from './schema.ts'
export function fixture(mode: 'active' | 'small' | 'empty' | 'partial' = 'active', runId = 'synthetic') {
  const s = empty('luna-lab', runId, range(2024, 'Europe/Madrid', new Date('2025-01-03T00:00:00Z')))
  s.synthetic = true
  s.sources = ['synthetic']
  s.accountId = 7
  s.joined = '2020-03-01T12:00:00Z'
  if (mode === 'empty') return snapshot.parse(s)
  s.repos = ['orbita', 'papel-pixel', 'sonda', 'radar', 'confeti']
    .slice(0, mode === 'small' ? 1 : 5)
    .map((name, i) => ({
      name,
      id: 'r' + i,
      own: i !== 3,
      created: '2024-01-01T00:00:00Z',
      language: ['Rust', 'Python', 'Rust', 'Go', 'TypeScript'][i],
    }))
  function add(repo: number, at: string, msg = 'feat: add orbit tests') {
    const id = 'c' + s.commits.length
    s.commits.push({ id, repo: 'r' + repo, at, sha: hash(id).slice(0, 40), ...classify(msg) })
    s.actions.push({ id: 'a' + id, repo: 'r' + repo, date: at.slice(0, 10), kind: 'commits', count: 1 })
  }
  add(0, '2024-02-28T23:10:00Z')
  if (mode === 'small') return snapshot.parse(s)
  for (let d = 0; d < 366; d++) {
    const day = new Date(Date.UTC(2024, 0, d + 1)).toISOString().slice(0, 10)
    s.dates.push(day)
    if (d % 3 === 0 || (d >= 55 && d < 68)) {
      const repo = d < 155 ? 0 : 1
      for (let i = 0; i < 1 + (d % 5); i++)
        add(
          repo,
          day + 'T' + String(8 + i * 2 + (d % 6)).padStart(2, '0') + ':14:00Z',
          'feat: add tests for ' + d + '-' + i,
        )
      if (d % 9 === 0)
        s.actions.push({
          id: 'pr' + d,
          repo: 'r3',
          date: day,
          kind: (['prs', 'reviews', 'issues'] as const)[(d / 9) % 3],
          count: 1,
        })
    }
  }
  for (const [i, t] of ['01-04', '05-19', '10-22'].entries())
    add(i, '2024-' + t + 'T14:00:00Z', 'docs: paint a tiny moon on the README cover')
  for (const d of ['02-12', '02-13', '10-23', '10-24'])
    add(2, '2024-' + d + 'T12:00:00Z', 'build: launch ' + d)
  for (let i = 0; i < 18; i++)
    add(1, '2024-09-11T14:' + String(i * 3).padStart(2, '0') + ':00Z', 'fix: align dial ' + i)
  for (let i = 0; i < 6; i++)
    add(4, '2024-07-0' + (6 + (i % 2)) + 'T12:0' + i + ':00Z', 'style: confetti ' + i)
  add(0, '2024-03-31T00:59:00Z')
  add(0, '2024-03-31T01:01:00Z')
  if (mode === 'partial') {
    s.coverage.rest = 'partial'
    s.coverage.graph = 'partial'
    s.warnings.push('fixture: truncated')
  }
  return snapshot.parse(s)
}
