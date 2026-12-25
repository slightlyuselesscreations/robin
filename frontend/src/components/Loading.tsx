import { Mark } from '@/components/Mark'
import { cn } from '@/lib/utils'

/**
 * A page on its way: a day fills, looks out as the robin, and goes on to the next. `arriving`
 * ends it as the robin, with `onEnd` once there; `useWait` says when.
 */
export function Loading({
  arriving = false,
  onEnd,
  className,
}: {
  arriving?: boolean
  onEnd?: () => void
  className?: string
}) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn('flex h-64 items-center justify-center', className)}
    >
      <Mark
        motion={arriving ? 'arrive' : 'load'}
        onEnd={onEnd}
        className="size-16 motion-reduce:animate-pulse"
      />
    </div>
  )
}
