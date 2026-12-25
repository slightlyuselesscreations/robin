import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { Eraser, Eye } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Loading } from '@/components/Loading'
import { BookMenu, ComicMenu, GameMenu, ScreenMenu } from '@/components/ItemMenus'
import { Items } from '@/components/MediaCard'
import {
  Notice,
  Options,
  Page,
  PageHeader,
  Section,
  Sections,
  Segmented,
  StateIcon,
  ViewSwitch,
} from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useWait } from '@/hooks/use-wait'
import {
  type BookReminder,
  COMIC_STATE,
  GAME_STATE,
  type Library,
  type MonitoredComic,
  type MonitoredGame,
  REMINDER_STATE,
  type Reminder,
  STATE_LABEL,
  type State,
  type View,
  api,
} from '@/lib/api'
import { useLibrary } from '@/lib/arr'
import { useSettings } from '@/lib/categories'
import { asView, usePageControls } from '@/lib/controls'
import {
  type Item,
  asComic,
  bookReminderItem,
  foundBookReminderItem,
  comicOpens,
  foundComicItem,
  foundGameItem,
  foundReminderItem,
  monitoredComicItem,
  monitoredGameItem,
  oneUndated,
  reminderItem,
} from '@/lib/items'
import { withParam } from '@/lib/params'
import { type CategoryKey, useTrackedCategories } from '@/lib/tracked'
import { cn } from '@/lib/utils'

type Category = CategoryKey

type Entry = { state: State; item: Item }
type OpenAt = (key: string, id: string | number) => string
type InLibrary = (title: string) => Library | null

/** What the page does with one category's rows. Its query is the one `TRACKED` names. */
type PageOf = {
  clearFound: () => Promise<void>
  entries: (rows: unknown[], openAt: OpenAt, inLibrary: InLibrary, region: string) => Entry[]
}

/** A cleared row is hidden here only. The rest of the app still shows it as found. A row from a
 * favourite carries its star. */
function page<T extends { cleared_at: string | null; favourite: string | null }>(
  options: Omit<PageOf, 'entries'> & {
    entry: (row: T, openAt: OpenAt, inLibrary: InLibrary, region: string) => Entry
    merge?: (rows: T[]) => T[]
  },
): PageOf {
  const { entry, merge = (rows) => rows, ...rest } = options
  return {
    ...rest,
    entries: (rows, openAt, inLibrary, region) =>
      merge((rows as T[]).filter((row) => !row.cleared_at)).map((row) => {
        const made = entry(row, openAt, inLibrary, region)
        return { ...made, item: { ...made.item, favourite: row.favourite } }
      }),
  }
}

const PAGE: Record<Category, PageOf> = {
  games: page<MonitoredGame>({
    clearFound: api.clearFoundGames,
    entry: (row, openAt) => ({
      state: GAME_STATE[row.status],
      item: {
        ...(GAME_STATE[row.status] === 'found' ? foundGameItem : monitoredGameItem)(
          row,
          openAt('game', row.igdb_id),
        ),
        menu: <GameMenu igdbId={row.igdb_id} released={row.first_release_date} />,
      },
    }),
  }),
  comics: page<MonitoredComic>({
    clearFound: api.clearFoundComics,
    entry: (row, openAt) => ({
      state: COMIC_STATE[row.status],
      item: {
        ...(row.status === 'added' ? foundComicItem : monitoredComicItem)(
          row,
          openAt(comicOpens(row).param, comicOpens(row).id),
        ),
        menu: <ComicMenu comic={asComic(row)} week={row.created_at.slice(0, 10)} />,
      },
    }),
  }),
  screens: page<Reminder>({
    clearFound: api.clearSentReminders,
    merge: oneUndated,
    entry: (row, openAt, inLibrary, region) => ({
      state: REMINDER_STATE[row.status],
      item: {
        ...(row.status === 'sent' ? foundReminderItem : reminderItem)(
          row,
          openAt('title', `${row.kind}-${row.tmdb_id}`),
          inLibrary(`${row.kind}-${row.tmdb_id}`),
          region,
        ),
        menu: <ScreenMenu kind={row.kind} id={row.tmdb_id} />,
      },
    }),
  }),
  books: page<BookReminder>({
    clearFound: api.clearSentBookReminders,
    entry: (row, openAt) => ({
      state: REMINDER_STATE[row.status],
      item: {
        ...(row.status === 'sent' ? foundBookReminderItem : bookReminderItem)(
          row,
          openAt('book', row.book_id),
        ),
        menu: <BookMenu id={row.book_id} />,
      },
    }),
  }),
}

