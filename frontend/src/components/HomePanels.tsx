import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AppWindow,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Download,
  Eye,
  Hourglass,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Artwork, FavouriteStar, MoreButton, TitleText } from '@/components/MediaCard'
import { CountdownButton } from '@/components/MediaDialog'
import {
  Clip,
  HealthWord,
  Notice,
  PanelBody,
  PanelEmpty,
  Section,
  StateIcon,
  Tip,
} from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import {
  type SentNotice,
  SERVICES,
  STATE_LABEL,
  type Torrent,
  api,
  errorText,
  releaseSize,
} from '@/lib/api'
import { CATEGORY, useSettings, useShown } from '@/lib/categories'
import { useCountdowns } from '@/lib/countdowns'
import {
  type CategoryKey,
  type Tracked,
  useOverviewLoading,
  useTracked,
  useTrackedCategories,
  useUpcoming,
} from '@/lib/tracked'
import { addDays, cn, countdown, daysTo, isoDay, longDay, shortDay, stretchOf } from '@/lib/utils'

// Everything here that lists what Robin watches reads `useTracked`, or `useUpcoming` for what
// comes out, never a category's own list, so a category added to `TRACKED` reaches all of it.

type Dated = Tracked & { release: Date }

const ROWS = 5

const ROW =
  'flex min-h-14 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-raised/60 focus-visible:-outline-offset-2 max-md:min-h-16'

/** What one of a category is called, for a title whose release has no kind of its own. */
const ONE: Record<CategoryKey, string> = {
  games: 'Game',
  comics: 'Comic',
  screens: 'Screen',
  books: 'Book',
}

/** The line under a title: its category's icon, then what kind of release it is. */
function Kind({ category, tag }: { category: CategoryKey; tag?: string | null }) {
  const { icon: Icon, label } = CATEGORY[category]
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink-dim">
      <Icon aria-label={label} className="size-3.5 shrink-0" />
      <Clip>{tag || ONE[category]}</Clip>
    </span>
  )
}

/** The start of every Home row: the cover, then the title and its star over its kind. */
function Lead({
  item,
}: {
  item: Pick<Tracked, 'image' | 'shape' | 'library' | 'title' | 'favourite' | 'category' | 'tag'>
}) {
  return (
    <>
      <Artwork image={item.image} shape={item.shape} className="w-8 shrink-0 rounded-sm" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <TitleText library={item.library} className="font-medium text-ink">
            {item.title}
          </TitleText>
          {item.favourite ? <FavouriteStar name={item.favourite} /> : null}
        </span>
        <Kind category={item.category} tag={item.tag} />
      </span>
    </>
  )
}

function PanelLoading() {
  return (
    <PanelBody className="flex justify-center">
      <Spinner className="size-8 text-ink-dim" />
    </PanelBody>
  )
}

// ------------------------------------------------------------------ the two weeks

const DAYS = 14

