import type { UseQueryResult } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  Hourglass,
  Eye,
  EyeOff,
  ImageIcon,
  type LucideIcon,
  RefreshCw,
  SquareArrowOutUpRight,
  Star,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { Loading } from '@/components/Loading'
import { Artwork } from '@/components/MediaCard'
import { StateIcon } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Dialog, DialogBar, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Spinner } from '@/components/ui/spinner'
import { FavouriteMenu } from '@/components/ItemMenus'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type {
  CountdownTarget,
  Entity,
  FavouriteCategory,
  FavouriteKind,
  Library,
  MakerMode,
  Origin,
  Ref,
  State,
} from '@/lib/api'
import { LIBRARY_NAME, errorText, imageSrc } from '@/lib/api'
import { LIBRARY_CLASS } from '@/lib/arr'
import { favouriteParam, useFavourite, useFavourites, useMakerFilter } from '@/lib/favourites'
import type { Shape } from '@/lib/items'
import { useDialogBack, withParam } from '@/lib/params'
import { useAddCountdown } from '@/lib/countdowns'
import { usePop } from '@/lib/motion'
import { ahead, cn, countdown, daysTo, localDay, longDay } from '@/lib/utils'

const WINDOW = 'md:h-[min(47.5rem,92dvh)] md:max-w-[67.5rem]'

/**
 * The window an item opens in, for every category. Its header bar names the item, `MediaBar`.
 * `MediaBody` is what scrolls: on the left the cover, how long is left and the links,
 * `MediaSide`, on the right what the item is, and on a phone the one above the other. The
 * footer bar has what Robin is doing with it and the actions, `MediaFooter`.
 */
export function MediaDialog({
  open,
  onClose,
  children,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className={WINDOW}>{children}</DialogContent>
    </Dialog>
  )
}

/** Opened from another window, its Back returns to that one. */
export function MediaBar({ icon, title }: { icon: LucideIcon; title: string }) {
  return <DialogBar icon={icon} title={title} onBack={useDialogBack()} />
}

/** The window while its item is on the way, and when it could not be read. */
export function MediaWait({
  icon,
  title,
  source,
  query,
}: {
  icon: LucideIcon
  title: string
  /** Who is asked for it. */
  source: string
  query: Pick<UseQueryResult, 'isError' | 'error' | 'refetch' | 'isFetching'>
}) {
  return (
    <>
      <MediaBar icon={icon} title={title} />
      <DialogBody className="flex flex-col items-center justify-center gap-4 text-center">
        {query.isError && !query.isFetching ? (
          <>
            <TriangleAlert className="size-8 text-bad" />
            <p className="max-w-[44ch] text-base font-medium text-ink">
              {errorText(query.error, `${source} is unreachable`)}
            </p>
            <Button variant="outline" onClick={() => void query.refetch()} className="max-md:h-11">
              <RefreshCw />
              Try now
            </Button>
          </>
        ) : (
          <>
            <Loading className="h-24" />
            <p className="text-sm text-ink-dim">Loading {source} data, please keep flying</p>
          </>
        )}
      </DialogBody>
    </>
  )
}

export function MediaBody({
  side,
  children,
}: {
  side: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <DialogBody className="p-0 md:p-0">
      <div className="md:grid md:min-h-full md:grid-cols-[18.75rem_minmax(0,1fr)]">
        <div className="flex flex-wrap items-start gap-4 border-line bg-ground/45 p-4 max-md:border-b md:flex-col md:flex-nowrap md:border-r md:p-6">
          {side}
        </div>
        <div className="flex min-w-0 flex-col gap-5 px-4 py-5 md:px-7 md:py-6">{children}</div>
      </div>
    </DialogBody>
  )
}

/** One figure set large in accent, its unit small after it. */
export function Figure({ value, unit }: { value: React.ReactNode; unit?: string }) {
  return (
    <p className="text-2xl leading-none font-bold tracking-tight text-accent md:text-[2.375rem]">
      {value}
      {unit ? <span className="ml-1.5 text-base tracking-normal">{unit}</span> : null}
    </p>
  )
}

