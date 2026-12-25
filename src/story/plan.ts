import { DateTime } from 'luxon'
import { hash } from '../io.ts'
import { plan, type Plan, type Shot } from '../schema.ts'
import { verify, type Board, type Data } from './editor.ts'
export function makePlan(
  d: Data,
  b: Board,
  format: Plan['format'],
  audio?: string,
  beats: number[] = [],
): Plan {
  const { s, h, m } = d
  verify(d, b, b)
  const es = b.language === 'es',
    t = (a: string, c: string) => (es ? a : c)
  const n = (x: number) => x.toLocaleString(es ? 'es-ES' : 'en-GB')
  const date = (x: string) =>
    DateTime.fromISO(x, { zone: s.timezone }).setLocale(b.language).toFormat('dd LLL')
  const period =
    date(s.start) + ' – ' + date(new Date(Date.parse(s.end) - 1).toISOString()) + ' ' + s.year
  const metric = (id: string) => m.items.find((m) => m.id === id)?.value
  let frames = 0
  const shots = b.scenes.map((line, i): Shot => {
    const { type, insightId: id, transition, punchline } = line
    const rows = (h.items.find((a) => a.id === id)?.rows ?? []).map((r) =>
      type === 'repeated-subject'
        ? { ...r, detail: DateTime.fromMillis(r.value, { zone: s.timezone }).toFormat('dd/LL') }
        : r,
    )
    const first = rows[0],
      v = Number(metric(id)),
      num = n(v)

    const titles: Record<string, string[]> = {
      total: [
        t('Tu firma en Git', 'Signed by you'),
        num,
        t(
          v === 1 ? 'commit verificado' : 'commits verificados',
          v === 1 ? 'verified commit' : 'verified commits',
        ),
      ],
      active: [
        t('El año, cuadrado a cuadrado', 'A year in squares'),
        num,
        t(v === 1 ? 'día con actividad' : 'días con actividad', v === 1 ? 'active day' : 'active days'),
      ],
      repeat: [
        t('La frase del año', 'The line of the year'),
        h.items.find((a) => a.id === id)?.rows[0]?.detail === 'cover'
          ? 'README'
          : t('Otra vez', 'On repeat'),
        num + t(' proyectos, el mismo asunto', ' projects, the same subject'),
      ],
      burst: [t('En cadena', 'Chain reaction'), num + ' × fix', first?.detail ?? ''],
      comeback: [
        t('El regreso', 'The comeback'),
        first?.detail ?? '',
        num +
          t(
            v === 1 ? ' día entre commits' : ' días entre commits',
            v === 1 ? ' day between commits' : ' days between commits',
          ),
      ],
      relay: [
        t('El relevo', 'Passing the baton'),
        date(String(metric('relay') ?? s.start).slice(0, 7) + '-01').slice(3),
        t('Líder mensual por días activos', 'Monthly leader by active days'),
      ],
      exceptional: [
        t('Fuera de escala', 'Off the scale') + ' · ' + (first ? date(first.label) : ''),
        num,
        t('commits. Mediana diaria', 'commits. Active day median') + ' ' + n(Number(metric('median'))),
      ],
      singleWeekend: [
        t('Sábado y domingo', 'Saturday and Sunday') + ' · ' + (first?.detail ? date(first.detail) : ''),
        num,
        t('commits en ', 'commits in ') + first?.label,
      ],
      weekend: [t('Fin de semana', 'Weekend'), num, t('de ', 'of ') + metric('total') + ' commits'],
      hourPeak: [t('La hora punta', 'Rush hour'), String(v).padStart(2, '0') + ':00', s.timezone],
      streak: [t('Sin saltar un día', 'No skipping'), num, t('días seguidos', 'days in a row')],
      external: [
        t('En terreno ajeno', 'Beyond your repos'),
        num,
        t(
          v === 1 ? 'proyecto ajeno' : 'proyectos ajenos',
          v === 1 ? 'external project' : 'external projects',
        ),
      ],
      prs: [t('A revisión', 'Proposals'), num, t('pull requests abiertas', 'pull requests opened')],
      reviews: [
        t('Con lupa', 'Under the lens'),
        num,
        t('contribuciones de revisión', 'review contributions'),
      ],
      issues: [t('En el tintero', 'On record'), num, t('issues abiertas', 'issues opened')],
      language: [
        t('Lenguaje principal', 'Primary language') + ' · ' + first?.label,
        num,
        t('repositorios con ese lenguaje', 'repositories with that language'),
      ],
      created: [
        t('Día de estreno', 'Opening night'),
        num,
        t(
          v === 1 ? 'repositorio propio creado' : 'repositorios propios creados',
          v === 1 ? 'new repository of yours' : 'new repositories of yours',
        ),
      ],
      projects: [
        t('De aquí para allá', 'Here and there'),
        num,
        t('proyectos activos', 'active projects'),
      ],
      conventional: [
        t('Conventional Commits', 'Conventional Commits'),
        num,
        t('asuntos con ese patrón', 'subjects matching the pattern'),
      ],
      opening: ['', String(s.year), ''],
      recap: [
        '@' + s.login,
        n(Number(metric('total'))),
        t(
          Number(metric('total')) === 1 ? 'commit verificado' : 'commits verificados',
          Number(metric('total')) === 1 ? 'verified commit' : 'verified commits',
        ),
      ],
    }
    const empty = !h.items.length
    if (type === 'recap' && (empty || !metric('total')))
      titles.recap = [
        '@' + s.login,
        String(s.year),
        empty
          ? t('Sin actividad pública observable', 'No public activity observed')
          : t('Actividad pública observada', 'Public activity observed'),
      ]
    const prize: Record<string, string> = {
      repeat:
        h.items.find((a) => a.id === id)?.rows[0]?.detail === 'cover'
          ? 'README Art Club'
          : t('Disco rayado', 'On repeat'),
      burst: t('Ritmo fix', 'Fix beat'),
      comeback: t('Bis, por favor', 'Encore'),
      relay: t('Relevo de oro', 'Golden baton'),
      streak: t('Hilo de oro', 'Golden thread'),
      singleWeekend: t('Club del sábado', 'Saturday club'),
    }
    const [title, hero, unit] =
      type === 'award'
        ? [t('Premio', 'Award'), prize[id] ?? linesForAward(titles[id]), '@' + s.login]
        : titles[id]
    const start = frames - (i && transition !== 'cut' ? 12 : 0)
    const minFrames = Math.ceil(
      30 *
        Math.max(
          line.durationSeconds,
          (title.length + hero.length + unit.length + punchline.length) / 16 + 1,
        ),
    )
    frames = start + minFrames
    const beat = beats.find((x) => Math.round(x * 30) >= frames && x * 30 <= frames + 15)
    if (beat !== undefined) frames = Math.round(beat * 30)
    return {
      type,
      id: type === 'award' ? 'award' : id,
      title,
      hero,
      unit,
      punchline,
      transition,
      start,
      frames: frames - start,
      rows:
        type === 'recap'
          ? [
              { label: t('Días activos', 'Active days'), value: Number(metric('active')) },
              { label: t('Proyectos', 'Projects'), value: Number(metric('projects')) },
            ]
          : rows,
    }
  })
  return plan.parse({
    schemaVersion: 1,
    runId: s.runId,
    input: hash([b, beats, audio]),
    login: s.login,
    year: s.year,
    language: b.language,
    period,
    synthetic: s.synthetic,
    partial: Object.values(s.coverage).some((x) => x !== 'complete'),
    seed: b.seed,
    frames,
    format,
    shots,
    audio,
    beats,
  })
}
function linesForAward(line: string[]) {
  return line[0].split(' · ')[0]
}
