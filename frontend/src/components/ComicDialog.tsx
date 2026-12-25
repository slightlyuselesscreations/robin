import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { BookOpen, Check, LibraryBig, TriangleAlert } from 'lucide-react'

import {
  CountdownButton,
  Fact,
  Facts,
  FavouriteFact,
  ImageWindow,
  MediaBar,
  MediaBody,
  MediaDialog,
  MediaFooter,
  MediaHead,
  MediaSide,
  MonitorButton,
  OutLink,
  Part,
  SideLine,
  Summary,
  Until,
} from '@/components/MediaDialog'
import { Artwork, FlightNotice } from '@/components/MediaCard'
import { OpenInSuwayomi } from '@/components/SeriesDialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Clip } from '@/components/Page'
import {
  COMIC_STATE,
  STATE_LABEL,
  type Comic,
  type ComicDetail,
  type MonitoredComic,
  api,
  errorText,
} from '@/lib/api'
import { useSettings } from '@/lib/categories'
import {
  asComic,
  calendarDay,
  comicMonitorOf,
  comicTag,
  fromMetron,
  metronIssue,
} from '@/lib/items'
import { useComic, useComicMonitor } from '@/lib/monitor'
import { useDialogParam } from '@/lib/params'
import { ahead } from '@/lib/utils'

/**
 * Any issue, `?comic=<issue id>`, away from the Comics page, which opens the issues it lists
 * itself: the one a series was monitored from, or any other read from Metron.
 */
export function AnyComicDialog() {
  const [id, close] = useDialogParam('comic')
  const comics = useQuery({ queryKey: ['comics-monitored'], queryFn: api.monitoredComics })
  const row = comics.data?.find((c) => c.issue_id === id) ?? null
  const fetched = useComic(comics.isSuccess && !row ? id : null)
  const comic = row ? asComic(row) : (fetched.data ?? null)
  return (
    <ComicDialog
      comic={comic}
      week={comic?.date ?? undefined}
      monitor={comic ? comicMonitorOf(comics.data, comic) : null}
      onClose={close}
    />
  )
}

// The roles worth a line, in this order. Metron also lists editors.
const ROLES = ['Writer', 'Artist', 'Penciller', 'Inker', 'Colorist', 'Cover Artist', 'Letterer']

/**
 * One issue. The listing gives the title and the cover at once.
 * The rest is read from Metron when it is opened, and kept until Metron edits the issue. A
 * series monitored from LOCG has nothing more to read.
 */
export function ComicDialog({
  comic,
  week,
  monitor,
  onClose,
}: {
  comic: Comic | null
  /** The week the issue shipped. A monitored series does not keep it. */
  week?: string
  monitor: MonitoredComic | null
  onClose: () => void
}) {
  return (
    <MediaDialog open={comic !== null} onClose={onClose}>
      {comic === null ? null : (
        <Body comic={comic} week={week} monitor={monitor} onClose={onClose} />
      )}
    </MediaDialog>
  )
}

