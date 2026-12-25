import { Composition, registerRoot, getInputProps } from 'remotion'
import type { Plan } from '../schema.ts'
import { Film } from './Film.tsx'
function Root() {
  const { p, wide } = getInputProps() as { p: Plan; wide: boolean }
  return (
    <Composition
      id="Wrapped"
      component={Film}
      defaultProps={{ p }}
      durationInFrames={p.frames}
      fps={30}
      width={wide ? 1920 : 1080}
      height={wide ? 1080 : 1920}
    />
  )
}
registerRoot(Root)
