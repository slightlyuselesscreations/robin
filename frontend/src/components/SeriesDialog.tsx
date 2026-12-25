import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Check, Download, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'

import {
  Fact,
  Facts,
  Figure,
  MediaBar,
  MediaBody,
  MediaDialog,
  MediaFooter,
  MediaHead,
  MediaSide,
  MediaWait,
  MonitorButton,
  Part,
  SideLine,
  Summary,
} from '@/components/MediaDialog'
import { Clip } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { COMIC_STATE, STATE_LABEL, type Series, api, errorText } from '@/lib/api'
import { useAddSeries, useComicMonitor } from '@/lib/monitor'
import { calendarDay } from '@/lib/items'
import { useDialogParam } from '@/lib/params'
import { cn } from '@/lib/utils'

/**
 * A series on the Suwayomi source, `?series=<suwayomi id>`, as the source lists it in `listed`
 * or read on its own. Adding it to the library monitors it, and stopping takes it out again.
 */
export function SeriesDialog({ listed }: { listed?: Series[] }) {
  const [id, close] = useDialogParam('series')
  const seriesId = id && /^\d+$/.test(id) ? Number(id) : null
  return (
    <MediaDialog open={seriesId !== null} onClose={close}>
      {seriesId === null ? null : (
        <Body id={seriesId} listed={listed?.find((s) => s.id === seriesId)} onClose={close} />
      )}
    </MediaDialog>
  )
}

/** The series dialog for an address that opens one, away from the Comics page. */
export function AnySeriesDialog() {
  return <SeriesDialog />
}

/** The library series in Suwayomi itself. */
export function OpenInSuwayomi({ href }: { href: string }) {
  return (
    <Button variant="outline" asChild>
      <a href={href} target="_blank" rel="noreferrer">
        <ExternalLink />
        Open in Suwayomi
      </a>
    </Button>
  )
}

function Body({ id, listed, onClose }: { id: number; listed?: Series; onClose: () => void }) {
  const queryClient = useQueryClient()
  const detail = useQuery({
    queryKey: ['series', id],
    queryFn: () => api.series(id),
    initialData: listed,
    // The listing carries no description, so it is only a placeholder for the real answer.
    initialDataUpdatedAt: 0,
    retry: false,
  })
  const monitored = useQuery({ queryKey: ['comics-monitored'], queryFn: api.monitoredComics })
  const row = monitored.data?.find((r) => r.suwayomi_id === id) ?? null

  const add = useAddSeries()
  const { stop } = useComicMonitor(onClose)

  const download = useMutation({
    mutationFn: () => api.downloadSeries(id),
    onSuccess: () => toast.success('Suwayomi is downloading them'),
    onError: (error: unknown) =>
      toast.error('Could not download them', { description: errorText(error) }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['series', id] }),
  })

  const series = detail.data
  if (!series) return <MediaWait icon={BookOpen} title="Series" source="Suwayomi" query={detail} />

  const state = row ? COMIC_STATE[row.status] : series.inLibrary ? 'tracking' : null
  const chapters = series.chapters ?? []
  const missing = chapters.filter((c) => !c.downloaded).length
  return (
    <>
      <MediaBar icon={BookOpen} title={series.title} />
      <MediaBody
        side={
          <MediaSide art={series.thumbnailUrl} shape="cover" title={series.title}>
            {series.issues == null ? null : (
              <Figure value={series.issues} unit={series.issues === 1 ? 'issue' : 'issues'} />
            )}
            {row?.next?.date ? <p>Next one, {calendarDay(row.next.date)}</p> : null}
            <SideLine icon={BookOpen}>
              {series.inLibrary ? 'In the Suwayomi library' : 'On Suwayomi’s source'}
            </SideLine>
          </MediaSide>
        }
      >
        <MediaHead
          title={series.title}
          meta={[
            series.status &&
              series.status !== 'UNKNOWN' &&
              series.status.charAt(0) + series.status.slice(1).toLowerCase(),
            series.inLibrary && missing > 0 && `${missing} to download`,
          ]}
        />
        {series.description ? <Summary>{series.description}</Summary> : null}
        <Facts>
          <Fact label="Writer" value={series.author ? [series.author] : null} />
          <Fact label="Artist" value={series.artist ? [series.artist] : null} />
          <Fact label="Genre" value={series.genre} />
        </Facts>
        {chapters.length ? (
          <Part
            title="Issues"
            count={chapters.length}
            action={
              series.inLibrary && missing > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => download.mutate()}
                  disabled={download.isPending}
                  className="max-md:h-11"
                >
                  {download.isPending ? <Spinner /> : <Download />}
                  Download {missing}
                </Button>
              ) : null
            }
          >
            <ul className="divide-y divide-line rounded-card border border-line text-sm">
              {chapters.map((chapter) => (
                <li key={chapter.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
                  <Clip className="flex-1 text-ink">{chapter.name}</Clip>
                  {series.inLibrary ? (
                    <span
                      className={cn(
                        'flex shrink-0 items-center gap-1.5',
                        chapter.downloaded ? 'text-good' : 'text-accent',
                      )}
                    >
                      {chapter.downloaded ? (
                        <Check className="size-3.5" />
                      ) : (
                        <Download className="size-3.5" />
                      )}
                      {chapter.downloaded ? 'Downloaded' : 'To download'}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Part>
        ) : null}
      </MediaBody>

      <MediaFooter
        status={
          state ? { state, text: STATE_LABEL[state], origin: row ? row.origin : undefined } : null
        }
      >
        {series.inLibrary ? <OpenInSuwayomi href={series.url} /> : null}
        <MonitorButton
          monitored={series.inLibrary || row !== null}
          pending={add.isPending || stop.isPending}
          onMonitor={() => add.mutate(id)}
          onStop={row ? () => stop.mutate(row) : undefined}
        />
      </MediaFooter>
    </>
  )
}
