import { DateTime } from 'luxon'
import { hash } from '../io.ts'
import type { Commit, Snapshot } from '../schema.ts'
export function range(year: number, timezone: string, now = new Date()) {
  const start = DateTime.fromObject({ year, month: 1, day: 1 }, { zone: timezone })
  if (!start.isValid || year < 2008 || year > now.getUTCFullYear() + 1 || +start >= +now)
    throw Error('Año futuro o zona IANA no válida')
  return {
    year,
    timezone,
    start: start.toJSDate().toISOString(),
    end: new Date(Math.min(+now, +start.plus({ years: 1 }))).toISOString(),
    captured: now.toISOString(),
  }
}
export const inside = (at: string, s: Pick<Snapshot, 'start' | 'end'>) =>
  Date.parse(at) >= Date.parse(s.start) && Date.parse(at) < Date.parse(s.end)
export function classify(message: string, merge = false) {
  const normalized = message
    .split(/[\r\n]/)[0]
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, ' ')
  const trivial =
    merge ||
    /^(?:merge\b|initial commit\b|first commit$|update readme(?:\.md)?$|wip$|update$|fix$)/.test(
      normalized,
    ) ||
    normalized.length < 7
  const terms = trivial
    ? []
    : [
        ...new Set(
          normalized.match(
            /\b(?:readme|docs|test|tests|refactor|deps|release|build|fix|add|style|lint|ci|feature)\b/g,
          ) ?? [],
        ),
      ]
  const category: Commit['category'] =
    terms.includes('readme') && /cover|portada/.test(normalized)
      ? 'cover'
      : terms.includes('docs')
        ? 'docs'
        : 'other'
  return {
    subject: trivial ? null : hash(normalized),
    terms,
    category,
    fix: !merge && /^(?:fix(?:es|ed)?|hotfix|corrige|arregla)\b/.test(normalized),
    conventional: !merge && /^[a-z]+(?:\([^)]+\))?!?:\s+/.test(normalized),
  }
}
export function empty(
  login: string,
  runId: string,
  period: ReturnType<typeof range>,
  includePrivate = false,
): Snapshot {
  return {
    schemaVersion: 1,
    runId,
    input: hash({ login, period, includePrivate }),
    login,
    ...period,
    includePrivate,
    accountId: 0,
    joined: '',
    synthetic: false,
    privateCounts: { commits: 0, prs: 0, reviews: 0, issues: 0 },
    sources: [
      'GitHub contributionsCollection / contributionCalendar',
      'REST commits (default branch)',
      'GraphQL repositories OWNER',
    ],
    filters: [
      'PUBLIC',
      'REST author.id = accountId',
      '[start,end)',
      'SHA unique globally for commit metrics',
      'no restricted totals',
      ...(includePrivate ? ['private counts only'] : []),
    ],
    dates: [],
    repos: [],
    actions: [],
    commits: [],
    warnings: [],
    coverage: { graph: 'complete', rest: 'complete', owned: 'complete' },
  }
}