function Body({
  comic,
  week,
  monitor,
  onClose,
}: {
  comic: Comic
  week?: string
  monitor: MonitoredComic | null
  onClose: () => void
}) {
  const settings = useSettings()
  const suwayomi = settings.data?.suwayomi_url
  const out = week ?? comic.date ?? undefined

  const readable = metronIssue(comic)
  const detail = useQuery({
    queryKey: ['comic', comic.id, comic.modified ?? null],
    queryFn: () => api.comicDetail(comic),
    enabled: readable,
    initialData: comic.detail ?? undefined,
    // The backend keeps the issue page, so this tab need not ask again either.
    staleTime: Infinity,
    retry: false,
  })

  // The run on the Suwayomi source, for an issue whose series is not in the library.
  const run = runOf(comic, detail.data)
  const onSource = useQuery({
    queryKey: ['on-suwayomi', run.series, run.year],
    queryFn: () => api.onSuwayomi(run.series, run.year ?? 0),
    enabled: Boolean(settings.data?.suwayomi_ready) && !monitor?.suwayomi_id && run.year !== null,
    staleTime: 60 * 60_000,
    retry: false,
  })
  const suwayomiHref =
    suwayomi && monitor?.suwayomi_id
      ? `${suwayomi}/manga/${monitor.suwayomi_id}`
      : (onSource.data?.url ?? null)

  const { start, stop } = useComicMonitor(onClose)
  const [zoomed, setZoomed] = useState<number | null>(null)

  const data = detail.data
  const cover = comic.cover
  const busy = start.isPending || stop.isPending

  return (
    <>
      <MediaBar icon={BookOpen} title={comic.title} />
      <MediaBody
        side={
          <MediaSide
            art={cover}
            shape="cover"
            title={comic.title}
            links={
              <>
                <OutLink href={comic.url}>
                  {fromMetron(comic) ? 'Metron' : 'League of Comic Geeks'}
                </OutLink>
                {comic.series_url ? <OutLink href={comic.series_url}>Series</OutLink> : null}
              </>
            }
          >
            <Until date={out ?? null} />
            {comic.number === '1' ? <SideLine icon={BookOpen}>First issue</SideLine> : null}
            {monitor?.suwayomi_id ? (
              <SideLine icon={Check} className="font-medium text-good">
                In Suwayomi
              </SideLine>
            ) : null}
          </MediaSide>
        }
      >
        <MediaHead title={comic.title} meta={[data?.name, comic.publisher]} />
        {data?.synopsis ? <Summary>{data.synopsis}</Summary> : null}
        {!readable ? null : data ? (
          <Facts>
            {ROLES.map((role) => (
              <FavouriteFact
                key={role}
                label={role}
                category="comics"
                kind="person"
                refs={data.people?.[role]}
              />
            ))}
            <FavouriteFact
              label="Series"
              category="comics"
              kind="series"
              refs={
                comic.series_id
                  ? [{ id: comic.series_id, name: data.series ?? seriesOf(comic.title) }]
                  : null
              }
            />
            <FavouriteFact
              label="Publisher"
              category="comics"
              kind="publisher"
              refs={
                comic.publisher_id
                  ? [{ id: comic.publisher_id, name: comic.publisher }]
                  : data.publisher
                    ? [data.publisher]
                    : null
              }
            />
            <Fact label="Imprint" value={data.imprint ? [data.imprint] : null} />
            <Fact label="Story arc" value={data.story_arcs} />
            <Fact label="First appearance" value={data.first_appearances} />
            <FavouriteFact
              label="Characters"
              category="comics"
              kind="character"
              refs={data.characters}
            />
            <Fact label="Teams" value={data.teams} />
            <FavouriteFact
              label="Universe"
              category="comics"
              kind="universe"
              refs={data.universes}
            />
          </Facts>
        ) : detail.isError ? (
          <p className="flex items-center gap-1.5 text-sm text-bad">
            <TriangleAlert className="size-4" />
            {errorText(detail.error, 'Could not read the issue')}
          </p>
        ) : (
          <FlightNotice>Loading Metron data, please keep flying</FlightNotice>
        )}

        {data?.variants.length ? (
          <Part title="Variant covers" count={data.variants.length}>
            <div className="grid grid-cols-3 gap-x-3 gap-y-4 md:grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]">
              {data.variants.map((variant, i) => (
                <button
                  key={variant.image}
                  type="button"
                  aria-label={`Enlarge ${variant.name || 'variant cover'}`}
                  onClick={() => setZoomed(i)}
                  className="group min-w-0 cursor-zoom-in text-left"
                >
                  <Artwork image={variant.image} shape="cover" />
                  <Clip className="mt-1.5 text-xs text-ink-dim">{variant.name}</Clip>
                </button>
              ))}
            </div>
          </Part>
        ) : null}
      </MediaBody>

      <ImageWindow
        name={`${comic.title} variant cover`}
        images={(data?.variants ?? []).map((v) => ({ src: v.image, name: v.name }))}
        at={zoomed}
        onAt={setZoomed}
      />

      <MediaFooter
        status={
          monitor
            ? {
                state: COMIC_STATE[monitor.status],
                origin: monitor.origin,
                text:
                  COMIC_STATE[monitor.status] === 'waiting' && ahead(out ?? null)
                    ? `Waiting for ${calendarDay(out ?? null)}`
                    : STATE_LABEL[COMIC_STATE[monitor.status]],
              }
            : null
        }
      >
        <CountdownButton
          target={{
            category: 'comics',
            target: `comic=${comic.id}`,
            title: comic.title,
            image: comic.cover,
            tag: comicTag(comic),
            date: out ?? null,
          }}
        />
        {settings.data?.suwayomi_ready && !monitor?.suwayomi && out ? (
          <Button
            variant="outline"
            onClick={() => start.mutate({ comic, week: out, suwayomi: true })}
            disabled={busy}
          >
            {start.isPending ? <Spinner /> : <LibraryBig />}
            Add to Suwayomi
          </Button>
        ) : null}
        {suwayomiHref ? <OpenInSuwayomi href={suwayomiHref} /> : null}
        <MonitorButton
          monitored={monitor !== null}
          pending={busy}
          disabled={!monitor && !out}
          onMonitor={() => out && start.mutate({ comic, week: out })}
          onStop={() => monitor && stop.mutate(monitor)}
        />
      </MediaFooter>
    </>
  )
}

/** The series an issue is of and the year its run began, as its listing or its details name them. */
function runOf(comic: Comic, detail?: ComicDetail): { series: string; year: number | null } {
  return {
    series: comic.series ?? detail?.series ?? seriesOf(comic.title),
    year: comic.year ?? detail?.year ?? null,
  }
}

/** "Midnight X-Men #3" is of the series "Midnight X-Men". */
function seriesOf(title: string): string {
  return title.replace(/\s*#\S+$/, '')
}
