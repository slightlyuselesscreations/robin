import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'

import { BREAST, type Motion, type Pose, REST, body, movesOf } from '@/lib/mark'
import { cn } from '@/lib/utils'

export type MarkHandle = { play: (motion: Motion) => void }

/**
 * The logo, able to move. In the plumage of the theme, or `mono` in the current colour, as it
 * stands in wherever data is missing. `motion` plays from the start, and again when it changes;
 * `ref` plays one on cue. Given the `theme`, it turns away and back in new plumage when that
 * changes. Under reduced motion it stays the finished robin, `onEnd` still called.
 */
export function Mark({
  motion,
  mono = false,
  theme,
  onEnd,
  className,
  ref,
}: {
  motion?: Motion
  mono?: boolean
  theme?: string
  onEnd?: () => void
  className?: string
  ref?: React.Ref<MarkHandle>
}) {
  const group = useRef<SVGGElement>(null)
  const frame = useRef(0)
  const pose = useRef(REST)
  const ended = useRef(onEnd)
  const worn = useRef(theme)
  useLayoutEffect(() => {
    ended.current = onEnd
  }, [onEnd])

  const play = useCallback((motion: Motion) => {
    cancelAnimationFrame(frame.current)
    const draw = (next: Partial<Pose>) => {
      const g = group.current
      if (!g) return
      const p = { ...REST, ...next }
      pose.current = p
      const [bodyPath, breastPath] = g.children
      bodyPath.setAttribute('d', body(p))
      breastPath.setAttribute(
        'transform',
        `translate(202 220) scale(${p.breast}) translate(-202 -220)`,
      )
      g.setAttribute(
        'transform',
        `translate(114 ${220 + p.y}) scale(${1 + p.squash} ${1 - p.squash}) translate(-114 -220)`,
      )
      g.setAttribute('opacity', String(p.opacity))
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw(REST)
      ended.current?.()
      return
    }
    const { ms, loop, at } = movesOf(motion)
    const from = pose.current
    let start: number | undefined
    const tick = (now: number) => {
      start ??= now
      const p = Math.max(0, now - start) / ms
      if (!loop && p >= 1) {
        draw(REST)
        ended.current?.()
        return
      }
      draw(at(p % 1, from))
      frame.current = requestAnimationFrame(tick)
    }
    // The first pose goes in before the paint, so a reveal never flashes the finished robin.
    draw(at(0, from))
    frame.current = requestAnimationFrame(tick)
  }, [])

  useLayoutEffect(() => {
    if (motion) play(motion)
  }, [motion, play])
  useLayoutEffect(() => {
    if (worn.current !== theme) play('species')
    worn.current = theme
  }, [theme, play])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  useImperativeHandle(ref, () => ({ play }), [play])

  return (
    <svg
      viewBox="21 27.57 200.85 200.85"
      aria-hidden
      className={cn('overflow-visible', theme && 'mark-turn', className)}
    >
      <g ref={group}>
        <path
          fillRule="evenodd"
          d={body(REST)}
          className={mono ? 'fill-current' : 'fill-(--plumage)'}
        />
        <path d={BREAST} className={mono ? 'fill-current' : 'fill-(--breast)'} />
      </g>
    </svg>
  )
}
