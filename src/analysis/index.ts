import { DateTime } from 'luxon'
import type { Snapshot, Metric, Insight, Scene, Row, Commit } from '../schema.ts'
import { insights, metrics } from '../schema.ts'
import { hash } from '../io.ts'
import { inside } from '../github/common.ts'
const day = (date: string) => Date.parse(date) / 86400000
const unique = <T>(a: T[]) => [...new Set(a)]
// Filter normalized hashes so previously collected snapshots benefit too.
const setupSubjects = new Set(
  ['initial import', 'first import', 'initial version', 'initial setup', 'initial commit']
    .flatMap((text) =>
      ['', 'chore: ', 'feat: '].flatMap((prefix) => [prefix + text, prefix + text + '.']),
    )
    .map(hash),
)
function groups<T>(a: T[], key: (x: T) => string) {
  return Object.entries(Object.groupBy(a, key))
    .map(([k, v]) => [k, v!] as const)
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
}
function rank(rows: Row[]) {
  return rows.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'en'))
}
function chains<T>(xs: T[], next: (a: T, b: T) => boolean) {
  const result: T[][] = []
  xs.forEach((x, i) => {
    if (!i || !next(xs[i - 1], x)) result.push([])
    result.at(-1)!.push(x)
  })
  return result.sort((a, b) => b.length - a.length)
}
const interval = (a: Commit, b: Commit) => (Date.parse(b.at) - Date.parse(a.at)) / 60000
export function analyze(s: Snapshot, gap = 60) {
  const list: Metric[] = [],
    stories: Insight[] = []
  const meta = { schemaVersion: 1 as const, runId: s.runId, input: hash(s) }
  const actions = s.actions.filter((a) => a.date.startsWith(s.year + '-'))
  const all = [
    ...new Map(s.commits.filter((c) => inside(c.at, s)).map((c) => [c.repo + c.sha, c])).values(),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id))
  const commits = [...new Map(all.map((c) => [c.sha, c])).values()]
  const times = new Map(all.map((c) => [c.at, DateTime.fromISO(c.at, { zone: s.timezone })]))
  const local = (c: Commit) => times.get(c.at)!
  const date = (c: Commit) => local(c).toISODate()!
  const repos = new Map(s.repos.map((r) => [r.id, r]))
  const ids = (a: { id: string }[]) => a.map((x) => x.id)
  function add(
    id: string,
    value: Metric['value'],
    unit: string,
    definition: string,
    ev: { id: string }[] = actions,
    source: keyof Snapshot['coverage'] = 'graph',
    denominator: number | null = null,
  ) {
    const state = s.coverage[source]
    const m: Metric = {
      id,
      value: state === 'unavailable' ? null : value,
      unit,
      period: s.start + '/' + s.end,
      definition,
      source,
      scope: source === 'rest' ? 'public/default/' + s.timezone : 'public',
      coverage: value === null ? 'unavailable' : state,
      evidenceIds: ids(ev),
      denominator,
    }
    list.push(m)
    return m
  }
  function candidate(m: Metric, type: Scene, score: number, rows: Row[] = [], more: Metric[] = []) {
    if (m.value === null || (m.value === 0 && m.unit !== 'hour') || m.coverage === 'unavailable') return
    stories.push({
      id: m.id,
      kind: m.id,
      metricIds: [m, ...more].map((x) => x.id),
      evidenceIds: unique([m, ...more].flatMap((x) => x.evidenceIds)),
      allowedScenes: [type],
      relevance: score * (m.coverage === 'complete' ? 1 : 0.6),
      limitations: m.coverage === 'complete' ? [] : ['partial'],
      rows,
    })
  }
  const daily = groups(actions, (x) => x.date).map(([label, a]) => ({
    label,
    value: a.reduce((n, x) => n + x.count, 0),
  }))
  const active = add('active', daily.length, 'days', 'Fechas GitHub distintas con acciones públicas')
  const peak = rank([...daily])[0]
  add('peak', peak?.label ?? null, 'date', 'Máximo de acciones públicas por fecha. Primer empate')
  add('peakCount', peak?.value ?? null, 'actions', 'Acciones del día máximo')
  const distribution = (key: (r: Row) => string) =>
    rank(groups(daily, key).map(([label, d]) => ({ label, value: d.reduce((n, x) => n + x.value, 0) })))
  const months = distribution((d) => d.label.slice(0, 7))
  add('months', months, 'actions', 'Acciones por mes, en orden descendente')
  add(
    'weekdays',
    distribution((d) => String(DateTime.fromISO(d.label, { zone: 'utc' }).weekday)),
    'actions',
    'Acciones por día ISO de la semana',
  )
  const streak = chains(daily, (a, b) => day(b.label) - day(a.label) === 1)[0] ?? []
  const streakDays = new Set(streak.map((x) => x.label))
  const streakMetric = add(
    'streak',
    streak.length,
    'days',
    'Racha consecutiva de fechas públicas',
    actions.filter((x) => streakDays.has(x.date)),
  )
  const gh = actions.filter((a) => a.kind === 'commits')
  add(
    'credited',
    gh.reduce((n, a) => n + a.count, 0),
    'commits',
    'Suma de commitCount de GitHub',
    gh,
  )
  const total = add(
    'total',
    commits.length,
    'commits',
    'SHA únicos verificados en rama por defecto',
    commits,
    'rest',
  )
  const hours = Array.from({ length: 24 }, (_, i) => ({
    label: String(i),
    value: commits.filter((c) => local(c).hour === i).length,
  }))
  add('hours', hours, 'commits', 'Hora local de autoría', commits, 'rest')
  const weekend = commits.filter((c) => local(c).weekday >= 6)
  const wk = add(
    'weekend',
    weekend.length,
    'commits',
    'Commits en sábado o domingo',
    weekend,
    'rest',
    commits.length || null,
  )
  add(
    'sessions',
    chains(commits, (a, b) => interval(a, b) <= 45).filter((c) => c.length > 1).length,
    'groups',
    'Grupos de al menos dos commits separados como máximo 45 min',
    commits,
    'rest',
  )
  const owned = s.repos.filter((r) => r.own && inside(r.created, s))
  const created = add(
    'created',
    owned.length,
    'repos',
    'Repositorios propios públicos creados en el intervalo',
    owned,
    'owned',
  )
  const byRepo = groups(actions, (a) => a.repo)
  const display = (id: string) => {
    const name = repos.get(id)!.name
    const same = s.repos.filter((x) => x.name === name)
    return same.length > 1 ? name + ' · ' + (same.findIndex((x) => x.id === id) + 1) : name
  }
  const ranking = rank(
    byRepo.map(([id, a]) => ({
      label: display(id),
      value: unique(a.map((x) => x.date)).length,
      detail: id,
    })),
  )
  const projects = add('projects', ranking.length, 'repos', 'Repositorios con acciones públicas')
  add('leaders', ranking, 'days', 'Días distintos con acciones por proyecto')
  const days = ranking.reduce((n, r) => n + r.value, 0)
  add(
    'share',
    days ? ranking[0].value / days : null,
    'ratio',
    'Días del líder entre pares proyecto y día',
    actions,
    'graph',
    days || null,
  )
  const activeRepos = byRepo.map(([id]) => repos.get(id)!)
  const langs = rank(
    groups(
      activeRepos.filter((r) => r.language),
      (r) => r.language!,
    ).map(([label, a]) => ({ label, value: a.length })),
  )
  add('languages', langs, 'repos', 'Lenguaje principal actual por repositorio activo', activeRepos)
  const external = byRepo.filter(([id]) => !repos.get(id)!.own)
  const collab = add(
    'external',
    external.length,
    'repos',
    'Proyectos ajenos con acciones públicas',
    external.flatMap((x) => x[1]),
  )
  for (const kind of ['prs', 'issues', 'reviews'] as const) {
    const a = actions.filter((x) => x.kind === kind)
    const m = add(kind, a.length, 'actions', 'Contribuciones GraphQL de tipo ' + kind, a)
    if (a.length >= 2) candidate(m, 'big-number', kind === 'prs' ? 63 : 47)
  }
  const race: Row[] = []
  for (let i = 1; i <= 12; i++) {
    const month = s.year + '-' + String(i).padStart(2, '0')
    const top = rank(
      byRepo.map(([id, a]) => ({
        label: display(id),
        detail: id,
        value: unique(a.filter((x) => x.date.startsWith(month)).map((x) => x.date)).length,
      })),
    )[0]
    race.push({ label: month, value: top?.value ?? 0, detail: top?.value ? top.label : '' })
  }
  add('race', race, 'days', 'Líder mensual por días activos. Mes vacío interrumpe el relevo')
  const rest = (id: string, v: number, def: string, cs: Commit[], unit = 'commits') =>
    add(id, v, unit, def, cs, 'rest')
  const conventional = commits.filter((c) => c.conventional)
  const conv = rest(
    'conventional',
    conventional.length,
    'Patrón tipo(ámbito)! seguido de dos puntos y espacio',
    conventional,
  )
  add(
    'terms',
    rank(
      groups(
        commits.flatMap((c) => c.terms),
        (t) => t,
      ).map(([label, a]) => ({ label, value: a.length })),
    ),
    'subjects',
    'Palabras del vocabulario local por asunto',
    commits,
    'rest',
  )
  const counts = groups(commits, date).map(([label, a]) => ({ label, value: a.length }))
  const sorted = counts.map((x) => x.value).sort((a, b) => a - b)
  const median = sorted.length
    ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
    : null
  const med = add(
    'median',
    median,
    'commits',
    'Mediana diaria entre días con commits de autoría',
    commits,
    'rest',
    counts.length || null,
  )
  const perRepo = groups(all, (x) => x.repo)
  const detectors = {
    repeat() {
      const repeats = groups(
        all.filter((c) => c.subject && !setupSubjects.has(c.subject)),
        (c) => c.subject!,
      )
        .map(([, a]) => {
          const hashes = new Set<string>()
          return groups(a, (x) => x.repo).flatMap(([, b]) => {
            const c = b.find((x) => !hashes.has(x.sha))
            if (!c) return []
            hashes.add(c.sha)
            return [c]
          })
        })
        .filter((a) => a.length >= 2)
        .sort((a, b) => b.length - a.length)
      const a = repeats[0]?.sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
      if (a)
        candidate(
          rest(
            'repeat',
            a.length,
            'Asunto NFKC, minúsculas y espacios compactados, sin merges ni triviales',
            a,
            'repos',
          ),
          'repeated-subject',
          100,
          a.map((c) => ({ label: display(c.repo), value: +local(c), detail: c.category })),
        )
    },
    comeback() {
      if (s.coverage.rest !== 'complete') return
      const pause = perRepo
        .flatMap(([, a]) =>
          a.slice(1).map((c, i) => ({ first: a[i], last: c, n: day(date(c)) - day(date(a[i])) - 1 })),
        )
        .sort((a, b) => b.n - a.n)[0]
      if (pause && pause.n >= gap) {
        const { first, last, n } = pause
        candidate(
          rest(
            'comeback',
            n,
            'Fechas completas entre commits consecutivos del proyecto. Umbral ' + gap,
            [first, last],
            'days',
          ),
          'comeback',
          90,
          [first, last].map((c) => ({ label: date(c), value: +local(c), detail: display(c.repo) })),
        )
      }
    },
    relay() {
      const i = race.findIndex(
        (x, i) =>
          i > 0 &&
          x.detail &&
          race[i - 1].detail &&
          x.detail !== race[i - 1].detail &&
          race[i + 1]?.detail === x.detail,
      )
      if (i > 0 && s.coverage.graph === 'complete')
        candidate(
          add('relay', race[i].label, 'month', 'Cambio de líder sostenido al mes siguiente'),
          'repo-race',
          86,
          race,
        )
    },
    burst() {
      const a = perRepo
        .flatMap(([, a]) => chains(a, (x, y) => x.fix && y.fix && interval(x, y) <= 20))
        .sort((a, b) => b.length - a.length)[0]
      if (a?.length >= 3)
        candidate(
          rest('burst', a.length, 'Secuencia fix con saltos de hasta 20 minutos', a),
          'fix-burst',
          94,
          a.map((c) => ({
            label: local(c).toFormat('dd/LL HH:mm ZZ'),
            value: +local(c),
            detail: display(c.repo),
          })),
        )
    },
    exceptional() {
      const top = rank(counts)[0]
      if (median && sorted.length >= 10 && top.value >= median * 3 && s.coverage.rest === 'complete')
        candidate(
          rest(
            'exceptional',
            top.value,
            'Máximo diario ≥ 3 medianas y 10 días o más',
            commits.filter((c) => date(c) === top.label),
          ),
          'big-number',
          82,
          [top],
          [med],
        )
    },
    weekend() {
      const sat = perRepo.find(
        ([, a]) =>
          a.length >= 4 &&
          a.every((c) => local(c).weekday >= 6) &&
          unique(a.map(date)).length === 2 &&
          day(date(a.at(-1)!)) - day(date(a[0])) === 1,
      )
      if (sat && s.coverage.rest === 'complete')
        candidate(
          rest(
            'singleWeekend',
            sat[1].length,
            'Todos los commits observados del proyecto en un sábado y domingo',
            sat[1],
          ),
          'big-number',
          80,
          [{ label: display(sat[0]), value: 0, detail: date(sat[1][0]) }],
        )
      else if (commits.length >= 10 && weekend.length >= commits.length * 0.5)
        candidate(wk, 'big-number', 78, [], [total])
    },
  }
  Object.values(detectors).forEach((d) => d())
  candidate(total, 'big-number', 74)
  candidate(active, 'calendar', 76, daily)
  if (streak.length >= 3) candidate(streakMetric, 'streak', 71, streak)
  if (commits.length >= 8)
    candidate(
      add(
        'hourPeak',
        Number(rank([...hours])[0].label),
        'hour',
        'Hora modal de autoría',
        commits,
        'rest',
      ),
      'clock',
      72,
      hours,
    )
  candidate(
    collab,
    'collaboration',
    70,
    external.map(([id, a]) => ({ label: display(id), value: a.reduce((n, x) => n + x.count, 0) })),
  )
  if (created.value) candidate(created, 'big-number', 54)
  if (ranking.length >= 2) candidate(projects, 'big-number', 52)
  if (langs[0] && langs[0].value >= 2)
    candidate(
      add(
        'language',
        langs[0].value,
        'repos',
        'Proyectos activos con lenguaje principal más frecuente',
        activeRepos,
      ),
      'big-number',
      61,
      [langs[0]],
    )
  if (conventional.length >= 5) candidate(conv, 'big-number', 48)
  return {
    metrics: metrics.parse({ ...meta, items: list }),
    insights: insights.parse({
      ...meta,
      input: hash([meta.input, list, gap]),
      items: stories.sort((a, b) => b.relevance - a.relevance),
    }),
  }
}
