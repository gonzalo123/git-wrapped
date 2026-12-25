import { Composition, registerRoot, getInputProps } from 'remotion'
import type { Plan } from '../schema.ts'
import { Film } from './Film.tsx'
function Studio() {
  const { p } = getInputProps() as { p: Plan }
  return (
    <>
      {[false, true].map((wide) => {
        const form = wide ? 'Landscape' : 'Vertical'
        const props = { component: Film, fps: 30, width: wide ? 1920 : 1080, height: wide ? 1080 : 1920 }
        return [
          <Composition
            {...props}
            key={form}
            id={form}
            defaultProps={{ p }}
            durationInFrames={p.frames}
          />,
          ...p.shots.map((s) => (
            <Composition
              {...props}
              key={form + s.id}
              id={form + '-' + s.id}
              durationInFrames={s.frames}
              defaultProps={{ p: { ...p, shots: [{ ...s, start: 0 }], frames: s.frames } }}
            />
          )),
        ]
      })}
    </>
  )
}
registerRoot(Studio)
