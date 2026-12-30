import { ArrowDownToLine, ScrollText } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Notice, Page, PageHeader, Segmented } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useIsMobile } from '@/hooks/use-mobile'
import { type LogLine, api, errorText } from '@/lib/api'
import { usePageControls } from '@/lib/controls'
import { cn } from '@/lib/utils'

/** As many lines as the server keeps. */
const KEEP = 5000
const POLL = 2000
/** How close to the bottom still counts as following. */
const NEAR = 40

const LEVELS = [
  { value: 'all', label: 'Everything' },
  { value: 'errors', label: 'Errors' },
] as const

const TONE: Record<string, string> = {
  critical: 'text-bad',
  error: 'text-bad',
  warning: 'text-wait',
}

/** A logger's name as the page names it: httpx logs every request Robin sends out. */
const sourceName = (source: string) =>
  source === 'httpx' ? 'requests' : source.replace(/^robin\.(routes\.)?/, '')

/**
 * What Robin logged since it started, newest at the bottom, asked for every two seconds from
 * the last line held. Following keeps the bottom in view, and scrolling up stops it.
 */
export function Logs() {
  const phone = useIsMobile()
  const controls = usePageControls('logs', { level: 'all', source: 'all' })
  const [lines, setLines] = useState<LogLine[]>([])
  const [error, setError] = useState<unknown>(null)
  const [follow, setFollow] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let last = 0
    let stopped = false
    const poll = async () => {
      if (document.hidden) return
      try {
        const fresh = await api.logs(last)
        setError(null)
        if (stopped || !fresh.length) return
        last = fresh[fresh.length - 1].id
        setLines((held) => [...held, ...fresh].slice(-KEEP))
      } catch (err) {
        setError(err)
      }
    }
    void poll()
    const timer = setInterval(() => void poll(), POLL)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [])

  const sources = [...new Set(lines.map((l) => sourceName(l.source)))].sort()
  const { level, source } = controls.values
  const shown = lines.filter(
    (l) =>
      (level === 'all' || l.level in TONE) && (source === 'all' || sourceName(l.source) === source),
  )

  useLayoutEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [follow, shown.length])

  const onScroll = () => {
    const el = box.current
    if (el) setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < NEAR)
  }

  return (
    <Page>
      <PageHeader
        title="Logs"
        icon={ScrollText}
        options={
          <Button
            variant={phone ? 'ghost' : 'outline'}
            size={phone ? 'icon' : 'default'}
            aria-label="Follow"
            aria-pressed={follow}
            onClick={() => setFollow(!follow)}
            className={cn(follow && 'border-accent text-accent')}
          >
            <ArrowDownToLine />
            {phone ? null : 'Follow'}
          </Button>
        }
      >
        <Segmented
          label="Level"
          options={[...LEVELS]}
          value={level === 'errors' ? 'errors' : 'all'}
          onChange={(next) => controls.set({ level: next })}
        />
        <Select value={source} onValueChange={(next) => controls.set({ source: next })}>
          <SelectTrigger
            aria-label="Source"
            className="shrink-0 border-line-strong bg-raised font-medium text-ink max-md:rounded-full max-md:bg-surface max-md:text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="all">All sources</SelectItem>
            {sources.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>

      {error && !lines.length ? (
        <Notice tone="bad">{errorText(error, 'Could not read logs')}</Notice>
      ) : (
        <Card className="gap-0 bg-surface py-0">
          <div
            ref={box}
            onScroll={onScroll}
            className="h-[calc(100dvh-10.25rem-var(--edge-top)-var(--edge-bottom))] min-h-64 max-md:h-[calc(100dvh-14.5rem-var(--edge-top)-var(--edge-bottom))] overflow-y-auto py-2 font-mono text-xs"
          >
            {shown.map((line) => (
              <div
                key={line.id}
                className={cn(
                  'flex flex-wrap gap-x-3 px-4 py-0.5 hover:bg-raised/50 max-md:border-b max-md:border-line max-md:py-2 md:flex-nowrap',
                  TONE[line.level] === 'text-bad' && 'bg-bad/12 hover:bg-bad/16',
                )}
              >
                <span className="shrink-0 text-ink-dim tabular-nums">
                  {new Date(line.at).toLocaleTimeString()}
                </span>
                <span
                  className={cn('shrink-0 capitalize md:w-16', TONE[line.level] ?? 'text-ink-dim')}
                >
                  {line.level}
                </span>
                <span className="shrink-0 truncate text-ink-dim md:w-24">
                  {sourceName(line.source)}
                </span>
                <span className="min-w-0 basis-full break-words whitespace-pre-wrap text-ink md:basis-auto">
                  {line.message}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </Page>
  )
}
