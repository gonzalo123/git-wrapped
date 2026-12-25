import { Art, short } from './Art.tsx'
import React, { useEffect, useState } from 'react'
import {
  AbsoluteFill,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  delayRender,
  continueRender,
  staticFile,
  Html5Audio,
} from 'remotion'
import '@fontsource/archivo-black/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import type { Plan, Shot } from '../schema.ts'
const ink = '#141323',
  paper = '#FFF3D9',
  lime = '#C0FA45',
  blue = '#352DDE',
  coral = '#FF725C'
const palettes = [
  [ink, paper, lime],
  [lime, ink, blue],
  [blue, paper, lime],
  [paper, ink, blue],
  [coral, ink, '#251A73'],
]
const mono = '"IBM Plex Mono",monospace',
  heavy = '"Archivo Black",sans-serif'
export const ramp = (f: number, a: number, b: number) =>
  interpolate(f, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
function Fit({
  text,
  w,
  size,
  min = 42,
  style,
}: {
  text: string
  w: number
  size: number
  min?: number
  style?: React.CSSProperties
}) {
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = '100px ' + heavy
  const px = Math.max(min, Math.min(size, (98 * w) / Math.max(1, ctx.measureText(text).width)))
  return (
    <div
      style={{
        fontSize: px,
        width: w,
        lineHeight: 1.04,
        overflowWrap: 'anywhere',
        letterSpacing: '-.045em',
        ...style,
      }}
    >
      {text}
    </div>
  )
}
function Page({ p, s, i }: { p: Plan; s: Shot; i: number }) {
  const f = useCurrentFrame(),
    { width: w, height: h, fps } = useVideoConfig(),
    v = h > w,
    es = p.language === 'es'
  const [bg, fg, accent] = palettes[i === 0 ? 0 : s.type === 'recap' ? 2 : 1 + ((i - 1) % 4)]
  const t = ramp(f, 0, 12),
    pop = spring({ frame: f - 8, fps, config: { damping: 14, stiffness: 116 } }),
    enter = 1 - (1 - t) ** 3
  const W = w - 176
  const swap = !v && i % 3 === 0 && s.type !== 'recap'
  const opening = s.type === 'opening',
    recap = s.type === 'recap',
    big = s.type === 'big-number',
    left = v ? W : 835
  const transform = s.transition === 'slide' ? 'translateX(' + (1 - enter) * 100 + '%)' : ''
  const clipPath =
    s.transition === 'iris'
      ? 'circle(' + enter * 76 + '% at 50% 50%)'
      : s.transition === 'stamp'
        ? 'inset(' + 50 * (1 - enter) + '%)'
        : ''
  const tag = {
    fontFamily: mono,
    fontSize: 30,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    letterSpacing: 1,
  }
  return (
    <AbsoluteFill
      style={{
        background: bg,
        color: fg,
        padding: v ? '135px 88px 175px' : '70px 88px',
        fontFamily: heavy,
        transform: i ? transform : '',
        clipPath: i ? clipPath : '',
      }}
    >
      <div style={tag}>
        <span>
          <b style={{ color: accent }}>■ ■ </b>GIT WRAPPED
        </span>
        <span>
          {p.synthetic ? (es ? 'DEMO SINTÉTICA' : 'SYNTHETIC DEMO') : p.year} /{' '}
          {String(i + 1).padStart(2, '0')}
        </span>
      </div>
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {opening ? (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(13,1fr)',
                gap: 10,
                width: v ? W : 700,
                transform: 'rotate(-7deg)',
                marginLeft: v ? 0 : W - 760,
              }}
            >
              {Array.from({ length: 52 }, (_, j) => (
                <div
                  key={j}
                  style={{
                    aspectRatio: '1',
                    background: j % 7 === 0 ? coral : accent,
                    transform: 'scale(' + (j ? ramp(f, j * 0.55, j * 0.55 + 8) : 1) + ')',
                  }}
                />
              ))}
            </div>
            <Fit
              text={String(p.year).slice(0, Math.floor(ramp(f, 6, 26) * 4)) + '▮'}
              w={W}
              size={v ? 320 : 323}
              style={{ marginTop: v ? 100 : -100, color: fg }}
            />
            <Fit
              text={'@' + p.login}
              size={120}
              min={36}
              w={W}
              style={{
                color: accent,
                transform: 'scaleY(' + ramp(f, 27, 37) + ')',
                transformOrigin: 'left bottom',
              }}
            />
          </>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                flexDirection: v ? 'column' : swap ? 'row-reverse' : 'row',
                alignItems: 'center',
                gap: v ? 42 : 90,
              }}
            >
              <div style={{ width: left }}>
                <Fit text={short(s.title, 40)} w={left} size={v ? 91 : 80} />
                <div
                  style={{
                    transform: 'scale(' + pop + ')',
                    transformOrigin: 'left center',
                    margin: '30px 0',
                  }}
                >
                  <Fit
                    text={short(s.hero, 32)}
                    w={left}
                    size={big ? (v ? 392 : 328) : recap ? 285 : 190}
                    style={{ color: accent }}
                  />
                </div>
                <Fit
                  text={short(s.unit, 58)}
                  w={left}
                  size={v ? 80 : 69}
                  style={{ opacity: ramp(f, 21, 32) }}
                />
              </div>
              <div style={{ width: v ? (big ? 580 : 830) : 800 }}>
                <Art {...{ s, p, fg, bg, a: accent, f: f - 7 }} />
              </div>
            </div>
          </>
        )}
      </div>
      <Fit
        text={s.punchline}
        size={v ? 65 : 59}
        w={W}
        style={{
          opacity: ramp(f, s.frames * 0.48, s.frames * 0.48 + 10),
          transform: 'translateY(' + 20 * (1 - ramp(f, s.frames * 0.48, s.frames * 0.48 + 10)) + 'px)',
        }}
      />
      <div style={{ ...tag, borderTop: '3px solid', marginTop: 44, paddingTop: 22 }}>
        <span>{p.partial ? (es ? 'MUESTRA PARCIAL' : 'PARTIAL SAMPLE') : p.year}</span>
        <div style={{ width: W * 0.48, height: 20, background: fg }}>
          <div
            style={{ width: (100 * (s.start + f)) / p.frames + '%', height: '100%', background: accent }}
          />
        </div>
      </div>
    </AbsoluteFill>
  )
}
export function Film({ p }: { p: Plan }) {
  const [handle] = useState(() => delayRender('Local fonts')),
    [ready, set] = useState(false)
  useEffect(() => {
    Promise.all([
      document.fonts.load('100px "Archivo Black"'),
      document.fonts.load('500 30px "IBM Plex Mono"'),
    ]).then(() => {
      set(true)
      continueRender(handle)
    })
  }, [handle])
  return (
    <AbsoluteFill style={{ background: ink }}>
      {ready &&
        p.shots.map((s, i) => (
          <Sequence key={s.id} from={s.start} durationInFrames={s.frames}>
            <Page {...{ p, s, i }} />
          </Sequence>
        ))}
      {p.audio && (
        <Html5Audio
          src={staticFile(p.audio)}
          volume={(f) => Math.min(ramp(f, 0, 24), 1 - ramp(f, p.frames - 45, p.frames - 1)) * 0.7}
        />
      )}
    </AbsoluteFill>
  )
}
