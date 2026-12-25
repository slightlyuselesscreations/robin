import {
  Check,
  CircleCheck,
  Eye,
  Hourglass,
  SquareArrowOutUpRight,
  Star,
  TriangleAlert,
} from 'lucide-react'
import { useAddCountdown } from '@/lib/countdowns'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Mark } from '@/components/Mark'
import { Clip, FlyingLogo, StatusGlyph, Tip } from '@/components/Page'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { LIBRARY_CLASS } from '@/lib/arr'
import { LIBRARY_NAME, STATE_LABEL, type Library, type View, imageSrc } from '@/lib/api'
import type { Item, PlatformTag, Shape, Status } from '@/lib/items'
import { riseAt } from '@/lib/motion'
import { ahead, cn } from '@/lib/utils'

const ASPECT: Record<Shape, string> = { poster: 'aspect-[3/4]', cover: 'aspect-[2/3]' }

/**
 * Artwork in its category shape, with whatever `children` lay over it. The edge is drawn by
 * an overlay, because an inset ring on the box itself paints under the image.
 */
export function Artwork({
  image,
  shape,
  className,
  children,
}: {
  image: string | null
  shape: Shape
  className?: string
  children?: React.ReactNode
}) {
  // An image that fails to load, as a slow Suwayomi's covers do, shows the robin instead.
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-card bg-raised',
        'after:pointer-events-none after:absolute after:inset-0 after:rounded-card after:ring-1 after:ring-ink/6 after:ring-inset',
        ASPECT[shape],
        className,
      )}
    >
      {image && failed !== image ? (
        <img
          src={imageSrc(image)}
          alt=""
          loading="lazy"
          onError={() => setFailed(image)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-ink-dim">
          <Mark mono className="w-1/2 max-w-24 opacity-50" />
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * A right click on an item: open it, then whatever its category offers. The menu's own items
 * are mounted only while it is open.
 */
function ItemMenu({ item, children }: { item: Item; children: React.ReactElement }) {
  const navigate = useNavigate()
  const countdown = useAddCountdown()
  const counted = item.countdown && ahead(item.countdown.date) ? item.countdown : null
  if (!item.menu && !counted) return children
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">
        <ContextMenuItem onSelect={() => void navigate(item.to)}>
          <SquareArrowOutUpRight />
          Open
        </ContextMenuItem>
        {counted ? (
          <ContextMenuItem onSelect={() => countdown.mutate(counted)}>
            <Hourglass />
            Countdown
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator className="last:hidden" />
        {item.menu}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The favourite an item comes from: a star right of its name, naming it on hover. */
export function FavouriteStar({ name }: { name: string }) {
  return (
    <Tip content={`Favourite: ${name}`}>
      <Star aria-label={`Favourite: ${name}`} className="size-3.5 shrink-0 fill-star text-star" />
    </Tip>
  )
}

/** A title, in the colour of the Radarr or Sonarr library holding it. */
export function TitleText({
  library,
  className,
  children,
}: {
  library: Library | null
  className?: string
  children: React.ReactNode
}) {
  return (
    <Clip className={className}>
      {/* On the text alone, so it wins over the ink colour the line is given. */}
      {library ? (
        <span className={LIBRARY_CLASS[library]}>
          <CircleCheck className="mr-1 inline size-3.5 align-[-0.15em]" />
          {children}
        </span>
      ) : (
        children
      )}
      {library ? <span className="sr-only">, in {LIBRARY_NAME[library]}</span> : null}
    </Clip>
  )
}

/** The title and its favourite star on one line, after the status glyph where `glyph`. */
function Title({
  item,
  glyph = true,
  className,
}: {
  item: Item
  glyph?: boolean
  className?: string
}) {
  return (
    <div className="flex items-center gap-1.5">
      {glyph && item.status ? <StatusGlyph status={item.status} /> : null}
      <TitleText
        library={item.library}
        className={cn('leading-tight font-medium text-ink', className)}
      >
        {item.title}
      </TitleText>
      {item.favourite ? <FavouriteStar name={item.favourite} /> : null}
    </div>
  )
}

/**
 * The release tag. A film's digital release, or a show, names its platform instead, cut to
 * fit. A film's tooltip carries the whole name and the date, a show's the whole name only
 * once it is cut. A tag with a `tip` says it on hover, a book's series and its place in it.
 */
export function ReleaseTag({
  tag,
  tip,
  platform,
  className,
}: {
  tag?: string | null
  tip?: string | null
  platform?: PlatformTag | null
  className?: string
}) {
  const style = 'min-w-0 truncate font-mono text-2xs font-semibold uppercase text-tag'
  if (platform && !platform.detail)
    return <Clip className={cn(style, 'max-w-28 shrink-[4]', className)}>{platform.name}</Clip>
  if (platform)
    return (
      <Tip
        content={
          <>
            <span className="block font-medium">{platform.name}</span>
            {platform.detail ? <span className="block text-ink-dim">{platform.detail}</span> : null}
          </>
        }
      >
        <span className={cn(style, 'max-w-28 shrink-[4]', className)}>{platform.name}</span>
      </Tip>
    )
  if (!tag) return null
  const shown = <span className={cn(style, className)}>{tag}</span>
  return tip ? <Tip content={tip}>{shown}</Tip> : shown
}

/** The meta line, with the release tag held against its far end, or `stacked` under it. */
function Meta({
  item,
  stacked = false,
  className,
}: {
  item: Item
  stacked?: boolean
  className?: string
}) {
  if (!item.meta && !item.tag && !item.platform) return null
  return (
    <div
      className={cn(
        'flex gap-x-2 text-xs text-ink-dim',
        stacked ? 'flex-col' : 'items-baseline',
        className,
      )}
    >
      {/* A date is whole, the tag gives way first. */}
      {item.meta ? (
        <Clip className={cn(!stacked && (item.tag || item.platform) && 'shrink-0')}>
          {item.meta}
        </Clip>
      ) : null}
      <ReleaseTag
        tag={item.tag}
        tip={item.tagTip}
        platform={item.platform}
        className={cn(!stacked && 'ml-auto')}
      />
    </div>
  )
}

const toneClass = (tone?: 'good' | 'bad') =>
  tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : undefined

/** The corner of a cover that says it is monitored, or that it went out. */
function Corner({ status }: { status: Status }) {
  const found = status.state === 'found'
  const Icon = found ? Check : status.state === 'error' ? TriangleAlert : Eye
  const label = found || status.state === 'error' ? STATE_LABEL[status.state] : 'Monitored'
  return (
    // A tap opens the card, so on a touch screen the label is only read out.
    <Tip
      when={() => window.matchMedia('(hover: hover)').matches}
      content={[label, ...(status.detail ?? [])].filter(Boolean).join('. ')}
    >
      <span
        role="img"
        aria-label={label}
        className={cn(
          'absolute right-0 bottom-0 z-1 flex size-9 items-end justify-end rounded-tl-full pr-1.5 pb-1.5',
          found
            ? 'bg-[#3fa87a] text-[#04140c]'
            : status.state === 'error'
              ? 'bg-destructive text-destructive-foreground'
              : 'bg-primary text-primary-foreground',
        )}
      >
        <Icon className="size-3.5" strokeWidth={2.25} />
      </span>
    </Tip>
  )
}

/** `compact` is for a panel that names the state itself: small covers, the tag under the date. */
export function MediaCard({
  item,
  compact = false,
  i = 0,
}: {
  item: Item
  compact?: boolean
  /** Its place in the wave its grid rises in as it is first drawn. */
  i?: number
}) {
  return (
    <ItemMenu item={item}>
      <Link to={item.to} className="group block min-w-0 rounded-card focus-visible:outline-accent">
        <div className="rise" style={riseAt(i, 20)}>
          <Artwork image={item.image} shape={compact ? 'cover' : item.shape}>
            {item.status && !compact ? <Corner status={item.status} /> : null}
          </Artwork>
          <div className="mt-2">
            <Title item={item} glyph={false} className="text-sm" />
            <Meta item={item} stacked={compact} className="max-md:[&>:nth-child(2)]:hidden" />
          </div>
        </div>
      </Link>
    </ItemMenu>
  )
}

const GRID = 'grid grid-cols-3 gap-x-3 gap-y-4 p-3 md:gap-x-4 md:p-4'
const COLUMNS = 'md:grid-cols-[repeat(auto-fill,minmax(130px,1fr))]'
const COLUMNS_COMPACT = 'md:grid-cols-[repeat(auto-fill,minmax(98px,1fr))]'

/** Cards in a grid. With `rows` only that many show, until the button under them shows all. */
function MediaGrid({
  items,
  compact = false,
  rows,
}: {
  items: Item[]
  compact?: boolean
  rows?: number
}) {
  const grid = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(0)
  const [all, setAll] = useState(false)

  useLayoutEffect(() => {
    const el = grid.current
    if (!rows || !el) return
    const count = () => setColumns(getComputedStyle(el).gridTemplateColumns.split(' ').length)
    count()
    const seen = new ResizeObserver(count)
    seen.observe(el)
    return () => seen.disconnect()
  }, [rows])

  const most = rows ? rows * (columns || 3) : items.length
  return (
    <>
      <div ref={grid} className={cn(GRID, compact ? COLUMNS_COMPACT : COLUMNS)}>
        {/* The wave starts over every 24 cards, so a page appended below rises at once. */}
        {(all ? items : items.slice(0, most)).map((item, i) => (
          <MediaCard key={item.key} item={item} compact={compact} i={i % 24} />
        ))}
      </div>
      {items.length > most ? (
        <MoreButton onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </MoreButton>
      ) : null}
    </>
  )
}

/** The full width button under a list or a grid that shows only its start. */
export function MoreButton(props: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className="flex min-h-[2.625rem] w-full items-center justify-center border-t border-line text-sm font-medium text-ink-dim hover:text-ink max-md:min-h-12"
      {...props}
    />
  )
}

/** A compact row: a small cover, then title, meta and every field on one line. */
function CompactList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.key} className="flex items-center">
          <ItemMenu item={item}>
            <Link
              to={item.to}
              className="group flex min-w-0 flex-1 items-center gap-3 px-4 py-2 transition-colors hover:bg-raised/50 focus-visible:outline-accent"
            >
              <Artwork image={item.image} shape={item.shape} className="w-8 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-4">
                <div className="min-w-0 md:w-64 md:max-w-[40%] md:shrink-0">
                  <Title item={item} className="text-sm" />
                </div>
                <Meta item={item} className="min-w-0 flex-1 font-mono" />
                {item.fields?.map((field) =>
                  field.value ? (
                    <span key={field.label} className="shrink-0 text-2xs text-ink-dim">
                      {field.label}{' '}
                      <span className={cn('text-ink-dim', toneClass(field.tone))}>
                        {field.value}
                      </span>
                    </span>
                  ) : null,
                )}
              </div>
            </Link>
          </ItemMenu>
          {item.action ? (
            <div className="min-w-10 shrink-0 pr-2 max-md:min-w-13">{item.action}</div>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

function MediaList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.key}>
          <ItemMenu item={item}>
            <Link
              to={item.to}
              className="group flex gap-4 px-4 py-3 transition-colors hover:bg-raised/50 focus-visible:outline-accent"
            >
              <Artwork image={item.image} shape={item.shape} className="w-16 shrink-0 self-start" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="space-y-0.5">
                  <Title item={item} className="text-base" />
                  <Meta item={item} className="text-xs" />
                </div>
                {item.fields?.some((f) => f.value) ? (
                  <dl className="space-y-1">
                    {item.fields.map((field) =>
                      field.value ? (
                        <div key={field.label} className="flex gap-3 text-sm">
                          <dt className="w-20 shrink-0 text-ink-dim">{field.label}</dt>
                          <dd className="min-w-0 flex-1">
                            <Clip
                              className={cn(
                                'text-ink-dim',
                                field.mono && 'font-mono text-2xs leading-5',
                                field.tone === 'good' && 'text-good',
                                field.tone === 'bad' && 'text-bad',
                              )}
                            >
                              {field.value}
                            </Clip>
                          </dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                ) : null}
              </div>
            </Link>
          </ItemMenu>
        </li>
      ))}
    </ul>
  )
}

function MediaTable({ items, metaLabel }: { items: Item[]; metaLabel?: string }) {
  // Items of several categories have fields of their own, each a column once any item fills it.
  const columns = [
    ...new Set(items.flatMap((i) => i.fields?.filter((f) => f.value).map((f) => f.label) ?? [])),
  ]
  return (
    <Table className="text-sm">
      <TableHeader>
        <TableRow className="border-line hover:bg-transparent">
          <TableHead className="w-full min-w-44 px-4 text-ink-dim">Title</TableHead>
          {metaLabel ? <TableHead className="px-3 text-ink-dim">{metaLabel}</TableHead> : null}
          {columns.map((label) => (
            <TableHead key={label} className="px-3 text-ink-dim last:pr-4">
              {label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <ItemMenu key={item.key} item={item}>
            <TableRow className="border-line/60 hover:bg-raised/50">
              <TableCell className="max-w-0 px-4">
                <div className="flex items-center gap-1.5">
                  {item.status ? <StatusGlyph status={item.status} /> : null}
                  <Link to={item.to} className="min-w-0 text-ink hover:text-accent">
                    <TitleText library={item.library}>{item.title}</TitleText>
                  </Link>
                  {item.favourite ? <FavouriteStar name={item.favourite} /> : null}
                </div>
              </TableCell>
              {metaLabel ? (
                <TableCell className="max-w-64 px-3 text-ink-dim">
                  <div className="flex items-baseline gap-3">
                    <Clip>{item.meta}</Clip>
                    <ReleaseTag
                      tag={item.tag}
                      tip={item.tagTip}
                      platform={item.platform}
                      className="ml-auto"
                    />
                  </div>
                </TableCell>
              ) : null}
              {columns.map((label) => {
                const field = item.fields?.find((f) => f.label === label)
                return (
                  <TableCell
                    key={label}
                    className={cn(
                      'max-w-64 px-3 text-ink-dim last:pr-4',
                      field?.mono && 'font-mono text-2xs',
                      toneClass(field?.tone),
                    )}
                  >
                    <Clip>{field?.value ?? '-'}</Clip>
                  </TableCell>
                )
              })}
            </TableRow>
          </ItemMenu>
        ))}
      </TableBody>
    </Table>
  )
}

/**
 * Items in the chosen view, meant to sit inside a `Section` panel. `compact` is for smaller
 * covers, and in a list for the same few facts on one line each.
 */
export function Items({
  items,
  view,
  metaLabel,
  compact = false,
  rows,
}: {
  items: Item[]
  view: View
  /** The table column the meta line goes in. Without one the table has no such column. */
  metaLabel?: string
  compact?: boolean
  /** How many rows of covers to show before the rest is asked for. */
  rows?: number
}) {
  if (view === 'list') return compact ? <CompactList items={items} /> : <MediaList items={items} />
  if (view === 'table') return <MediaTable items={items} metaLabel={metaLabel} />
  return <MediaGrid items={items} compact={compact} rows={rows} />
}

/** The robin in flight beside a line, over a grid on its way or one still to come. */
export function FlightNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2.5 px-4 py-3 text-sm text-ink-dim">
      <FlyingLogo small />
      {children}
    </div>
  )
}

/** The robin in flight over a grid on its way. */
export function GridLoading() {
  return <FlightNotice>The grid is loading, please keep flying</FlightNotice>
}

export function Skeletons({ shape, count }: { shape: Shape; count: number }) {
  return (
    <div className="rounded-card border border-line bg-surface shadow-raised">
      <GridLoading />
      <div className={cn(GRID, COLUMNS)}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i}>
            <Skeleton className={cn('rounded-card bg-raised', ASPECT[shape])} />
            <Skeleton className="mt-2 h-3 w-4/5 rounded-sm bg-raised" />
            <Skeleton className="mt-1.5 h-2.5 w-8 rounded-sm bg-raised" />
          </div>
        ))}
      </div>
    </div>
  )
}