/** How long is left until a day, YYYY-MM-DD, and the day. Without one, `label` as it is known. */
export function Until({ date, label }: { date: string | null; label?: string | null }) {
  if (!date) return <Figure value={label || 'TBA'} />
  const day = localDay(date)
  const days = daysTo(day)
  return (
    <>
      {days > 1 ? (
        <Figure value={days} unit="days" />
      ) : (
        <Figure value={days < 0 ? 'Out' : countdown(days)} />
      )}
      <p className="text-ink">{longDay(day)}</p>
    </>
  )
}

export function MediaSide({
  art,
  artLarge,
  shape,
  title,
  links,
  children,
}: {
  art: string | null
  /** The cover at full size, shown when the art is clicked. */
  artLarge?: string | null
  shape: Shape
  title: string
  links?: React.ReactNode
  /** Beside the cover on a phone, under it on a wider screen. */
  children?: React.ReactNode
}) {
  const [zoomed, setZoomed] = useState(false)
  return (
    <>
      <div className="w-28 shrink-0 md:w-full">
        {art ? (
          <button
            type="button"
            aria-label={`Enlarge the cover of ${title}`}
            onClick={() => setZoomed(true)}
            className="block w-full cursor-zoom-in rounded-card"
          >
            <Artwork image={art} shape={shape} />
          </button>
        ) : (
          <Artwork image={null} shape={shape} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm text-ink-dim md:w-full md:flex-none [&_svg]:size-4">
        {children}
      </div>
      {links ? (
        <div className="flex basis-full flex-wrap items-center gap-2 md:basis-auto">{links}</div>
      ) : null}
      {art ? (
        <ImageWindow
          name={title}
          images={[{ src: artLarge ?? art }]}
          at={zoomed ? 0 : null}
          onAt={(at) => setZoomed(at !== null)}
        />
      ) : null}
    </>
  )
}

/** A line under the date, its icon first: the kind of release, the library holding it. */
export function SideLine({
  icon: Icon,
  className,
  children,
}: {
  icon: LucideIcon
  className?: string
  children: React.ReactNode
}) {
  return (
    <p className={cn('flex items-center gap-2', className)}>
      <Icon className="shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  )
}

export function MediaHead({
  title,
  library = null,
  meta,
  tagline,
}: {
  title: string
  /** The Radarr or Sonarr library holding it, which colours the title. */
  library?: Library | null
  /** One line of facts. Empty parts are dropped. */
  meta: (string | number | null | undefined | false)[]
  tagline?: string | null
}) {
  const line = meta.filter(Boolean).join(', ')
  return (
    <div className="space-y-2">
      <h3 className="text-xl leading-tight font-semibold tracking-tight text-balance text-ink md:text-2xl">
        <span className={library ? LIBRARY_CLASS[library] : undefined}>{title}</span>
      </h3>
      {line ? <p className="text-base text-ink-dim">{line}</p> : null}
      {tagline ? <p className="text-lg text-ink italic">{tagline}</p> : null}
    </div>
  )
}

/**
 * Images at the size of the window, over the one they were opened from: one at a time, the
 * others under it. The arrow keys step through them.
 */
export function ImageWindow({
  name,
  images,
  at,
  onAt,
}: {
  name: string
  images: { src: string; thumb?: string; name?: string }[]
  /** The one shown, null while closed. */
  at: number | null
  onAt: (at: number | null) => void
}) {
  const shown = at === null ? undefined : images[at]
  const step = (by: number) =>
    at === null ? undefined : onAt((at + by + images.length) % images.length)
  const label = shown?.name || name
  const many = images.length > 1
  return (
    <Dialog open={shown !== undefined} onOpenChange={(next) => (next ? undefined : onAt(null))}>
      <DialogContent
        className={WINDOW}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}
      >
        <DialogBar
          icon={ImageIcon}
          title={many && at !== null ? `${label}, ${at + 1} of ${images.length}` : label}
          onBack={() => onAt(null)}
        />
        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
          {shown ? (
            <img
              src={imageSrc(shown.src)}
              alt={label}
              className="max-h-full max-w-full object-contain"
            />
          ) : null}
          {many ? (
            <>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous"
                onClick={() => step(-1)}
                className="absolute left-3 bg-surface max-md:size-11 dark:bg-surface"
              >
                <ArrowLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next"
                onClick={() => step(1)}
                className="absolute right-3 bg-surface max-md:size-11 dark:bg-surface"
              >
                <ArrowRight />
              </Button>
            </>
          ) : null}
        </div>
        {many ? (
          <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-line bg-raised px-4 py-3">
            {images.map((image, i) => (
              <button
                key={image.src}
                type="button"
                aria-label={image.name || `Picture ${i + 1}`}
                aria-current={i === at}
                onClick={() => onAt(i)}
                className={cn(
                  'h-12 shrink-0 overflow-hidden rounded-md border-2 first:ml-auto last:mr-auto',
                  i === at ? 'border-accent' : 'border-transparent',
                )}
              >
                <img
                  src={imageSrc(image.thumb ?? image.src)}
                  alt=""
                  loading="lazy"
                  className="h-full w-auto"
                />
              </button>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Something more in the window under its own small heading: screenshots, seasons, issues. */
export function Part({
  title,
  count,
  action,
  children,
}: {
  title: string
  count?: number
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex min-h-8 items-center gap-2">
        <h4 className="text-xs font-semibold tracking-wider text-ink-dim uppercase">{title}</h4>
        {count ? <span className="text-xs font-semibold text-accent">{count}</span> : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

export function Facts({ children }: { children: React.ReactNode }) {
  return (
    <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm md:grid-cols-[6.5rem_minmax(0,1fr)]">
      {children}
    </dl>
  )
}

const CHIP =
  'inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-line-strong bg-raised px-2.5 text-sm whitespace-nowrap max-md:h-11 max-md:px-3.5'

/** How many of a fact's values show before the rest is asked for. */
const FACTS_SHOWN = 8

/** A fact as its label and a chip for each value, past the first few behind a last chip. */
function FactRow({ label, children }: { label: string; children: React.ReactNode[] }) {
  const [all, setAll] = useState(false)
  // One more is shown rather than a chip saying there is one.
  const cut = !all && children.length > FACTS_SHOWN + 1
  return (
    <>
      <dt className="pt-1 text-ink-dim max-md:pt-3">{label}</dt>
      {/* Relative so the keyboard only buttons after each name, absolute, stay by it. */}
      <dd className="relative flex min-w-0 flex-wrap items-center gap-1.5">
        {cut ? children.slice(0, FACTS_SHOWN) : children}
        {cut ? (
          <button
            type="button"
            onClick={() => setAll(true)}
            className={cn(CHIP, 'text-ink-dim hover:text-ink')}
          >
            {children.length - FACTS_SHOWN} more
          </button>
        ) : null}
      </dd>
    </>
  )
}

export function Fact({ label, value }: { label: string; value?: string[] | null }) {
  if (!value?.length) return null
  return (
    <FactRow label={label}>
      {[...new Set(value)].map((one) => (
        <span key={one} className={cn(CHIP, 'text-ink')}>
          <span className="truncate">{one}</span>
        </span>
      ))}
    </FactRow>
  )
}

/**
 * A fact naming what releases come from: developers, a cast, authors. Each name opens its
 * favourite's window in place of this one, its star filled while it is one. Hovering it adds or
 * removes it, or always hides or shows it, and a right click offers the favourite's own menu.
 */
export function FavouriteFact({
  label,
  category,
  kind,
  refs,
}: {
  label: string
  category: FavouriteCategory
  kind: FavouriteKind
  refs?: Ref[] | null
}) {
  if (!refs?.length) return null
  return (
    <FactRow label={label}>
      {refs.map((ref) => (
        <FavouriteName key={ref.id} entity={{ category, kind, id: ref.id }} name={ref.name} />
      ))}
    </FactRow>
  )
}

/** Dialogs that name an item, closed when a favourite opens so only one is ever up. */
const ITEM_PARAMS = ['game', 'title', 'book', 'comic']

function FavouriteName({
  entity,
  name,
}: {
  entity: Pick<Entity, 'category' | 'kind' | 'id'>
  name: string
}) {
  const [params] = useSearchParams()
  const { favourite, loaded, toggle } = useFavourite(entity)
  const popped = usePop(favourite, toggle.isPending)
  const filter = useMakerFilter(entity)
  const navigate = useNavigate()
  const next = new URLSearchParams(params)
  for (const key of ITEM_PARAMS) next.delete(key)
  const to = withParam(next, 'favourite', favouriteParam(entity))
  const star = (props: { className?: string }) => (
    <button
      type="button"
      aria-label={favourite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      disabled={!loaded || toggle.isPending}
      onClick={() => toggle.mutate()}
      className={cn('inline-flex items-center gap-1.5 focus-visible:outline-none', props.className)}
    >
      <Star
        key={popped.key}
        className={cn('size-3.5 text-star', favourite && 'fill-star', popped.className)}
      />
      Favourite
    </button>
  )
  const filtering = (mode: MakerMode, props: { className?: string }) => (
    <button
      key={mode}
      type="button"
      aria-pressed={filter.mode === mode}
      disabled={!filter.loaded || filter.set.isPending}
      onClick={() => filter.set.mutate(mode)}
      className={cn(
        'inline-flex items-center gap-1.5 focus-visible:outline-none',
        filter.mode === mode && 'text-accent',
        props.className,
      )}
    >
      {mode === 'hide' ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      {mode === 'hide' ? 'Always hide' : 'Always show'}
    </button>
  )
  return (
    <>
      <ContextMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <ContextMenuTrigger asChild>
              <Link to={to} className={cn(CHIP, 'text-ink hover:border-ink-faint')}>
                <Star
                  aria-hidden
                  className={cn(
                    'size-3.5 shrink-0',
                    favourite ? 'fill-star text-star' : 'text-ink-dim',
                  )}
                />
                <span className="truncate">{name}</span>
              </Link>
            </ContextMenuTrigger>
          </TooltipTrigger>
          <TooltipContent className="flex flex-col divide-y divide-line p-0">
            {star({ className: 'px-2.5 py-1.5 hover:bg-accent-bg' })}
            {filtering('hide', { className: 'px-2.5 py-1.5 hover:bg-accent-bg' })}
            {filtering('show', { className: 'px-2.5 py-1.5 hover:bg-accent-bg' })}
          </TooltipContent>
        </Tooltip>
        <ContextMenuContent className="min-w-52">
          <ContextMenuItem onSelect={() => void navigate(to)}>
            <SquareArrowOutUpRight />
            Open
          </ContextMenuItem>
          <ContextMenuSeparator />
          <FavouriteMenu entity={{ ...entity, url: null }} />
        </ContextMenuContent>
      </ContextMenu>
      {/* A tooltip is out of reach of the keyboard, so the same action follows the name. */}
      {star({
        className:
          'sr-only text-xs focus-visible:not-sr-only focus-visible:ml-1 focus-visible:text-ink',
      })}
      {(['hide', 'show'] as const).map((mode) =>
        filtering(mode, {
          className:
            'sr-only text-xs focus-visible:not-sr-only focus-visible:ml-1 focus-visible:text-ink',
        }),
      )}
    </>
  )
}

export function OutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(CHIP, 'text-ink hover:border-ink-faint')}
    >
      <span className="truncate">{children}</span>
      <ExternalLink className="size-3 shrink-0" />
    </a>
  )
}

export function Summary({ children }: { children: React.ReactNode }) {
  return (
    <p className="max-w-[68ch] text-base leading-relaxed whitespace-pre-line text-ink">
      {children}
    </p>
  )
}

/** The footer bar: what Robin is doing with the item and why it monitors it, then the actions. */
export function MediaFooter({
  status,
  children,
}: {
  status?: { state: State; text: React.ReactNode; origin?: Origin | null } | null
  children: React.ReactNode
}) {
  return (
    <DialogFooter>
      <div className="mr-auto flex min-w-0 flex-1 items-center gap-2 text-sm max-md:basis-full md:min-w-60">
        {status ? <StateIcon state={status.state} /> : <EyeOff className="size-4 text-ink-dim" />}
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <span className="font-medium text-ink">{status?.text ?? 'Not monitored'}</span>
          {status?.origin !== undefined ? <OriginNote origin={status.origin} /> : null}
        </div>
      </div>
      {children}
    </DialogFooter>
  )
}

/** Why Robin monitors an item: your own Monitor, a favourite, opening it while it is one, or the
 * library holding it. */
function OriginNote({ origin }: { origin: Origin | null }) {
  const [params] = useSearchParams()
  const favourites = useFavourites()
  if (origin === null) return <span className="text-ink-dim">Monitored from you</span>
  if (origin.kind !== 'favourite') {
    const app = origin.kind === 'suwayomi' ? 'Suwayomi' : LIBRARY_NAME[origin.kind]
    return <span className="text-ink-dim">Monitored from {app}</span>
  }
  const star = favourites.data?.find((f) => f.id === origin.id)
  const name = (
    <>
      <Star className="size-3 fill-star text-star" />
      {origin.name ?? 'a favourite'}
    </>
  )
  const next = new URLSearchParams(params)
  for (const key of ITEM_PARAMS) next.delete(key)
  return (
    <span className="flex min-w-0 items-center gap-1 text-ink-dim">
      Monitored from
      {star ? (
        <Link
          to={withParam(next, 'favourite', favouriteParam({ ...star, id: star.source_id }))}
          className="inline-flex min-w-0 items-center gap-1 text-ink hover:text-accent"
        >
          {name}
        </Link>
      ) : (
        name
      )}
    </span>
  )
}

/**
 * Counting down to the item on Home, in every dialog's actions, while its release day is
 * today or ahead.
 */
export function CountdownButton({ target }: { target: CountdownTarget }) {
  const add = useAddCountdown()
  if (!ahead(target.date)) return null
  return (
    <Button variant="outline" onClick={() => add.mutate(target)} disabled={add.isPending}>
      {add.isPending ? <Spinner className="size-4" /> : <Hourglass className="size-4" />}
      Count down
    </Button>
  )
}

/**
 * Every dialog's main action, the same in every category: Monitor, then Stop monitoring once
 * the item is. Without `onStop` a monitored item offers nothing here. `choices` are radio
 * items picking what is monitored, attached to the button as a split button's menu.
 */
export function MonitorButton({
  monitored,
  pending = false,
  disabled = false,
  onMonitor,
  onStop,
  choices,
}: {
  monitored: boolean
  pending?: boolean
  disabled?: boolean
  onMonitor: () => void
  onStop?: () => void
  choices?: React.ReactNode
}) {
  const popped = usePop(monitored, pending)
  if (monitored && !onStop) return null
  const button = monitored ? (
    <Button
      variant="outline"
      onClick={onStop}
      disabled={pending || disabled}
      className="hover:text-bad"
    >
      {pending ? (
        <Spinner className="size-4" />
      ) : (
        <EyeOff key={popped.key} className={cn('size-4', popped.className)} />
      )}
      Stop monitoring
    </Button>
  ) : (
    <Button onClick={onMonitor} disabled={pending || disabled}>
      {pending ? (
        <Spinner className="size-4" />
      ) : (
        <Eye key={popped.key} className={cn('size-4', popped.className)} />
      )}
      Monitor
    </Button>
  )
  if (!choices) return button
  return (
    <ButtonGroup>
      {button}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={monitored ? 'outline' : 'default'}
            size="icon"
            disabled={pending}
            aria-label="Choose what to monitor"
            className={cn('max-md:w-11', !monitored && 'border-l! border-l-black/30')}
          >
            <ChevronDown className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          {choices}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
