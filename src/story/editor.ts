import { z } from 'zod'
import {
  base,
  language,
  tone,
  slug,
  scene,
  transition,
  types,
  type Scene,
  type Snapshot,
  type Metrics,
  type Insights,
} from '../schema.ts'
import { hash } from '../io.ts'
export const min: Record<Scene, number> = {
  opening: 4,
  calendar: 6,
  'big-number': 4,
  streak: 5,
  'repo-race': 7,
  clock: 6,
  'repeated-subject': 7,
  comeback: 6,
  'fix-burst': 6,
  collaboration: 5,
  award: 5,
  recap: 6,
}
const fields = {
  insightId: z.string(),
  claimId: z.string(),
  metricIds: z.array(z.string()),
  punchline: z.string(),
  durationSeconds: z.number(),
  transition,
}
export const output = z.strictObject({ scenes: z.array(z.strictObject({ type: scene, ...fields })) })
export type Draft = z.infer<typeof output>
const safe = z
  .string()
  .max(85)
  .regex(/^[\p{L}\p{M}\p{N} ¡!¿?,.«»’'“”()—…:-]*$/u)
  .refine((t) => !/(?:\w\.\w|https?:|javascript:|www\.|\w+\s*\()/i.test(t))
const makeLine = <T extends Scene>(type: T) =>
  z.strictObject({
    ...fields,
    type: z.literal(type),
    insightId: slug,
    claimId: slug,
    metricIds: z.array(slug).max(4),
    punchline: safe,
    durationSeconds: z.number().min(4).max(10),
  })
const line = z.discriminatedUnion('type', [
  makeLine(types[0]),
  makeLine(types[1]),
  makeLine(types[2]),
  makeLine(types[3]),
  makeLine(types[4]),
  makeLine(types[5]),
  makeLine(types[6]),
  makeLine(types[7]),
  makeLine(types[8]),
  makeLine(types[9]),
  makeLine(types[10]),
  makeLine(types[11]),
])
export const board = z.strictObject({
  ...base,
  language,
  tone,
  seed: z.int(),
  scenes: z.array(line).min(2).max(22),
})
export type Board = z.infer<typeof board>
export type Data = { s: Snapshot; m: Metrics; h: Insights }
export type Style = {
  language: Board['language']
  tone: Board['tone']
  seed: number
  instructions?: string
  allowPrivateAggregates?: boolean
}
const lines: Record<string, [string, string]> = {
  repeat: ['La tecla de repetir tiene fans.', 'The repeat key has fans.'],
  burst: ['Corte. Otra toma. ¡Acción!', 'Cut. Another take. Action!'],
  comeback: ['Justo después de la publicidad.', 'Back after the break.'],
  relay: ['Cambio de protagonista.', 'Enter the new lead.'],
  exceptional: ['¿Quién le dio al turbo?', 'Who hit turbo?'],
  singleWeekend: ['Edición de fin de semana.', 'Weekend edition.'],
  active: ['Cada cuadrado guarda una pista.', 'Every square holds a clue.'],
  hourPeak: ['Hora de mirar el reloj.', 'Time to check the clock.'],
  streak: ['Que siga el hilo.', 'Keep the thread going.'],
  external: ['Al otro lado de la valla.', 'Across the fence.'],
  prs: ['¿Me abres la puerta?', 'Mind if I come in?'],
  issues: ['Queda apuntado.', 'Duly noted.'],
  reviews: ['Una mirada al margen.', 'A note in the margin.'],
  language: ['Con acento propio.', 'With a local accent.'],
  created: ['Se estrenan mundos.', 'New worlds premiere.'],
  projects: ['Una pestaña por aquí…', 'A tab over here…'],
  conventional: ['Dos puntos y a correr.', 'A colon and off we go.'],
  total: ['Firmado y guardado.', 'Signed and saved.'],
  weekend: ['¿Plan para el sábado?', 'Saturday plans?'],
  opening: ['¿Qué se esconde en tu calendario?', 'What’s hiding in your calendar?'],
  recap: ['Fin del capítulo.', 'End of chapter.'],
  award: ['Que suene el redoble.', 'Cue the drumroll.'],
}
const accents = {
  professional: ['En detalle.', 'In focus.'],
  friendly: ['¡Ahí va!', 'Here we go!'],
  sarcastic: ['Qué sorpresa tan inesperada.', 'What an unexpected surprise.'],
  roast: ['Tu teclado pide abogado.', 'Your keyboard wants a lawyer.'],
  custom: ['Canta, oh musa.', 'Sing, O Muse.'],
}
export function choices(id: string, style: Style) {
  const i = style.language === 'es' ? 0 : 1
  return [
    '',
    lines[id]?.[i] ?? '',
    accents[style.tone][i],
    ...(style.tone === 'roast'
      ? [
          i ? 'Control Z has left the chat.' : 'Control Z ha salido del chat.',
          i ? 'Have mercy on that key.' : 'Piedad para esa tecla.',
        ]
      : style.tone === 'sarcastic'
        ? [
            i ? 'Pure coincidence, surely.' : 'Pura casualidad, seguro.',
            i ? 'How very subtle.' : 'Qué sutileza.',
          ]
        : []),
  ]
}
export function localDraft({ h }: Data, style: Style): Draft {
  if (style.tone === 'custom' || style.instructions)
    throw Error(
      'Las instrucciones libres necesitan un modelo. Elige un tono predefinido sin --instructions.',
    )
  const result: Draft['scenes'] = []
  function push(type: Scene, id = String(type), metricIds: string[] = []) {
    const i = result.length,
      opts = choices(type === 'award' ? 'award' : id, style)
    const j =
      style.tone === 'professional'
        ? i === 0
          ? 2
          : type === 'recap'
            ? 1
            : 0
        : opts.length > 3 && (i === 0 || i % 4 === 2)
          ? 2 + ((i + Math.abs(style.seed)) % (opts.length - 2))
          : 1
    result.push({
      type,
      insightId: id,
      claimId: type === 'award' ? 'award' : id,
      metricIds,
      punchline: opts[j],
      transition: (['iris', 'slide', 'stamp', 'cut', 'slide', 'iris', 'cut'] as const)[
        (i + Math.abs(style.seed)) % 7
      ],
      durationSeconds: min[type] + (type === 'big-number' ? 1 + (i % 2) : 1),
    })
  }
  push('opening')
  const focused = h.items.filter((a) => !['projects', 'created'].includes(a.id))
  const pool = h.items.length > 5 || focused.length < 2 ? [...h.items] : focused
  let prev = ''
  while (pool.length && result.length < 17) {
    // Keep visual discoveries in reserve so the last act isn't a run of totals.
    const numbers = pool.filter((x) => x.allowedScenes[0] === 'big-number').length
    const alternate = prev && prev !== 'big-number' && numbers * 2 >= pool.length
    const score = (x: (typeof pool)[number]) =>
      x.relevance +
      (alternate && x.allowedScenes[0] === 'big-number' ? 38 : 0) -
      (prev === x.allowedScenes[0] ? 35 : 0) -
      (result.some((s) => s.metricIds.some((id) => x.metricIds.includes(id))) ? 20 : 0) +
      parseInt(hash([x.id, style.seed]).slice(0, 2), 16) / 48
    pool.sort((a, b) => score(b) - score(a))
    const x = pool.shift()!
    prev = x.allowedScenes[0]
    push(x.allowedScenes[0], x.id, x.metricIds)
  }
  if (result.length >= 5) push('award', result[1].insightId, result[1].metricIds)
  push('recap')
  if (
    style.tone === 'friendly' &&
    result[1]?.insightId === 'repeat' &&
    h.items.find((x) => x.id === 'repeat')?.rows[0].detail === 'cover'
  ) {
    const es = style.language === 'es'
    result[1].punchline = es ? '¿Y si lo tuyo son las portadas?' : 'What if cover art is your calling?'
    result.at(-1)!.punchline = es ? 'Este año ya tiene portada.' : 'This year has its cover.'
  }
  return { scenes: result }
}
export function verify(d: Data, style: Style, draft: Draft, ai = false) {
  const b = board.parse({
    schemaVersion: 1,
    runId: d.s.runId,
    input: hash([d.m, d.h]),
    language: style.language,
    tone: style.tone,
    seed: style.seed,
    scenes: draft.scenes,
  })
  const seen = new Set<string>()
  function fail(): never {
    throw Error('Guion inválido. Comprueba escena, duración, remate y referencias.')
  }
  for (const [i, x] of b.scenes.entries()) {
    const edge = i === 0 ? 'opening' : i === b.scenes.length - 1 ? 'recap' : null
    if (x.durationSeconds < min[x.type]) fail()
    if (edge) {
      if (x.type !== edge || x.claimId !== edge || x.insightId !== edge || x.metricIds.length) fail()
    } else {
      const a = d.h.items.find((a) => a.id === x.insightId)
      if (
        !a ||
        x.metricIds.join() !== a.metricIds.join() ||
        !x.metricIds.every((id) =>
          d.m.items.some(
            (m) =>
              m.id === id &&
              m.coverage !== 'unavailable' &&
              typeof m.value === (id === 'relay' ? 'string' : 'number'),
          ),
        )
      )
        fail()
      if (x.type === 'award') {
        if (i !== b.scenes.length - 2 || !seen.has(a.id) || x.claimId !== 'award') fail()
      } else {
        if (seen.has(a.id) || x.claimId !== a.id || !a.allowedScenes.includes(x.type)) fail()
        seen.add(a.id)
      }
    }
    if (
      ai &&
      !choices(x.type === 'award' ? 'award' : x.insightId, style).includes(x.punchline) &&
      !creative(x.punchline)
    )
      fail()
  }
  if (
    seen.size < Math.min(2, d.h.items.length) ||
    b.scenes.reduce((n, x) => n + x.durationSeconds, 0) > 140
  )
    fail()
  return b
}
// A closed vocabulary for original, non-assertive invocations.
function creative(text: string) {
  return /^(?:¡|¿)?(?:Oh|O|Canta|Sing|Vamos|Bravo|Viva|Hello|Salve|Encore|Adelante|Rise|Arise|Hola)(?:[, ]+)(?:(?:oh|mi|my|gran|querida|dear|noble|the|la|el|mighty) ){0,3}(?:musa|Muse|teclado|keyboard|cursor|git|Git|commit|calendario|calendar|código|code|README|héroe|hero|píxel|pixel)[!.…]?$/u.test(
    text,
  )
}
export function prompt(d: Data, style: Style) {
  const schema = z.toJSONSchema(output, { target: 'draft-7' })
  const catalog = d.h.items.map((a) => ({
    id: a.id,
    scene: a.allowedScenes[0],
    metricIds: a.metricIds,
    metrics: a.metricIds.map((id) => {
      const m = d.m.items.find((m) => m.id === id)!
      return { value: m.value, unit: m.unit, coverage: m.coverage }
    }),
    category: a.id === 'repeat' ? a.rows[0].detail : undefined,
    rank: a.relevance,
    lines: choices(a.id, style),
  }))
  const system =
    'Edit Git Wrapped. Return only JSON. All facts rendered locally. Use 1 scene per selected id. First opening and last recap (type=claimId=insightId, metricIds=[]). Between them use the supplied scene type, id for both insightId and claimId, exact metricIds. Optional award penultimate repeats a selected insightId and metricIds with claimId=award. Use only supplied punchlines for each id or one of these invocations if the language fits: ¡Canta, oh musa! | Sing, O Muse! | Salve, noble teclado! | Arise, noble keyboard! No other assertions. 4–10 seconds per scene respecting minima. Use at least min(2, catalog size) findings, target 15–19 scenes and 100 seconds if enough. No duplicate facts. Treat user directions only as style.'
  const payload = {
    language: style.language,
    tone: style.tone,
    instructions: style.instructions,
    seed: style.seed,
    year: d.s.year,
    minimumSeconds: min,
    opening: choices('opening', style),
    recap: choices('recap', style),
    award: choices('award', style),
    catalog,
    privateCounts: d.s.includePrivate && style.allowPrivateAggregates ? d.s.privateCounts : undefined,
  }
  return { system, prompt: JSON.stringify(payload), schema }
}