export function Monitored() {
  const [params] = useSearchParams()
  // Every category shown, in the order the page shows it. The filter is `?type=`.
  const categories = useTrackedCategories().map((c) => ({ ...c, ...PAGE[c.key] }))
  // The same queries the overviews read, without their mapping to tracked rows.
  const lists = useQueries({
    queries: categories.map((c) => ({ queryKey: c.query.queryKey, queryFn: c.query.queryFn })),
  })
  const controls = usePageControls('monitored', { view: 'cover', type: 'all' })
  const view = asView(controls.values.view, 'cover')
  const only = categories.find((c) => c.key === controls.values.type)?.key ?? null
  const openAt = (key: string, id: string | number) => withParam(params, key, id)
  const inLibrary = useLibrary()
  const region = useSettings().data?.tmdb_region ?? ''

  const byState = Object.fromEntries(
    categories.map((c, i) => [
      c.key,
      c.entries((lists[i]?.data as unknown[]) ?? [], openAt, inLibrary, region),
    ]),
  ) as Record<Category, Entry[]>
  const counts = Object.fromEntries(
    categories.map((c) => [c.key, byState[c.key].length]),
  ) as Record<Category, number>
  const total = categories.reduce((sum, c) => sum + counts[c.key], 0)

  const shown = categories.filter((c) => !only || c.key === only)
  const rows = shown.flatMap((c) => byState[c.key])
  // Each category draws as its list arrives, the spinner only while nothing is there to draw.
  const pending = categories.some((c, i) => (!only || c.key === only) && lists[i]?.isLoading)
  const wait = useWait(pending && rows.length === 0)

  return (
    <Page>
      <PageHeader
        title="Monitored"
        icon={Eye}
        options={
          <Options controls={controls} header={['type']}>
            <ViewSwitch value={view} onChange={(next) => controls.set({ view: next })} />
          </Options>
        }
      >
        <Segmented
          label="Category"
          options={[
            { value: 'all', label: 'All', count: total },
            ...categories.map((c) => ({
              value: c.key,
              label: c.label,
              icon: c.icon,
              count: counts[c.key],
            })),
          ]}
          value={only ?? 'all'}
          onChange={(type) => controls.set({ type })}
        />
      </PageHeader>

      {wait.waiting ? (
        <Loading arriving={wait.arriving} onEnd={wait.onEnd} />
      ) : rows.length === 0 ? (
        <Notice>Nothing monitored yet.</Notice>
      ) : (
        <StateSections
          rows={rows}
          view={view}
          clearFound={async () => void (await Promise.all(shown.map((c) => c.clearFound())))}
        />
      )}
    </Page>
  )
}

/** The day an item comes out, for sorting. Undated goes last. */
const dayOf = ({ item }: Entry) => item.countdown?.date ?? '9999'

/**
 * One panel per state across every category, what is done with or needs a look first. The panel
 * names the state, so its covers do not. Notified items can be cleared.
 */
function StateSections({
  rows,
  view,
  clearFound,
}: {
  rows: Entry[]
  view: View
  clearFound: () => Promise<void>
}) {
  return (
    <Sections>
      {(['found', 'error', 'tracking', 'waiting'] as const).map((state) => {
        const found = state === 'found'
        const entries = rows.filter((row) => row.state === state)
        if (!entries.length) return null
        if (!found) entries.sort((a, b) => dayOf(a).localeCompare(dayOf(b)))
        return (
          <Section
            key={state}
            title={STATE_LABEL[state]}
            icon={() => <StateIcon state={state} className="size-[0.9375rem]" />}
            count={entries.length}
            action={found ? <ClearButton clear={clearFound} /> : null}
          >
            <Items
              items={entries.map((entry) => entry.item)}
              view={view}
              metaLabel="Release"
              compact={found || view === 'cover'}
            />
          </Section>
        )
      })}
    </Sections>
  )
}

/**
 * Takes the notified items listed off this page. They keep their status everywhere
 * else. The first click only arms it, and it
 * disarms itself if the second does not follow.
 */
function ClearButton({ clear }: { clear: () => Promise<void> }) {
  const queryClient = useQueryClient()
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(timer)
  }, [armed])

  const run = useMutation({
    mutationFn: clear,
    onSuccess: () => {
      setArmed(false)
      void queryClient.invalidateQueries()
      toast.success('Notified cleared')
    },
    onError: () => toast.error('Could not clear them'),
  })

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => (armed ? run.mutate() : setArmed(true))}
      disabled={run.isPending}
      className={cn(armed && 'text-bad')}
    >
      {run.isPending ? <Spinner /> : <Eraser />}
      {armed ? 'Confirm' : 'Clear notified'}
    </Button>
  )
}
