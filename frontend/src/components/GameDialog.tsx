import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Gamepad2, Search, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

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
  MediaWait,
  MonitorButton,
  OutLink,
  Part,
  SideLine,
  Summary,
  Until,
} from '@/components/MediaDialog'
import { IndexerSearch } from '@/components/IndexerSearch'
import { StateIcon } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { GAME_STATE, STATE_LABEL, api, posterUrl, errorText } from '@/lib/api'
import { useSettings } from '@/lib/categories'
import { calendarDay, downloadStage, gameCountdown } from '@/lib/items'
import { useGameMonitor } from '@/lib/monitor'
import { ahead, gameMonitorable } from '@/lib/utils'

/** One game, opened from any page by `?game=<igdb id>`. */
export function GameDialog({ igdbId, onClose }: { igdbId: number | null; onClose: () => void }) {
  return (
    <MediaDialog open={igdbId !== null} onClose={onClose}>
      {igdbId === null ? null : <Body igdbId={igdbId} onClose={onClose} />}
    </MediaDialog>
  )
}

function Body({ igdbId, onClose }: { igdbId: number; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [zoomed, setZoomed] = useState<number | null>(null)
  const [searching, setSearching] = useState(false)

  const game = useQuery({ queryKey: ['game', igdbId], queryFn: () => api.game(igdbId) })
  const monitored = useQuery({ queryKey: ['monitored'], queryFn: api.monitored })

  const entry = monitored.data?.find((row) => row.igdb_id === igdbId)

  const { start, stop: remove } = useGameMonitor(onClose)
  const prowlarrReady = useSettings().data?.prowlarr_ready ?? false

  // A release PreDB could not vouch for waits for one of these.
  const confirm = useMutation({
    mutationFn: () => api.confirmRelease(entry!.id),
    onSuccess: (found) => {
      toast.success(`Grabbed ${found.matched_release}`)
      void queryClient.invalidateQueries()
    },
    onError: (error: unknown) => toast.error(errorText(error, 'Could not grab it')),
  })
  const reject = useMutation({
    mutationFn: () => api.rejectRelease(entry!.id),
    onSuccess: () => {
      toast.success('Rejected')
      void queryClient.invalidateQueries()
    },
    onError: (error: unknown) => toast.error(errorText(error, 'Could not reject it')),
  })

  if (!game.data) return <MediaWait icon={Gamepad2} title="Game" source="IGDB" query={game} />

  const data = game.data
  const extra = data.extra ?? {}
  const shots = (extra.screenshots ?? []).map((shot) => ({
    src: posterUrl(shot, 'screenshot_huge')!,
    thumb: posterUrl(shot, 'screenshot_med')!,
  }))
  const busy = start.isPending || remove.isPending || confirm.isPending || reject.isPending
  const released = gameCountdown(
    data.igdb_id,
    data.name,
    data.cover_image_id,
    data.first_release_date,
  )

  return (
    <>
      <MediaBar icon={Gamepad2} title={data.name} />
      <MediaBody
        side={
          <MediaSide
            art={posterUrl(data.cover_image_id)}
            artLarge={posterUrl(data.cover_image_id, '1080p')}
            shape="poster"
            title={data.name}
            links={
              <>
                {extra.trailer ? <OutLink href={extra.trailer.url}>Trailer</OutLink> : null}
                {data.url ? <OutLink href={data.url}>IGDB</OutLink> : null}
              </>
            }
          >
            <Until date={released.date} label={data.release_label} />
            {data.release_status ? (
              <SideLine icon={Gamepad2}>{data.release_status}</SideLine>
            ) : null}
          </MediaSide>
        }
      >
        {entry?.review_release ? (
          <section className="overflow-hidden rounded-card border border-track">
            <h4 className="flex items-center gap-2.5 border-b border-line bg-raised/40 px-4 py-2.5 text-xs font-semibold tracking-wider text-ink-dim uppercase">
              <StateIcon state="tracking" />
              Is this the game?
            </h4>
            <div className="space-y-3 p-4 text-sm">
              <p className="text-ink">
                PreDB does not vouch for this release yet. Robin keeps checking and grabs it once it
                does, or you can decide now.
              </p>
              <p className="rounded-md border border-line bg-ground px-3 py-2.5 font-mono text-xs break-all text-ink">
                {entry.review_release}
              </p>
            </div>
          </section>
        ) : null}

        <MediaHead
          title={data.name}
          meta={[
            data.rating ? `${Math.round(data.rating)} from players` : null,
            extra.critic_rating ? `${Math.round(extra.critic_rating)} from critics` : null,
          ]}
        />
        {data.summary ? <Summary>{data.summary}</Summary> : null}

        {shots.length ? (
          <Part title="Screenshots" count={shots.length}>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
              {shots.map((shot, i) => (
                <button
                  key={shot.src}
                  type="button"
                  aria-label={`Enlarge screenshot ${i + 1}`}
                  onClick={() => setZoomed(i)}
                  className="cursor-zoom-in overflow-hidden rounded-md border border-line bg-ground transition-colors hover:border-accent"
                >
                  <img
                    src={shot.thumb}
                    alt=""
                    loading="lazy"
                    className="aspect-video w-full object-cover"
                  />
                </button>
              ))}
            </div>
          </Part>
        ) : null}

        <Facts>
          <Fact label="Release" value={entry?.matched_release ? [entry.matched_release] : null} />
          <Fact label="Genres" value={[...data.genres, ...(extra.themes ?? [])]} />
          <FavouriteFact
            label="Developer"
            category="games"
            kind="company"
            refs={extra.developers}
          />
          <FavouriteFact
            label="Publisher"
            category="games"
            kind="company"
            refs={extra.publishers}
          />
          <FavouriteFact
            label="Franchise"
            category="games"
            kind="franchise"
            refs={extra.franchises}
          />
          <FavouriteFact
            label="Series"
            category="games"
            kind="collection"
            refs={extra.collections}
          />
          <Fact label="Modes" value={extra.game_modes} />
          <Fact label="Perspective" value={extra.player_perspectives} />
          <Fact label="Engine" value={extra.engines} />
          <Fact label="Platforms" value={data.platforms} />
        </Facts>
      </MediaBody>

      <IndexerSearch
        igdbId={igdbId}
        gameName={data.name}
        open={searching}
        onClose={() => setSearching(false)}
      />
      <ImageWindow name={data.name} images={shots} at={zoomed} onAt={setZoomed} />

      <MediaFooter
        status={
          entry
            ? {
                state: GAME_STATE[entry.status],
                origin: entry.origin,
                text:
                  entry.status === 'matched'
                    ? (downloadStage(entry) ?? 'Notified, downloaded')
                    : entry.review_release
                      ? 'Waiting for you'
                      : GAME_STATE[entry.status] !== 'waiting'
                        ? STATE_LABEL[GAME_STATE[entry.status]]
                        : ahead(released.date)
                          ? `Waiting for ${calendarDay(released.date)}`
                          : 'Waiting for a release',
              }
            : null
        }
      >
        <CountdownButton target={released} />
        {prowlarrReady && data.platforms.includes('PC') && entry?.status !== 'matched' ? (
          <Button variant="outline" onClick={() => setSearching(true)}>
            <Search />
            {entry?.review_release ? 'See the others' : 'Search with Prowlarr'}
          </Button>
        ) : null}
        {entry || gameMonitorable(data.first_release_date, data.platforms, prowlarrReady) ? (
          <MonitorButton
            monitored={entry !== undefined}
            pending={start.isPending || remove.isPending}
            disabled={busy}
            onMonitor={() => start.mutate({ igdb_id: igdbId })}
            onStop={() => entry && remove.mutate(entry)}
          />
        ) : null}
        {entry?.review_release ? (
          <>
            <Button
              variant="outline"
              onClick={() => reject.mutate()}
              disabled={busy}
              className="text-bad"
            >
              {reject.isPending ? <Spinner /> : <X />}
              Reject
            </Button>
            <Button onClick={() => confirm.mutate()} disabled={busy}>
              {confirm.isPending ? <Spinner /> : <Download />}
              Grab it
            </Button>
          </>
        ) : null}
      </MediaFooter>
    </>
  )
}
