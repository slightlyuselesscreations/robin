import { BREAST, REST, body } from '@/lib/mark'
import { cn } from '@/lib/utils'

const TILE = body({ ...REST, turn: 0, eye: 0 })

/**
 * The loading mark: the logo as a plain day, its corner filling. No head at this size, `Loading`
 * has that. Drawn in the current text colour so it reads inside a filled button as well as on
 * the page. The motion lives in `index.css`.
 */
function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <svg
      role="status"
      aria-label="Loading"
      viewBox="21 27.57 200.85 200.85"
      fill="currentColor"
      className={cn('day-loader size-4 shrink-0 overflow-visible', className)}
      {...props}
    >
      <g>
        <path d={TILE} />
        <path className="day-fill" d={BREAST} />
      </g>
    </svg>
  )
}

export { Spinner }