/** Two weeks from today a tile each, the day picked, then everything after it in stretches. */
export function TwoWeeks() {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const loading = useOverviewLoading(true)
  // What is monitored first where a day has several, as that is what the day is about.
  const items = useUpcoming()
    .filter((i): i is Dated => i.release !== null && i.release >= today)
    .sort(
      (a, b) =>
        a.release.getTime() - b.release.getTime() ||
        Number(b.state !== null) - Number(a.state !== null) ||
        a.title.localeCompare(b.title),
    )
  const days = Array.from({ length: DAYS }, (_, n) => {
    const day = addDays(today, n)
    return { day, key: isoDay(day), items: items.filter((i) => daysTo(i.release) === n) }
  })
  const [picked, setPicked] = useState<string | null>(null)
  const chosen = days.find((d) => d.key === picked) ?? days.find((d) => d.items.length) ?? days[0]

  return (
    <>
      <div className="grid grid-cols-7 gap-1.5 md:gap-2 lg:grid-cols-[repeat(14,minmax(0,1fr))]">
        {days.map(({ day, key, items: out }, n) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === chosen.key}
            aria-label={`${longDay(day)}, ${out.length || 'nothing'} out`}
            onClick={() => setPicked(key)}
            className={cn(
              'relative flex h-16 min-w-0 flex-col overflow-hidden rounded-lg px-1.5 py-1 text-left outline-offset-2 md:h-24 md:px-2.5 md:py-2',
              out.length ? 'bg-raised text-ink' : 'bg-surface text-ink-dim',
              key === chosen.key
                ? 'inset-ring-2 inset-ring-accent'
                : 'inset-ring inset-ring-line hover:inset-ring-line-strong',
            )}
          >
            <span className="text-xs font-medium">
              {n ? day.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2) : 'Today'}
            </span>
            <span className="text-xl leading-tight font-semibold md:text-2xl">{day.getDate()}</span>
            {out.length ? (
              <span className="absolute right-0 bottom-0 flex size-6.5 items-end justify-end rounded-tl-full bg-primary pr-1 pb-0.5 text-xs font-bold text-primary-foreground md:size-8 md:pr-1.5 md:pb-1">
                {out.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] min-[110rem]:grid-cols-[minmax(0,1.65fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-5">
          {loading ? (
            <Section title="Coming up" icon={CalendarDays}>
              <PanelLoading />
            </Section>
          ) : (
            <>
              <Day key={chosen.key} day={chosen.day} items={chosen.items} />
              <ComingUp items={items} today={today} />
            </>
          )}
        </div>
        <SidePanels />
      </div>
    </>
  )
}

/** What comes out on the picked day: the first in full, the rest as rows under it. */
function Day({ day, items }: { day: Date; items: Dated[] }) {
  const [first, ...rest] = items
  if (!first)
    return (
      <div className="rounded-card border border-line bg-surface">
        <PanelEmpty>Nothing out on {longDay(day)}.</PanelEmpty>
      </div>
    )
  const days = daysTo(first.release)
  return (
    <section
      aria-label={longDay(day)}
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="flex">
        <Artwork
          image={first.image}
          shape={first.shape}
          className="w-29 shrink-0 self-start rounded-none after:rounded-none md:w-44"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-2 p-3.5 md:gap-3 md:p-6">
          <p className="text-sm text-ink-dim">{longDay(day)}</p>
          <h2 className="text-xl leading-tight font-semibold tracking-tight text-balance text-ink md:text-2xl">
            {first.title}
          </h2>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-semibold text-accent">
              {days > 1 ? (
                <>
                  <span className="text-2xl md:text-3xl">{days}</span> days
                </>
              ) : (
                <span className="text-2xl">{countdown(days)}</span>
              )}
            </span>
            <Kind category={first.category} tag={first.tag} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={first.to}>
                <AppWindow />
                Open
              </Link>
            </Button>
            <span className="max-md:hidden">
              <CountdownButton
                target={{
                  category: first.category,
                  target: first.to.slice(1),
                  title: first.title,
                  image: first.image,
                  tag: first.tag,
                  date: isoDay(first.release),
                }}
              />
            </span>
          </div>
        </div>
      </div>
      {rest.length ? (
        <div className="border-t border-line">
          <h3 className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wider text-ink-dim uppercase">
            Also that day
          </h3>
          <Rows items={rest}>
            {() => <ChevronRight className="size-4 shrink-0 text-ink-dim" />}
          </Rows>
        </div>
      ) : null}
    </section>
  )
}

/** Rows opening each item, the first few until the button under them shows the rest. */
function Rows({ items, children }: { items: Dated[]; children: (item: Dated) => React.ReactNode }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <ul className="divide-y divide-line">
        {(all ? items : items.slice(0, ROWS)).map((item) => (
          <li key={item.key}>
            <Link to={item.to} className={ROW}>
              <Lead item={item} />
              {children(item)}
            </Link>
          </li>
        ))}
      </ul>
      {items.length > ROWS ? (
        <MoreButton onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `${items.length - ROWS} more`}
        </MoreButton>
      ) : null}
    </>
  )
}

function ComingUp({ items, today }: { items: Dated[]; today: Date }) {
  // Sorted by day, so the stretches come out in order.
  const stretches = new Map<string, Dated[]>()
  for (const item of items) {
    const title = stretchOf(item.release, today)
    stretches.set(title, [...(stretches.get(title) ?? []), item])
  }
  return (
    <Section title="Coming up" icon={CalendarDays} count={items.length}>
      {items.length ? (
        <div className="divide-y divide-line">
          {[...stretches].map(([title, listed]) => (
            <section key={title}>
              <h3 className="flex items-baseline gap-2 px-4 pt-3.5 pb-1 text-base font-medium text-ink">
                {title}
                <span className="text-xs font-semibold text-accent">{listed.length}</span>
              </h3>
              <Rows items={listed}>
                {(item) => (
                  <span className="shrink-0 text-right text-sm">
                    <span className="block font-medium text-accent">
                      {countdown(daysTo(item.release))}
                    </span>
                    <span className="block text-ink-dim">{shortDay(item.release)}</span>
                  </span>
                )}
              </Rows>
            </section>
          ))}
        </div>
      ) : (
        <PanelEmpty>Nothing monitored yet. What you monitor shows up here by its day.</PanelEmpty>
      )}
    </Section>
  )
}

// ------------------------------------------------------------------ beside them

/** One column beside the days, two on a very wide screen. */
function SidePanels() {
  const downloads = useSettings().data?.qbittorrent_ready
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-5 min-[110rem]:grid min-[110rem]:grid-cols-2 min-[110rem]:items-start">
      <div className="contents min-[110rem]:flex min-[110rem]:min-w-0 min-[110rem]:flex-col min-[110rem]:gap-5">
        <NotifiedPanel />
        <CountdownsPanel />
        <CountsPanel />
      </div>
      <div className="contents min-[110rem]:flex min-[110rem]:min-w-0 min-[110rem]:flex-col min-[110rem]:gap-5">
        {downloads ? <DownloadsPanel /> : null}
        <HealthPanel />
      </div>
    </div>
  )
}

/** An item notified as Home has it now, else as it was when notified. */
function notifiedItem(notice: SentNotice, items: Tracked[]): Tracked {
  return (
    items.find((i) => i.to === `?${notice.target}`) ??
    items.find((i) => i.category === notice.category && i.title === notice.name) ?? {
      key: `notified:${notice.id}`,
      category: notice.category,
      state: null,
      favourite: notice.favourite,
      library: null,
      title: notice.name,
      image: notice.art,
      shape: notice.category === 'games' ? 'poster' : 'cover',
      tag: notice.tag,
      to: `?${notice.target}`,
      release: null,
      releaseText: null,
      foundAt: null,
      createdAt: null,
    }
  )
}

/** The last items notified, in every category shown. */
function NotifiedPanel() {
  const shown = useShown()
  const items = useUpcoming()
  const loading = useOverviewLoading(true)
  const sent = useQuery({ queryKey: ['notices'], queryFn: api.notices, refetchInterval: 60_000 })
  const notices = (sent.data ?? []).filter((n) => shown(n.category)).slice(0, ROWS)

  return (
    <Section title="Recently notified" icon={CircleCheck}>
      {sent.isPending || loading ? (
        <PanelLoading />
      ) : notices.length ? (
        <>
          <ul className="divide-y divide-line">
            {notices.map((notice) => {
              const item = notifiedItem(notice, items)
              const at = new Date(notice.sent_at)
              at.setHours(0, 0, 0, 0)
              const days = daysTo(at)
              return (
                <li key={notice.id}>
                  <Link to={item.to} className={ROW}>
                    <Lead item={item} />
                    <span className="flex shrink-0 items-center gap-1.5 text-sm text-ink-dim">
                      <StateIcon state="found" />
                      {days > -2 ? countdown(days) : shortDay(at)}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <Link
            to="/monitored"
            className="flex min-h-[2.625rem] items-center justify-center border-t border-line text-sm font-medium text-ink-dim hover:text-ink max-md:min-h-12"
          >
            All in Monitored
          </Link>
        </>
      ) : (
        <PanelEmpty>Nothing notified yet.</PanelEmpty>
      )}
    </Section>
  )
}

/** Now, once a second, for every timer on screen. */
function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  return now
}

/** Days, hours, minutes and seconds to local midnight of a release day, Out from then. */
function timer(day: string, now: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const left = (new Date(y, m - 1, d).getTime() - now) / 1000
  if (left <= 0) return 'Out'
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return `${Math.floor(left / 86_400)}d ${pad((left % 86_400) / 3600)}:${pad((left % 3600) / 60)}:${pad(left % 60)}`
}

/** What a window's Count down added, soonest first, ticking to the release day. */
function CountdownsPanel() {
  const queryClient = useQueryClient()
  const countdowns = useCountdowns()
  // Each countdown as Home tracks it, for the same star and library colour as any row.
  const tracked = new Map(useUpcoming().map((i) => [i.to, i]))
  const now = useNow()
  const remove = useMutation({
    mutationFn: api.removeCountdown,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['countdowns'] }),
  })

  return (
    <Section title="Countdowns" icon={Hourglass} count={countdowns.data?.length || undefined}>
      {countdowns.isPending ? (
        <PanelLoading />
      ) : countdowns.isError ? (
        <PanelBody>
          <Notice tone="bad">{errorText(countdowns.error, 'Could not load countdowns')}</Notice>
        </PanelBody>
      ) : countdowns.data.length ? (
        <ul className="divide-y divide-line">
          {countdowns.data.map((c) => (
            <li key={c.id} className="flex items-center hover:bg-raised/60">
              <Link
                to={`?${c.target}`}
                className={cn(ROW, 'min-w-0 flex-1 pr-0 hover:bg-transparent')}
              >
                <Lead
                  item={{
                    image: c.image,
                    shape: c.category === 'games' ? 'poster' : 'cover',
                    library: tracked.get(`?${c.target}`)?.library ?? null,
                    title: c.title,
                    favourite: tracked.get(`?${c.target}`)?.favourite ?? null,
                    category: c.category,
                    tag: c.tag ?? null,
                  }}
                />
                <span className="shrink-0 font-mono text-xs font-semibold text-accent tabular-nums">
                  {timer(c.date, now)}
                </span>
              </Link>
              <Tip content="Remove">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove the countdown to ${c.title}`}
                  onClick={() => remove.mutate(c.id)}
                  disabled={remove.isPending}
                  className="mx-1 text-ink-dim hover:text-bad"
                >
                  <X />
                </Button>
              </Tip>
            </li>
          ))}
        </ul>
      ) : (
        <PanelEmpty>Count down to a title from its window.</PanelEmpty>
      )}
    </Section>
  )
}

/** What waits and what went out in each category shown, and what is tracked or failed. */
function CountsPanel() {
  const items = useTracked()
  const categories = useTrackedCategories()
  const loading = useOverviewLoading()
  return (
    <Section title="Waiting and notified" icon={Eye}>
      {loading ? (
        <PanelLoading />
      ) : categories.length ? (
        <ul className="divide-y divide-line">
          {categories.map(({ key, to, icon: Icon, label }) => (
            <li key={key}>
              <Link to={to} className={cn(ROW, 'min-h-11 md:min-h-11')}>
                <Icon className="size-4 shrink-0 text-ink-dim" />
                <span className="flex-1 font-medium text-ink">{label}</span>
                {(['error', 'tracking', 'waiting', 'found'] as const).map((state) => {
                  const n = items.filter((i) => i.category === key && i.state === state).length
                  return n || state === 'waiting' || state === 'found' ? (
                    <span key={state} className="flex items-center gap-1.5 text-sm text-ink">
                      <StateIcon state={state} />
                      {n}
                      <span className="sr-only">{STATE_LABEL[state]}</span>
                    </span>
                  ) : null
                })}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <PanelEmpty>
          Nothing is set up yet. Each category appears once its source is set.
        </PanelEmpty>
      )}
    </Section>
  )
}

/** qBittorrent counts speed in bytes a second. */
function speed(bytes: number): string {
  return bytes < 1e6 ? `${Math.round(bytes / 1e3)} kB/s` : `${(bytes / 1e6).toFixed(1)} MB/s`
}

/** qBittorrent reports an unknown time left as 8640000, a hundred days. */
function timeLeft(seconds: number): string | null {
  if (seconds <= 0 || seconds >= 8_640_000) return null
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min`
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h`
  return `${Math.round(seconds / 86_400)} d`
}

/** Live while the panel is on screen, every few seconds. */
const TORRENT_POLL = 3_000

/** Everything qBittorrent is downloading in the category set in Settings, monitored or not. */
function DownloadsPanel() {
  const downloads = useQuery({
    queryKey: ['downloads'],
    queryFn: api.downloads,
    refetchInterval: TORRENT_POLL,
    retry: false,
  })
  return (
    <Section title="Downloads" icon={Download} count={downloads.data?.length || undefined}>
      {downloads.isPending ? (
        <PanelLoading />
      ) : downloads.isError ? (
        <PanelBody>
          <Notice tone="bad">{errorText(downloads.error, 'qBittorrent is unreachable')}</Notice>
        </PanelBody>
      ) : downloads.data.length ? (
        <ul className="divide-y divide-line">
          {downloads.data.map((torrent) => (
            <TorrentRow key={torrent.hash} torrent={torrent} />
          ))}
        </ul>
      ) : (
        <PanelEmpty>Nothing downloading.</PanelEmpty>
      )}
    </Section>
  )
}

/** One torrent: its name, how far along it is, and how fast it moves each way. */
function TorrentRow({ torrent }: { torrent: Torrent }) {
  const percent = Math.floor(torrent.progress * 100)
  const left = timeLeft(torrent.eta)
  return (
    <li className="space-y-2 px-4 py-3 text-sm text-ink-dim">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 font-mono text-xs font-medium break-all text-ink">
          {torrent.name}
        </span>
        <span className="shrink-0">{releaseSize(torrent.size)}</span>
      </div>
      <Progress value={percent} aria-label={`Downloaded ${percent}%`} className="h-1.5" />
      <div className="flex items-center gap-3 tabular-nums">
        <span className="font-medium text-ink">{percent}%</span>
        <span className="flex items-center gap-1">
          <ArrowDown aria-label="Down" className="size-3" />
          {speed(torrent.dlspeed)}
        </span>
        <span className="flex items-center gap-1">
          <ArrowUp aria-label="Up" className="size-3" />
          {speed(torrent.upspeed)}
        </span>
        {left ? <span className="ml-auto">{left} left</span> : null}
      </div>
    </li>
  )
}

function HealthPanel() {
  const queryClient = useQueryClient()
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api.health(),
    staleTime: 60_000,
  })
  // Asks every service again rather than reading the one minute cache.
  const refresh = useMutation({
    mutationFn: () => api.health(true),
    onSuccess: (report) => queryClient.setQueryData(['health'], report),
  })
  const faulty = Object.values(health.data ?? {}).filter((s) => s.state === 'faulty').length
  return (
    <Section
      title="Health"
      icon={Radio}
      note={faulty ? `${faulty} faulty` : undefined}
      action={
        <Tip content="Check again">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Check again"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending}
            className="-mr-2 text-ink-dim"
          >
            {refresh.isPending ? <Spinner /> : <RefreshCw />}
          </Button>
        </Tip>
      }
    >
      {health.isPending ? (
        <PanelLoading />
      ) : health.isError ? (
        <PanelBody>
          <Notice tone="bad">Could not read the services</Notice>
        </PanelBody>
      ) : (
        <ul className="divide-y divide-line">
          {SERVICES.map(({ key, label }) => (
            <li key={key} className="flex min-h-10 items-center gap-3 px-4 py-2 text-sm">
              <span className="w-24 shrink-0 font-medium text-ink">{label}</span>
              <HealthWord health={health.data[key]} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
