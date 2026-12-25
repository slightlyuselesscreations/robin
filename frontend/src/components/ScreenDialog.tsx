import { useQuery } from '@tanstack/react-query'
import { Check, Clapperboard, Clock, Eye, Film, Tv } from 'lucide-react'

import {
  CountdownButton,
  Fact,
  Facts,
  FavouriteFact,
  MediaBar,
  MediaBody,
  MediaDialog,
  MediaFooter,
  MediaHead,
  MediaSide,
  MediaWait,
  MonitorButton,
  OutLink,
  Part,
  SideLine,
  Summary,
  Until,
} from '@/components/MediaDialog'
import { Clip } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import {
  REMINDER_STATE,
  type Reminder,
  STATE_LABEL,
  type ScreenDetail,
  type ScreenKind,
  LIBRARY_NAME,
  api,
} from '@/lib/api'
import { LIBRARY_CLASS, useArrAdd } from '@/lib/arr'
import { calendarDay } from '@/lib/items'
import { currentChoice, reminderChoices, typesFor, useReminders } from '@/lib/reminders'
import { cn, countdown, daysTo, isoDay, localDay } from '@/lib/utils'

/** One movie or show, opened from the Screens page by `?title=movie-123`. */
export function ScreenDialog({
  open,
  onClose,
}: {
  open: { kind: ScreenKind; id: number } | null
  onClose: () => void
}) {
  return (
    <MediaDialog open={open !== null} onClose={onClose}>
      {open ? <Body kind={open.kind} id={open.id} /> : null}
    </MediaDialog>
  )
}

function Body({ kind, id }: { kind: ScreenKind; id: number }) {
  const detail = useQuery({
    queryKey: ['screen-title', kind, id],
    queryFn: () => api.screenTitle(kind, id),
    staleTime: 60 * 60_000,
  })

  const icon = kind === 'movie' ? Clapperboard : Tv
  if (!detail.data)
    return (
      <MediaWait
        icon={icon}
        title={kind === 'movie' ? 'Film' : 'Show'}
        source="TMDB"
        query={detail}
      />
    )
  return <Detail title={detail.data} />
}

function Detail({ title }: { title: ScreenDetail }) {
  const { library } = useArrAdd(title.kind, title.id)
  const film = title.kind === 'movie'
  const next = title.next_episode
  // The release the cover is dated by comes first, any other after it with its own date.
  const releases = title.releases.length
    ? title.releases.map((r) => ({
        type: r.type,
        text: [r.platform?.name ?? r.tag, r.date !== title.date && calendarDay(r.date)]
          .filter(Boolean)
          .join(', '),
      }))
    : title.release || title.platform
      ? [{ type: 'theatrical', text: title.platform?.name ?? title.release }]
      : []
  return (
    <>
      <MediaBar icon={film ? Clapperboard : Tv} title={title.title} />
      <MediaBody
        side={
          <MediaSide
            art={title.poster}
            artLarge={title.poster?.replace('/w342/', '/original/')}
            shape="cover"
            title={title.title}
            links={
              <>
                {title.trailer ? <OutLink href={title.trailer}>Trailer</OutLink> : null}
                <OutLink href={title.tmdb}>TMDB</OutLink>
                {title.imdb ? <OutLink href={title.imdb}>IMDb</OutLink> : null}
                {title.watch.link ? (
                  <OutLink href={title.watch.link}>Where to watch</OutLink>
                ) : null}
                {title.homepage ? <OutLink href={title.homepage}>Website</OutLink> : null}
              </>
            }
          >
            <Until date={next?.date ?? title.date} />
            {film ? (
              releases.map((r) => (
                <SideLine key={r.type} icon={r.type === 'digital' ? Tv : Clapperboard}>
                  {r.text}
                </SideLine>
              ))
            ) : (
              <SideLine icon={Tv}>
                {[
                  next ? `Season ${next.season}, episode ${next.episode}` : null,
                  title.platform?.name,
                ]
                  .filter(Boolean)
                  .join(', ') || title.status}
              </SideLine>
            )}
            {library ? (
              <SideLine icon={Check} className={cn('font-medium', LIBRARY_CLASS[library])}>
                In {LIBRARY_NAME[library]}
              </SideLine>
            ) : null}
          </MediaSide>
        }
      >
        <MediaHead
          title={title.title}
          library={library}
          meta={[
            title.original_title !== title.title && title.original_title,
            title.certification,
            title.runtime && `${title.runtime} min`,
            title.seasons && `${title.seasons} season${title.seasons === 1 ? '' : 's'}`,
            title.status,
          ]}
          tagline={title.tagline}
        />
        {title.overview ? <Summary>{title.overview}</Summary> : null}
        {title.season_list.length ? <Seasons title={title} /> : null}
        <Facts>
          <Fact label="Genres" value={title.genres} />
          <FavouriteFact
            label={film ? 'Director' : 'Created by'}
            category="screens"
            kind="person"
            refs={title.makers}
          />
          <FavouriteFact label="Cast" category="screens" kind="person" refs={title.cast} />
          <FavouriteFact
            label={film ? 'Studios' : 'Network'}
            category="screens"
            kind={film ? 'studio' : 'network'}
            refs={title.companies}
          />
          <Fact label="Stream" value={title.watch.stream} />
          <Fact label="Rent or buy" value={[...title.watch.rent, ...title.watch.buy]} />
        </Facts>
      </MediaBody>
      <Remind title={title} />
    </>
  )
}

