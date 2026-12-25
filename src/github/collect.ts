import { Octokit } from 'octokit'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DateTime } from 'luxon'
import { classify, empty, inside, range } from './common.ts'
import { kinds, snapshot, type Snapshot, type Repo } from '../schema.ts'
import { hash, read, save } from '../io.ts'
export function token() {
  const env = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (env) return env
  try {
    return execFileSync('gh', ['auth', 'token', '--hostname', 'github.com'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim()
  } catch {
    return ''
  }
}
const fields = 'id name nameWithOwner visibility createdAt owner{login} primaryLanguage{name}'
export const ownedQuery =
  'query Owned($login:String!,$cursor:String){user(login:$login){repositories(first:100,after:$cursor,ownerAffiliations:OWNER,orderBy:{field:CREATED_AT,direction:DESC}){nodes{' +
  fields +
  '} pageInfo{hasNextPage endCursor}}}}'
export const activityQuery = `query Activity($login:String!,$from:DateTime!,$to:DateTime!){
user(login:$login){contributionsCollection(from:$from,to:$to){
contributionCalendar{weeks{contributionDays{date contributionCount}}}
${kinds.map((k, i) => k + ':' + ['commit', 'pullRequest', 'issue', 'pullRequestReview'][i] + 'ContributionsByRepository(maxRepositories:50){repository{' + fields + '} contributions(first:100){nodes{occurredAt isRestricted ' + (i === 0 ? 'commitCount' : '') + '} pageInfo{hasNextPage}}}').join('\n')}
}}}`
type Remote = {
  id: string
  name: string
  nameWithOwner: string
  visibility: string
  owner: { login: string }
  createdAt: string
  primaryLanguage: { name: string } | null
}
type Page = { nodes: Remote[]; pageInfo: { hasNextPage: boolean; endCursor: string } }
type Group = {
  repository: Remote
  contributions: {
    nodes: { occurredAt: string; isRestricted: boolean; commitCount?: number }[]
    pageInfo: { hasNextPage: boolean }
  }
}
type Activity = Record<(typeof kinds)[number], Group[]> & {
  contributionCalendar: { weeks: { contributionDays: { date: string }[] }[] }
}
const failure = (status: number) =>
  status === 401 || status === 403
    ? 'Permisos de GitHub insuficientes'
    : status === 429
      ? 'Cuota GitHub agotada'
      : 'Error de red o respuesta de GitHub'
export async function collect(
  opts: {
    login: string
    year: number
    timezone: string
    includePrivate: boolean
    runId: string
    cache: string
    refresh: boolean
  },
  auth = token(),
  transport: typeof fetch = fetch,
  now = new Date(),
) {
  if (!auth)
    throw Error(
      'Configura GH_TOKEN, GITHUB_TOKEN o gh auth login para GraphQL. Sin red usa npm run demo.',
    )
  const { login, year, timezone, includePrivate, runId, cache, refresh } = opts
  const s = empty(login, runId, range(year, timezone, now), includePrivate)
  let requests = 0,
    blocked = false
  const client = new Octokit({
    auth,
    retry: { enabled: false },
    throttle: { enabled: false },
    log: { debug() {}, info() {}, warn() {}, error() {} },
    request: {
      fetch: async (url: string, init: RequestInit) => {
        for (let n = 0; ; n++) {
          if (blocked || ++requests > 180) throw Error('Cuota')
          const res = await transport(url, {
            ...init,
            redirect: 'error',
            signal: AbortSignal.timeout(15000),
          })
          if (
            res.status === 429 ||
            res.headers.get('x-ratelimit-remaining') === '0' ||
            res.headers.has('retry-after')
          ) {
            blocked = true
            return res
          }
          if (res.status < 500 || n) return res
          await new Promise((r) => setTimeout(r, 1000))
        }
      },
    },
  })
  const reason = (e: unknown) =>
    blocked || requests > 180
      ? 'Cuota o límite de peticiones. Reanuda más tarde.'
      : failure(Number((e as { status: number }).status))
  try {
    const { data: u } = await client.rest.users.getByUsername({ username: login })
    if (u.type !== 'User') throw Error('La cuenta no es personal (organización o bot)')
    s.accountId = Number(u.id)
    s.joined = u.created_at
    s.login = u.login
    if (includePrivate && (await client.rest.users.getAuthenticated()).data.id !== u.id)
      throw Error('--include-private exige la cuenta autenticada')
  } catch (e) {
    if (e instanceof Error && /^(La cuenta|--include)/.test(e.message)) throw e
    throw Error((e as { status: number }).status === 404 ? 'Usuario inexistente' : reason(e))
  }
  const key = hash([s.accountId, year, timezone, includePrivate, hash(auth), 'v1'])
  const dir = join(cache, includePrivate ? 'private' : 'public', key)
  // A short-lived capture pins the right boundary when resuming the current year.
  const cutoff = join(dir, 'capture.json')
  if (!refresh && existsSync(cutoff)) {
    const prev = read(cutoff, snapshot)
    const age = +now - Date.parse(prev.captured)
    if (age >= 0 && age < 3600000 && prev.accountId === s.accountId) {
      s.end = prev.end
      s.captured = prev.captured
      s.input = prev.input
    }
  }
  save(cutoff, snapshot, s)
  const paths = new Map<string, string>()
  function remember(r: Remote): Repo | undefined {
    if (!r || r.visibility !== 'PUBLIC') return
    const id = 'r' + hash(r.id).slice(0, 16)
    paths.set(id, r.nameWithOwner)
    let repo = s.repos.find((x) => x.id === id)
    if (!repo) {
      repo = {
        id,
        name: r.name,
        own: r.owner.login.toLowerCase() === login.toLowerCase(),
        created: r.createdAt,
        language: r.primaryLanguage?.name ?? null,
      }
      s.repos.push(repo)
    }
    return repo
  }
  function warn(source: keyof Snapshot['coverage'], msg: string) {
    s.coverage[source] = 'partial'
    if (!s.warnings.includes(msg)) s.warnings.push(msg)
  }
  async function graph<T>(query: string, vars: Record<string, unknown>, source: 'graph' | 'owned') {
    try {
      return await client.graphql<T>(query, { login, ...vars })
    } catch (e) {
      warn(source, reason(e) + ' · GraphQL parcial (' + source + ')')
      return (e as { data?: T }).data
    }
  }
  let cursor: string | null = null
  for (let page = 0; page < 10; page++) {
    const data: { user: { repositories: Page } } | undefined = await graph<{
      user: { repositories: Page }
    }>(ownedQuery, { cursor }, 'owned')
    const list: Page | undefined = data?.user?.repositories
    if (!list) {
      s.coverage.owned = page ? 'partial' : 'unavailable'
      break
    }
    for (const r of list.nodes) if (r && inside(r.createdAt, s)) remember(r)
    if (
      !list.pageInfo.hasNextPage ||
      list.nodes.some((r) => r && Date.parse(r.createdAt) < Date.parse(s.start))
    )
      break
    cursor = list.pageInfo.endCursor
    if (page === 9) warn('owned', 'Límite de páginas OWNER')
  }
  let observed = 0
  for (
    let start = DateTime.fromISO(s.start, { zone: timezone });
    +start < Date.parse(s.end);
    start = start.plus({ months: 1 })
  ) {
    const from = start.toJSDate().toISOString(),
      to = new Date(Math.min(+start.plus({ months: 1 }), Date.parse(s.end)) - 1).toISOString()
    const data = await graph<{ user: { contributionsCollection: Activity } }>(
      activityQuery,
      { from, to },
      'graph',
    )
    const cc = data?.user?.contributionsCollection
    if (!cc) {
      warn('graph', 'Mes inaccesible')
      continue
    }
    observed++
    for (const w of cc.contributionCalendar?.weeks ?? [])
      for (const d of w.contributionDays) if (d.date.startsWith(year + '-')) s.dates.push(d.date)
    for (const kind of kinds) {
      const groups = cc[kind]
      if (!groups || groups.length === 50) warn('graph', 'Límite o ausencia de grupos ' + kind)
      for (const group of groups ?? []) {
        if (!group?.repository || !group.contributions) {
          warn('graph', 'Grupo incompleto')
          continue
        }
        const r = remember(group.repository)
        if (!r && !includePrivate) continue
        if (group.contributions.pageInfo.hasNextPage)
          warn('graph', 'Más de 100 registros por mes y proyecto')
        for (const a of group.contributions.nodes) {
          if (
            !a ||
            a.isRestricted ||
            !inside(a.occurredAt, s) ||
            Date.parse(a.occurredAt) < Date.parse(from) ||
            Date.parse(a.occurredAt) > Date.parse(to)
          )
            continue
          const count = kind === 'commits' ? a.commitCount : 1
          if (!count) continue
          if (r)
            s.actions.push({
              id: 'a' + s.actions.length,
              repo: r.id,
              kind,
              count,
              date: a.occurredAt.slice(0, 10),
            })
          else if (group.repository.visibility === 'PRIVATE') s.privateCounts[kind] += count
        }
      }
    }
  }
  if (!observed) throw Error('Sin acceso a contributionsCollection. ' + s.warnings.join(' '))
  s.dates = [...new Set(s.dates)].sort()
  const targets = [
    ...new Set([...s.actions.filter((a) => a.kind === 'commits').map((a) => a.repo), ...paths.keys()]),
  ]
  if (targets.length > 40) warn('rest', 'Máximo 40 repositorios REST')
  let success = 0
  for (const id of targets.slice(0, 40)) {
    const [owner, repo] = paths.get(id)!.split('/')
    const file = join(dir, id + '.json')
    if (!refresh && existsSync(file)) {
      const prev = read(file, snapshot)
      if (prev.end === s.end && prev.accountId === s.accountId) {
        s.commits.push(...prev.commits)
        success++
        continue
      }
    }
    const seen = new Set<string>(),
      commits: Snapshot['commits'] = []
    let complete = false
    try {
      for (let page = 1; page <= 10; page++) {
        const { data } = await client.rest.repos.listCommits({
          owner,
          repo,
          author: s.login,
          since: new Date(Date.parse(s.start) - 1000).toISOString(),
          until: s.end,
          per_page: 100,
          page,
        })
        success++
        for (const x of data) {
          const at = x.commit.author?.date
          if (
            x.author?.id !== s.accountId ||
            x.author.type !== 'User' ||
            !at ||
            !inside(at, s) ||
            seen.has(x.sha)
          )
            continue
          seen.add(x.sha)
          commits.push({
            repo: id,
            id: id + '-' + hash(x.sha).slice(0, 16),
            sha: x.sha,
            at,
            ...classify(x.commit.message, x.parents.length > 1),
          })
        }
        if (data.length < 100) {
          complete = true
          break
        }
      }
      if (!complete) warn('rest', 'Límite de páginas REST')
    } catch (e) {
      if ((e as { status: number }).status === 409) {
        complete = true
        success++
      } else warn('rest', reason(e) + ' · REST ' + id)
    }
    s.commits.push(...commits)
    if (complete)
      save(file, snapshot, {
        ...s,
        repos: s.repos.filter((r) => r.id === id),
        dates: [],
        actions: [],
        commits,
      })
  }
  if (targets.length && !success) s.coverage.rest = 'unavailable'
  if (
    (s.coverage.graph !== 'complete' || s.coverage.owned !== 'complete') &&
    s.coverage.rest === 'complete'
  )
    s.coverage.rest = 'partial'
  if (!s.actions.length && !s.commits.length && Object.values(s.coverage).some((x) => x !== 'complete'))
    throw Error('Cobertura insuficiente. ' + s.warnings.join(' '))
  return snapshot.parse(s)
}
