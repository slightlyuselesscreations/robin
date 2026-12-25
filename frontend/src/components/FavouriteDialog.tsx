import { useQuery } from '@tanstack/react-query'
import { Star, StarOff, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

import { BookMenu, ComicMenu, FavouriteMenu, GameMenu, ScreenMenu } from '@/components/ItemMenus'
import { Items } from '@/components/MediaCard'
import {
  MediaBar,
  MediaBody,
  MediaDialog,
  MediaHead,
  MediaSide,
  MediaWait,
  OutLink,
  Part,
  SideLine,
} from '@/components/MediaDialog'
import { Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  type Book,
  type Comic,
  type Entity,
  type FavouriteCategory,
  type Game,
  type ScreenTitle,
  type View,
  LIBRARY_NAME,
  api,
} from '@/lib/api'
import { CATEGORY, useSettings } from '@/lib/categories'
import {
  KINDS,
  KIND_ICON,
  KIND_LABEL,
  SOURCE,
  favouriteParam,
  findFavourite,
  useFavourite,
  useMakerFilter,
  useFavourites,
} from '@/lib/favourites'
import { askArrRemove, heldOf, useLibrary } from '@/lib/arr'
import {
  type Item,
  bookItem,
  bookRemindersOf,
  calendarDay,
  comicItem,
  comicMonitorOf,
  entityItem,
  gameItem,
  screenItem,
} from '@/lib/items'
import { withParam } from '@/lib/params'
import { usePop } from '@/lib/motion'
import { cn, isoDay } from '@/lib/utils'

/**
 * What a search found that releases come from, one panel per kind, each opening its dialog.
 * Shown under the titles a category's search found.
 */
export function FavouriteSections({
  category,
  entities,
  view,
  title,
}: {
  category: FavouriteCategory
  entities: Entity[]
  view: View
  /** In place of each kind's own heading, for a list narrowed to one. */
  title?: string
}) {
  const [params] = useSearchParams()
  const favourites = useFavourites()
  const starred = (e: Entity) => findFavourite(favourites.data, e) !== null
  return KINDS[category].map((kind) => {
    const found = entities.filter((e) => e.kind === kind)
    if (!found.length) return null
    return (
      <Section
        key={kind}
        title={title ?? KIND_LABEL[kind]}
        icon={KIND_ICON[kind]}
        count={found.length}
      >
        <Items
          view={view}
          items={found.map((e) => ({
            ...entityItem(e, withParam(params, 'favourite', favouriteParam(e)), starred(e)),
            menu: <FavouriteMenu entity={e} />,
          }))}
        />
      </Section>
    )
  })
}

/** One favourite, `?favourite=<category>-<kind>-<id>`, with what it has coming. */
export function FavouriteDialog({
  open,
  onClose,
}: {
  open: Pick<Entity, 'category' | 'kind' | 'id'> | null
  onClose: () => void
}) {
  return (
    <MediaDialog open={open !== null} onClose={onClose}>
      {open ? <Body open={open} /> : null}
    </MediaDialog>
  )
}

function Body({ open }: { open: Pick<Entity, 'category' | 'kind' | 'id'> }) {
  const detail = useQuery({
    queryKey: ['favourite', open.category, open.kind, open.id],
    queryFn: () => api.favourite(open.category, open.kind, open.id),
    staleTime: 10 * 60_000,
  })
  const mine = findFavourite(useFavourites().data, open)
  const Icon = KIND_ICON[open.kind]
  if (!detail.data)
    return (
      <MediaWait
        icon={Icon}
        title={mine?.name ?? 'Favourite'}
        source={SOURCE[open.category]}
        query={detail}
      />
    )
  const { entity, releases } = detail.data
  return (
    <>
      <MediaBar icon={Icon} title={entity.name} />
      <MediaBody
        side={
          <MediaSide
            art={entity.image}
            shape="cover"
            title={entity.name}
            links={
              entity.url ? <OutLink href={entity.url}>{SOURCE[entity.category]}</OutLink> : null
            }
          >
            {mine ? (
              <p className="text-lg font-medium text-ink">
                Favourite since {calendarDay(isoDay(new Date(mine.created_at)))}
              </p>
            ) : null}
            <SideLine icon={Icon}>{entity.meta}</SideLine>
            <SideLine icon={CATEGORY[entity.category].icon}>
              {CATEGORY[entity.category].label}
            </SideLine>
            <Filters entity={entity} />
          </MediaSide>
        }
      >
        <MediaHead
          title={entity.name}
          meta={[
            releases.length ? `${releases.length} on the way` : 'Nothing coming yet',
            mine?.monitored && `${mine.monitored} monitored`,
          ]}
        />
        {releases.length ? (
          <Part
            title="Coming"
            count={releases.length}
            action={
              entity.category === 'screens' ? (
                <RemoveHeld releases={releases as ScreenTitle[]} />
              ) : null
            }
          >
            <div className="overflow-hidden rounded-card border border-line">
              <Releases category={entity.category} releases={releases} />
            </div>
          </Part>
        ) : null}
      </MediaBody>
      <Footer entity={entity} />
    </>
  )
}

/** Always hiding or always showing everything it made. One turns the other off. */
function Filters({ entity }: { entity: Entity }) {
  const filter = useMakerFilter(entity)
  return (
    <div className="mt-2 space-y-3">
      {(['show', 'hide'] as const).map((mode) => (
        <label key={mode} className="flex items-center gap-3 max-md:min-h-11">
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-ink">
              {mode === 'hide' ? 'Always hide' : 'Always show'}
            </span>
            <span className="block text-xs text-ink-dim">
              {mode === 'hide' ? 'Never on any page' : 'Even when a filter hides it'}
            </span>
          </span>
          <Switch
            checked={filter.mode === mode}
            disabled={!filter.loaded || filter.set.isPending}
            onCheckedChange={() => filter.set.mutate(mode)}
          />
        </label>
      ))}
    </div>
  )
}

/** What a favourite has coming, as its category lists it. Each opens its own dialog. */
function Releases({
  category,
  releases,
}: {
  category: FavouriteCategory
  releases: (Game | ScreenTitle | Book | Comic)[]
}) {
  const [params] = useSearchParams()
  const comics = useQuery({
    queryKey: ['comics-monitored'],
    queryFn: api.monitoredComics,
    enabled: category === 'comics',
  })
  const screenReminders = useQuery({ queryKey: ['screen-reminders'], queryFn: api.reminders })
  const inLibrary = useLibrary()
  const bookReminders = useQuery({ queryKey: ['book-reminders'], queryFn: api.bookReminders })
  // Opening a release closes this dialog, so the release's own opens alone.
  const open = (key: string, value: string | number) => {
    const next = new URLSearchParams(params)
    next.delete('favourite')
    return withParam(next, key, value)
  }
  let items: Item[]
  if (category === 'games') {
    items = (releases as Game[]).map((g) => ({
      ...gameItem(g, open('game', g.igdb_id)),
      menu: (
        <GameMenu
          igdbId={g.igdb_id}
          released={g.first_release_date}
          platforms={g.platforms}
          url={g.url}
        />
      ),
    }))
  } else if (category === 'comics') {
    items = (releases as Comic[]).map((c) => ({
      ...comicItem(c, open('comic', c.id), comicMonitorOf(comics.data, c), c.date ?? undefined),
      menu: <ComicMenu comic={c} week={c.date ?? undefined} />,
    }))
  } else if (category === 'screens') {
    items = (releases as ScreenTitle[]).map((t) => ({
      ...screenItem(
        t,
        open('title', `${t.kind}-${t.id}`),
        new Map(),
        (screenReminders.data ?? []).filter((r) => r.kind === t.kind && r.tmdb_id === t.id),
        inLibrary(`${t.kind}-${t.id}`),
      ),
      menu: <ScreenMenu kind={t.kind} id={t.id} />,
      action: <RemoveHeld releases={[t]} />,
    }))
  } else {
    items = (releases as Book[]).map((b) => ({
      ...bookItem(b, open('book', b.id), bookRemindersOf(b, bookReminders.data ?? [])),
      menu: <BookMenu id={b.id} />,
    }))
  }
  return <Items view="list" compact metaLabel="Release" items={items} />
}

/**
 * Removing from Radarr or Sonarr what of `releases` either holds: one title on its row, every
 * one of them in the header. Left out while neither holds any.
 */
function RemoveHeld({ releases }: { releases: ScreenTitle[] }) {
  const held = heldOf(useLibrary(), releases)
  if (!held.length) return null
  const apps = [...new Set(held.map((t) => LIBRARY_NAME[t.library]))].join(' and ')
  if (releases.length === 1)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => askArrRemove(held)}
            aria-label={`Remove from ${apps}`}
            className="size-8 text-ink-dim hover:text-bad max-md:size-11"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Remove from {apps}</TooltipContent>
      </Tooltip>
    )
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => askArrRemove(held)}
      className="text-bad max-md:h-11"
    >
      <Trash2 />
      Remove {held.length} from {apps}
    </Button>
  )
}

