import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { Film } from '../video/Film.tsx'
import type { Plan } from '../schema.ts'
fetch('/plan')
  .then((r) => r.json())
  .then((p: Plan) => {
    const wide = p.format === 'landscape'
    createRoot(document.getElementById('root')!).render(
      <Player
        component={Film}
        inputProps={{ p }}
        durationInFrames={p.frames}
        compositionWidth={wide ? 1920 : 1080}
        compositionHeight={wide ? 1080 : 1920}
        fps={30}
        controls
        loop
        style={{ width: wide ? 'min(96vw,166vh)' : 'min(96vw,53vh)' }}
      />,
    )
  })