/** A show's seasons, newest first: what is out, how much of it Sonarr has, when the next starts. */
function Seasons({ title }: { title: ScreenDetail }) {
  return (
    <Part title="Seasons" count={title.season_list.length}>
      <ul className="divide-y divide-line rounded-card border border-line text-sm">
        {title.season_list.map(({ number, episodes, date, files }) => {
          const coming = date !== null && date > isoDay(new Date())
          const all = files != null && files >= episodes
          return (
            <li key={number} className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="w-20 shrink-0 font-medium text-ink">Season {number}</span>
              <Clip className="flex-1 text-ink-dim">
                {[
                  episodes && `${episodes} episode${episodes === 1 ? '' : 's'}`,
                  coming ? `premieres ${calendarDay(date)}` : date?.slice(0, 4),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </Clip>
              {coming ? (
                <span className="flex shrink-0 items-center gap-1.5 font-medium text-accent">
                  <Eye className="size-3.5" />
                  {countdown(daysTo(localDay(date)))}
                </span>
              ) : files != null ? (
                <span
                  className={cn(
                    'flex shrink-0 items-center gap-1.5',
                    all ? 'text-good' : 'text-wait',
                  )}
                >
                  {all ? <Check className="size-3.5" /> : <Clock className="size-3.5" />}
                  {files} of {episodes}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </Part>
  )
}

/** What a monitored title waits for, in words. */
function waitsFor(title: ScreenDetail, waiting: Reminder[]): string {
  if (title.kind === 'tv')
    return title.next_episode?.episode === 1
      ? `Waiting for season ${title.next_episode.season}`
      : 'Waiting for the next season'
  const words = { theatrical: 'cinema', digital: 'digital', '': '' }
  const types = waiting.map((r) => words[r.release_type])
  return `Waiting for the ${types.join(' and ')} release${types.length > 1 ? 's' : ''}`
}

/**
 * Monitoring a title is a reminder, sent on the Screens topic ahead of the date. A film's
 * button monitors every release the region has dated, and its menu picks cinema only, digital
 * only or both. A show's covers every season premiere. Left out while Screens notifications
 * are off.
 */
function Remind({ title }: { title: ScreenDetail }) {
  const { ready, mine, choose } = useReminders(title.kind, title.id)
  const arr = useArrAdd(title.kind, title.id)
  const choices = reminderChoices(title)
  const offered = choices.filter((c) => !c.disabled)
  const current = currentChoice(mine)
  const fallback = offered.find((c) => c.value === 'both') ?? offered[0]
  const waiting = mine.filter((r) => r.status === 'waiting')
  const shown: Reminder[] = waiting.length ? waiting : mine
  const busy = choose.isPending
  const set = mine.length > 0

  const monitor = () => choose.mutate(title.kind === 'movie' ? fallback.types : [undefined])

  return (
    <MediaFooter
      status={
        shown.length
          ? {
              state: REMINDER_STATE[shown[0].status],
              origin: shown[0].origin,
              text: waiting.length
                ? waitsFor(title, waiting)
                : STATE_LABEL[REMINDER_STATE[shown[0].status]],
            }
          : null
      }
    >
      <CountdownButton
        target={{
          category: 'screens',
          target: `title=${title.kind}-${title.id}`,
          title: title.title,
          image: title.poster,
          date: title.next_episode?.date ?? title.date,
        }}
      />
      {arr.offered ? (
        <Button variant="outline" onClick={() => arr.add.mutate()} disabled={arr.add.isPending}>
          {arr.add.isPending ? <Spinner /> : <Film />}
          {arr.label}
        </Button>
      ) : null}
      {!ready ? null : set || title.monitorable ? (
        <MonitorButton
          monitored={set}
          pending={busy}
          onMonitor={monitor}
          onStop={() => choose.mutate([])}
          choices={
            title.kind === 'movie' ? (
              <DropdownMenuRadioGroup
                value={current ?? ''}
                onValueChange={(value) => choose.mutate(typesFor(choices, current, value))}
              >
                {choices.map((choice) => (
                  <DropdownMenuRadioItem
                    key={choice.value}
                    value={choice.value}
                    disabled={choice.disabled}
                  >
                    {choice.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            ) : undefined
          }
        />
      ) : null}
    </MediaFooter>
  )
}
