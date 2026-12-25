import React from 'react'
import { random } from 'remotion'
import type { Plan, Shot } from '../schema.ts'
const mono = '"IBM Plex Mono",monospace'
export const short = (x: string, n = 22) => (x.length > n ? x.slice(0, n - 1) + '…' : x)
function coverTitle(name: string) {
  if (name.length <= 15) return [name]
  const breaks = Array.from(name.matchAll(/[-_.]/g), (match) => match.index + 1)
    .filter((pos) => pos <= 16 && name.length - pos <= 16)
    .sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))
  const cut = breaks[0] ?? Math.min(15, Math.ceil(name.length / 2))
  return [name.slice(0, cut), short(name.slice(cut), 16)]
}
export function Art({
  p,
  s,
  f,
  fg,
  bg,
  a,
}: {
  p: Plan
  s: Shot
  f: number
  fg: string
  bg: string
  a: string
}) {
  const { rows: r, type } = s
  const t = (delay = 0, duration = 30) => Math.min(1, Math.max(0, (f - delay) / duration))
  const ease = (delay = 0, duration = 30) => 1 - (1 - t(delay, duration)) ** 3
  const es = p.language === 'es',
    first = r[0],
    last = r.at(-1)!
  const label = (x: number, y: number, text: string, size = 36, color = fg) => (
    <text x={x} y={y} fontFamily={mono} fontSize={size} textAnchor="middle" fill={color}>
      {text}
    </text>
  )
  const square = (x: number, y: number, size: number, color = a) => (
    <rect x={x - size / 2} y={y - size / 2} width={size} height={size} fill={color} />
  )
  const polar = (i: number, rad: number) => [
    420 + rad * Math.sin((i * Math.PI) / 12),
    320 - rad * Math.cos((i * Math.PI) / 12),
  ]
  function orbit() {
    return (
      <>
        {Array.from({ length: 7 }, (_, i) => (
          <g
            key={i}
            transform={
              'translate(420 320) rotate(' +
              ((i - 3) * 9 + random(p.seed + s.id) * 40 + f * 0.17) +
              ') scale(' +
              ease(i * 3) +
              ')'
            }
          >
            <rect
              x={-211 + i * 27}
              y={-211 + i * 27}
              width={422 - i * 54}
              height={422 - i * 54}
              stroke={i % 2 ? a : fg}
              fill="none"
              strokeWidth={14}
            />
          </g>
        ))}
      </>
    )
  }
  function graphic(): React.ReactNode {
    switch (type) {
      case 'calendar': {
        const peak = [...r].sort((a, b) => b.value - a.value)[0],
          counts = new Map(r.map((x) => [x.label, x.value]))
        const start = Date.UTC(p.year, 0, 1),
          length = (Date.UTC(p.year + 1, 0, 1) - start) / 86400000
        const offset = (new Date(start).getUTCDay() + 6) % 7
        const k = (Date.parse(peak.label) - start) / 86400000 + offset
        const x = (i: number) => 24 + (Math.floor(i / 7) % 18) * 46,
          y = (i: number) => 20 + Math.floor(i / 126) * 181 + (i % 7) * 23
        return (
          <>
            {Array.from({ length }, (_, i) => {
              const j = i + offset,
                d = counts.get(new Date(start + i * 86400000).toISOString().slice(0, 10)) ?? 0
              return (
                <g key={i} opacity={d ? 0.45 + (0.55 * d) / peak.value : 0.14}>
                  {square(x(j), y(j), 20 * ease(3 + Math.floor(j / 7) * 1.3, 12), d ? a : fg)}
                </g>
              )
            })}
            <g opacity={t(82, 12)}>
              <path d={`M${x(k)} ${y(k)}H835V570H430`} stroke={fg} strokeWidth={4} fill="none" />
              {square(x(k), y(k), 27 + 17 * t(80), fg)}
              {label(420, 620, peak.label + '  × ' + peak.value, 42)}
            </g>
          </>
        )
      }
      case 'streak': {
        const step = Math.min(68, 740 / (Math.min(12, r.length) - 1))
        const point = (i: number) => [
          48 + (Math.floor(i / 12) % 2 ? 11 - (i % 12) : i % 12) * step,
          180 + Math.floor(i / 12) * 105,
        ]
        return (
          <>
            {r.slice(0, 48).map((_, i) => {
              const [x, y] = point(i),
                [u, v] = point(i ? i - 1 : 0),
                q = t(10 + (i * 80) / Math.min(48, r.length), 9)
              return (
                <g key={i}>
                  <line
                    x1={u}
                    y1={v}
                    x2={u + (x - u) * q}
                    y2={v + (y - v) * q}
                    stroke={fg}
                    strokeWidth={9}
                  />
                  {square(x, y, 42 * q)}
                </g>
              )
            })}
            {label(210, 90, first.label)}
            {label(610, 570, (r.length > 48 ? '… ' : '') + last.label)}
          </>
        )
      }
      case 'clock': {
        const max = Math.max(...r.map((x) => x.value))
        return (
          <>
            {r.map((x, i) => {
              const [u, v] = polar(i, 286),
                h = ((168 * x.value) / max) * ease(i * 2)
              return (
                <g key={i}>
                  <rect
                    x={403}
                    y={320 - 92 - h}
                    width={34}
                    height={h}
                    fill={a}
                    transform={'rotate(' + 15 * i + ' 420 320)'}
                  />
                  {i % 3 === 0 && label(u, v, x.label, 33)}
                </g>
              )
            })}
            <circle cx={420} cy={320} r={66} fill={fg} />
            <path
              d="M420 320V270"
              stroke={bg}
              strokeWidth={11}
              transform={'rotate(' + ease(0, 85) * (360 + Number(s.hero.slice(0, 2)) * 15) + ' 420 320)'}
            />
          </>
        )
      }
      case 'repo-race': {
        const max = Math.max(...r.map((x) => x.value))
        return r.map((x, i) => (
          <g key={i} transform={'translate(0 ' + (25 + i * 51) + ')'}>
            {label(36, 12, x.label.slice(5), 31)}
            <rect
              x={92}
              y={-18}
              width={((310 * x.value) / max) * ease(i * 10, 20)}
              height={36}
              fill={a}
            />
            <g opacity={t(i * 10, 12)}>
              {label(463, 12, x.value ? String(x.value) : '–', 32)}
              <text x={522} y={12} fontSize={30} fill={fg}>
                {short(x.detail || '—', 15)}
              </text>
            </g>
          </g>
        ))
      }
      case 'big-number': {
        const count = Number(s.hero)
        if (
          Number.isInteger(count) &&
          count > 0 &&
          count <= 25 &&
          [
            'created',
            'projects',
            'prs',
            'issues',
            'language',
            'reviews',
            'singleWeekend',
            'exceptional',
          ].includes(s.id)
        ) {
          const cols = Math.ceil(Math.sqrt(count * 1.35)),
            height = Math.ceil(count / cols),
            size = Math.min(740 / cols, 560 / height)
          return Array.from({ length: count }, (_, i) => (
            <g
              key={i}
              transform={`translate(${420 + ((i % cols) - (cols - 1) / 2) * size} ${325 + (Math.floor(i / cols) - (height - 1) / 2) * size}) scale(${(size / 120) * ease(i * 2.7, 18)}) rotate(${Math.sin(i + f / 24) * 6})`}
            >
              {['created', 'projects'].includes(s.id) ? (
                <path d="M-50 -40H-9L0 -29H50V40H-50Z" fill={i % 2 ? fg : a} />
              ) : s.id === 'issues' ? (
                <>
                  <circle r={43} fill="none" stroke={a} strokeWidth={10} />
                  <circle r={14} fill={fg} />
                </>
              ) : s.id === 'prs' ? (
                <path
                  d="M-26 40V-40M26 40V15Q26 -8 -26 -8"
                  fill="none"
                  stroke={i % 2 ? fg : a}
                  strokeWidth={15}
                />
              ) : (
                square(0, 0, 85, i % 3 === 0 ? fg : a)
              )}
            </g>
          ))
        }
        return orbit()
      }
      case 'comeback':
        return (
          <>
            {[0, 1].map((i) => (
              <g key={i} opacity={t(i * 65, 14)}>
                {square(84 + 672 * i, 300, 75)}
                {label(145 + 550 * i, 450, r[i].label)}
              </g>
            ))}
            <path
              d={'M110 300H' + (110 + 615 * t(16, 54))}
              stroke={fg}
              strokeWidth={12}
              strokeDasharray="15 18"
            />
            <g transform={'translate(420 290) rotate(' + (-12 + 360 * ease(45, 50)) + ')'}>
              <rect x={-83} y={-100} width={166} height={184} fill={bg} />
              {[-1, 1].map((x) => (
                <rect key={x} x={x * 32 - 19} y={-68} width={38} height={136} fill={fg} />
              ))}
            </g>
          </>
        )
      case 'fix-burst': {
        const count = Math.min(48, r.length)
        return (
          <>
            {r.slice(0, count).map((_, i) => (
              <g
                key={i}
                transform={`translate(${60 + 103 * (i % 8)} ${90 + 69 * Math.floor(i / 8)}) scale(${ease((i * 78) / count, 10)})`}
              >
                <path d="M-39 0H39M0 -28V28" stroke={i % 3 === 0 ? fg : a} strokeWidth={18} />
              </g>
            ))}
            {label(420, 528, first.label + ' → ' + last.label, 32)}
            {label(
              420,
              602,
              (r.length > 48 ? '…  ' : '') + Math.floor((last.value - first.value) / 60000) + ' min',
              48,
            )}
          </>
        )
      }
      case 'repeated-subject':
        return (
          <>
            {r.slice(0, 3).map((x, i) => (
              <g
                key={i}
                transform={`translate(${158 + i * 262} ${315 + 200 * (1 - ease(i * 17, 25))}) rotate(${(i - 1) * 8}) scale(${0.82 * ease(i * 17, 20)})`}
              >
                <rect
                  x={-157}
                  y={-216}
                  width={314}
                  height={432}
                  fill={i === 1 ? a : fg}
                  stroke={bg}
                  strokeWidth={6}
                />
                {coverTitle(x.label).map((part, line, lines) => (
                  <g key={line}>
                    {label(0, lines.length === 1 ? -153 : -175 + line * 31, part, 28, bg)}
                  </g>
                ))}
                {Array.from({ length: 6 }, (_, j) => (
                  <g key={j} transform={'rotate(' + (j * 19 + f * 0.23) + ')'}>
                    <rect
                      x={-90 + j * 9}
                      y={-90 + j * 9}
                      width={180 - 18 * j}
                      height={180 - 18 * j}
                      stroke={bg}
                      fill="none"
                      strokeWidth={6}
                    />
                  </g>
                ))}
                <g
                  opacity={t(72 + i * 14, 5)}
                  transform={'rotate(-8) scale(' + (1 + 0.5 * (1 - t(72 + i * 14, 7))) + ')'}
                >
                  <rect x={-110} y={120} width={220} height={68} fill={bg} />
                  {label(0, 166, x.detail!, 40, fg)}
                </g>
              </g>
            ))}
            {r.length > 3 && label(420, 630, '+ ' + (r.length - 3))}
          </>
        )
      case 'collaboration':
        return (
          <>
            {r.slice(0, 6).map((x, i) => {
              const y = 325 + (i - (Math.min(6, r.length) - 1) / 2) * 95
              return (
                <g key={i}>
                  <path
                    d={`M120 325Q360 325 430 ${y}`}
                    pathLength={1}
                    strokeDasharray={1}
                    strokeDashoffset={1 - ease(i * 10, 38)}
                    stroke={a}
                    fill="none"
                    strokeWidth={15}
                  />
                  <g opacity={t(30 + i * 10, 12)}>
                    {square(430, y, 49)}
                    {label(646, y + 12, short(x.label, 15), 31)}
                  </g>
                </g>
              )
            })}
            {square(115, 325, 120, fg)}
            {label(115, 336, es ? 'TÚ' : 'YOU', 35, bg)}
          </>
        )
      case 'award':
        return (
          <g transform={'translate(420 330) scale(' + ease(4, 26) + ')'}>
            <path
              d="M-100 100L-212 300L-104 270L-55 320L0 160L80 320L125 260L213 290L111 100"
              fill={fg}
            />
            {Array.from({ length: 16 }, (_, i) => (
              <rect
                key={i}
                x={-166}
                y={-166}
                width={332}
                height={332}
                transform={'rotate(' + ((i * 360) / 16 + f * 0.32) + ')'}
                fill={a}
              />
            ))}
            <circle r={157} fill={bg} />
            <path d="M-80 0L-23 60L90 -70" stroke={fg} fill="none" strokeWidth={40} />
          </g>
        )
      case 'recap':
        return (
          <>
            {r.map((x, i) => (
              <g key={i} transform={'translate(0 ' + (i * 188 + 166) + ')'} opacity={t(15 + i * 10, 12)}>
                <path d="M20 50H816" stroke={fg} strokeWidth={4} />
                {label(206, -10, x.label, 44)}
                {label(650, -10, String(x.value), 85, a)}
              </g>
            ))}
            {label(420, 540, p.period, 48)}
          </>
        )
      default:
        return orbit()
    }
  }
  return (
    <svg viewBox="0 0 840 650" style={{ width: '100%', overflow: 'visible' }}>
      {graphic()}
    </svg>
  )
}
