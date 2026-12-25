import { z } from 'zod'
export const login = z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?!-|$)){0,38}$/)
export const slug = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/)
export const base = { schemaVersion: z.literal(1), runId: slug, input: z.string() }
export const language = z.enum(['es', 'en'])
export const tone = z.enum(['friendly', 'professional', 'sarcastic', 'roast', 'custom'])
export const format = z.enum(['vertical', 'landscape', 'both'])
export const types = [
  'opening',
  'calendar',
  'big-number',
  'streak',
  'repo-race',
  'clock',
  'repeated-subject',
  'comeback',
  'fix-burst',
  'collaboration',
  'award',
  'recap',
] as const
export const scene = z.enum(types)
export type Scene = z.infer<typeof scene>
export const transition = z.enum(['stamp', 'slide', 'iris', 'cut'])
export const row = z.strictObject({
  label: z.string(),
  value: z.number(),
  detail: z.string().optional(),
})
export type Row = z.infer<typeof row>
export const shot = z.strictObject({
  type: scene,
  id: slug,
  transition,
  start: z.int().nonnegative(),
  frames: z.int().positive(),
  title: z.string(),
  hero: z.string(),
  unit: z.string(),
  punchline: z.string(),
  rows: z.array(row),
})
export type Shot = z.infer<typeof shot>
export const plan = z.strictObject({
  ...base,
  login,
  year: z.int(),
  language,
  period: z.string(),
  synthetic: z.boolean(),
  partial: z.boolean(),
  seed: z.int(),
  frames: z.int().positive(),
  format,
  beats: z.array(z.number()).default([]),
  shots: z.array(shot).min(1),
  audio: z
    .string()
    .regex(/^track\.(mp3|wav|m4a|aac|ogg)$/)
    .optional(),
})
export type Plan = z.infer<typeof plan>
export const coverage = z.enum(['complete', 'partial', 'unavailable'])
export const repo = z.strictObject({
  id: slug,
  name: z.string().regex(/^[\w.-]{1,100}$/),
  own: z.boolean(),
  created: z.iso.datetime({ offset: true }),
  language: z.string().max(80).nullable(),
})
export type Repo = z.infer<typeof repo>
export const kinds = ['commits', 'prs', 'issues', 'reviews'] as const
const action = z.strictObject({
  id: slug,
  repo: slug,
  date: z.iso.date(),
  kind: z.enum(kinds),
  count: z.int().positive(),
})
export const commit = z.strictObject({
  id: slug,
  repo: slug,
  sha: z.string().regex(/^[a-f0-9]{40,64}$/),
  at: z.iso.datetime({ offset: true }),
  subject: z.string().length(64).nullable(),
  fix: z.boolean(),
  conventional: z.boolean(),
  terms: z.array(z.string()),
  category: z.enum(['cover', 'docs', 'other']),
})
export type Commit = z.infer<typeof commit>
export const snapshot = z.strictObject({
  ...base,
  login,
  year: z.int(),
  timezone: z.string(),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  captured: z.iso.datetime(),
  accountId: z.number(),
  joined: z.string(),
  synthetic: z.boolean(),
  includePrivate: z.boolean(),
  privateCounts: z.record(z.enum(kinds), z.int().nonnegative()),
  sources: z.array(z.string()),
  filters: z.array(z.string()),
  dates: z.array(z.iso.date()),
  repos: z.array(repo),
  actions: z.array(action),
  commits: z.array(commit),
  coverage: z.record(z.enum(['graph', 'rest', 'owned']), coverage),
  warnings: z.array(z.string()),
})
export type Snapshot = z.infer<typeof snapshot>
export const metric = z.strictObject({
  id: slug,
  value: z.union([z.number(), z.string(), z.array(row), z.null()]),
  unit: z.string(),
  period: z.string(),
  scope: z.string(),
  source: z.string(),
  definition: z.string(),
  denominator: z.number().nullable(),
  coverage,
  evidenceIds: z.array(slug),
})
export type Metric = z.infer<typeof metric>
export const metrics = z.strictObject({ ...base, items: z.array(metric) })
export type Metrics = z.infer<typeof metrics>
export const insight = z.strictObject({
  id: slug,
  kind: slug,
  metricIds: z.array(slug),
  evidenceIds: z.array(slug),
  allowedScenes: z.array(scene),
  relevance: z.number(),
  limitations: z.array(z.string()),
  rows: z.array(row),
})
export type Insight = z.infer<typeof insight>
export const insights = z.strictObject({ ...base, items: z.array(insight) })
export type Insights = z.infer<typeof insights>