/** The window's action: star it, or unstar it once it is a favourite. */
function Footer({ entity }: { entity: Entity }) {
  const { favourite, loaded, toggle } = useFavourite(entity)
  const popped = usePop(favourite, toggle.isPending)
  const settings = useSettings().data
  const monitors = settings?.[MONITORS[entity.category]]
  return (
    <DialogFooter>
      <div className="mr-auto flex min-w-0 flex-1 items-center gap-2 text-sm max-md:basis-full md:min-w-60">
        <Star
          className={cn('size-4 shrink-0', favourite ? 'fill-star text-star' : 'text-ink-dim')}
        />
        <span className="font-medium text-ink">
          {favourite ? 'A favourite' : 'Not a favourite'}
        </span>
        {favourite && monitors ? (
          <span className="text-ink-dim">New titles are monitored for you</span>
        ) : null}
      </div>
      <Button
        variant={favourite ? 'outline' : 'default'}
        onClick={() => toggle.mutate()}
        disabled={!loaded || toggle.isPending}
        className={cn(favourite && 'hover:text-bad')}
      >
        {toggle.isPending ? (
          <Spinner />
        ) : favourite ? (
          <StarOff key={popped.key} className={popped.className} />
        ) : (
          <Star key={popped.key} className={popped.className} />
        )}
        {favourite ? 'Remove from favourites' : 'Add to favourites'}
      </Button>
    </DialogFooter>
  )
}

/** The switch that monitors a favourite's new releases, by category. */
const MONITORS = {
  games: 'games_favourites_monitor',
  comics: 'comics_favourites_monitor',
  screens: 'screen_favourites_monitor',
  books: 'books_favourites_monitor',
} as const
