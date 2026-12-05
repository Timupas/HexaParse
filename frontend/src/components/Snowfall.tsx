import type { CSSProperties } from 'react'

const FLAKES = Array.from({ length: 28 }, (_, index) => ({
  left: `${(index * 37 + 7) % 100}%`,
  size: `${2 + (index * 7) % 3}px`,
  duration: `${30 + (index * 11) % 13}s`,
  delay: `-${(index * 13) % 39}s`,
  drift: `${(index * 17) % 37 - 18}px`,
}))

type FlakeStyle = CSSProperties & {
  '--snow-left': string
  '--snow-size': string
  '--snow-duration': string
  '--snow-delay': string
  '--snow-drift': string
}

export function Snowfall({ count }: { count: number }) {
  return (
    <div className="snowfall" aria-hidden="true">
      {FLAKES.slice(0, count).map((flake) => (
        <span
          key={flake.left}
          className="snowflake"
          style={{
            '--snow-left': flake.left,
            '--snow-size': flake.size,
            '--snow-duration': flake.duration,
            '--snow-delay': flake.delay,
            '--snow-drift': flake.drift,
          } as FlakeStyle}
        />
      ))}
    </div>
  )
}
