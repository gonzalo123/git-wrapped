import { fixture } from '../fixture.ts'
import { analyze } from '../analysis/index.ts'
import { localDraft, verify } from '../story/editor.ts'
import { makePlan } from '../story/plan.ts'
import { write } from '../io.ts'
const s = fixture(),
  { metrics: m, insights: h } = analyze(s),
  data = { s, m, h },
  style = { language: 'es', tone: 'friendly', seed: 42 } as const
const p = makePlan(data, verify(data, style, localDraft(data, style)), 'both')
write('.cache/examples.json', JSON.stringify({ p }))
