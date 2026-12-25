import { useQuery } from '@tanstack/react-query'
import { Clapperboard, Gamepad2, LibraryBig, Search as SearchIcon } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { FavouriteSections } from '@/components/FavouriteDialog'
import { BookMenu, GameMenu, ScreenMenu } from '@/components/ItemMenus'
import { Items, Skeletons } from '@/components/MediaCard'
import { Notice, Options, Page, PageHeader, Section, ViewSwitch } from '@/components/Page'
import { Input } from '@/components/ui/input'
import { useIsMobile } from '@/hooks/use-mobile'
import { type Category, type FavouriteCategory, type View, api, errorText } from '@/lib/api'
import { useLibrary } from '@/lib/arr'
import { asView, usePageControls } from '@/lib/controls'
import { type SearchScope, SOURCE, useFavouriteSearch, useSearchScopes } from '@/lib/favourites'
import { type Shape, bookItem, bookRemindersOf, gameItem, screenItem } from '@/lib/items'
import { withParam } from '@/lib/params'
import { cn } from '@/lib/utils'

/**
 * One scope searched for `?q=`, the one `?type=` names, picked in the search bar: a category's
 * titles, or one kind of what they come from.
 */
export function Search() {
  const [params] = useSearchParams()
  const term = params.get('q') ?? ''
  const scope = useSearchScopes().find((s) => s.value === params.get('type'))
  const controls = usePageControls('search', { view: 'cover' })
  const view = asView(controls.values.view, 'cover')
  const Results = !scope ? null : scope.kind ? KindResults : RESULTS[scope.category]

  const phone = useIsMobile()
  const options = (
    <Options controls={controls}>
      <ViewSwitch value={view} onChange={(next) => controls.set({ view: next })} />
    </Options>
  )

  return (
    <Page>
      <PageHeader
        icon={SearchIcon}
        title={term && !phone ? `Results for “${term}”` : 'Search'}
        options={term ? options : null}
      />
      {phone ? <PhoneSearch key={term} term={term} scope={scope} /> : null}

      {!Results ? (
        phone ? null : (
          <Notice>Pick a category to search from in the search bar.</Notice>
        )
      ) : term ? (
        <>
          {/* Nothing matching renders nothing, so an empty list means nothing did. */}
          <div className="peer">
            <Results term={term} view={view} scope={scope!} />
          </div>
          <div className="hidden peer-empty:block">
            <Notice>Nothing matches that.</Notice>
          </div>
        </>
      ) : phone ? null : (
        <Notice>Type something to search for.</Notice>
      )}
    </Page>
  )
}

const CHIPS = '-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]'

/** The phone's search: its field, then the categories, then what of the picked one to look in. */
function PhoneSearch({ term, scope }: { term: string; scope: SearchScope | undefined }) {
  const navigate = useNavigate()
  const scopes = useSearchScopes()
  const [typed, setTyped] = useState(term)
  const go = (q: string, type: string) =>
    navigate(`/search?${new URLSearchParams({ q, type })}`, { replace: true })
  if (!scopes.length) return <Notice>Nothing to search yet. Set a category up first.</Notice>
  const picked = scope ?? scopes[0]
  const chip = (s: SearchScope, label: string, on: boolean) => (
    <button
      key={s.value}
      type="button"
      aria-pressed={on}
      onClick={() => go(typed.trim(), s.value)}
      className={cn(
        'h-11 shrink-0 rounded-full border px-4 font-medium',
        on ? 'border-accent bg-accent/20 text-ink' : 'border-line-strong bg-surface text-ink-dim',
      )}
    >
      {label}
    </button>
  )
  return (
    <>
      <form
        role="search"
        className="relative"
        onSubmit={(event) => {
          event.preventDefault()
          if (typed.trim()) go(typed.trim(), picked.value)
        }}
      >
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-dim" />
        <Input
          type="search"
          enterKeyHint="search"
          aria-label={`Search ${picked.label}`}
          placeholder={`Search ${picked.label}`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="border-line-strong bg-surface pl-10 max-md:h-12"
        />
      </form>
      <div className={CHIPS}>
        {scopes.filter((s) => !s.kind).map((s) => chip(s, s.label, s.category === picked.category))}
      </div>
      <div className={CHIPS}>
        {scopes
          .filter((s) => s.category === picked.category)
          .map((s) => chip(s, s.kind ? s.label : 'Titles', s.value === picked.value))}
      </div>
    </>
  )
}

type ResultsProps = { term: string; view: View; scope: SearchScope }

/**
 * One category's results. Skeletons while the titles load, left out
 * once nothing matched, a notice when its source could not be asked.
 */
function CategoryGroup({
  shape,
  count,
  pending,
  error,
  children,
}: {
  shape: Shape
  count: number
  pending: boolean
  error: string | null
  children: React.ReactNode
}) {
  if (!pending && !error && count === 0) return null
  return (
    <>
      {pending ? (
        <Skeletons shape={shape} count={6} />
      ) : error ? (
        <Notice tone="bad">{error}</Notice>
      ) : (
        children
      )}
    </>
  )
}

/** What a failed query says, or null. */
const failed = (query: { isError: boolean; error: unknown }, source: string) =>
  query.isError ? (errorText(query.error, `${source} is unreachable`) ?? null) : null

function GameResults({ term, view }: ResultsProps) {
  const [params] = useSearchParams()
  const monitored = useQuery({ queryKey: ['monitored'], queryFn: api.monitored })
  const byGame = new Map(monitored.data?.map((m) => [m.igdb_id, m]))
  const results = useQuery({ queryKey: ['search', term], queryFn: () => api.search(term, 40) })
  const items = (results.data ?? []).map((game) => ({
    ...gameItem(game, withParam(params, 'game', game.igdb_id), byGame.get(game.igdb_id)),
    menu: (
      <GameMenu
        igdbId={game.igdb_id}
        released={game.first_release_date}
        platforms={game.platforms}
        url={game.url}
      />
    ),
  }))
  return (
    <CategoryGroup
      shape="poster"
      count={items.length}
      pending={results.isPending}
      error={failed(results, 'IGDB')}
    >
      {items.length ? (
        <Section title="Games" icon={Gamepad2} count={items.length}>
          <Items view={view} metaLabel="Release" items={items} />
        </Section>
      ) : null}
    </CategoryGroup>
  )
}

/** Comic series on Metron. Each opens as a favourite, with the issues it has coming. */
function ComicResults({ term, view }: ResultsProps) {
  const found = useFavouriteSearch('comics', term, 'series')
  const series = (found.data ?? []).filter((e) => e.kind === 'series')
  return (
    <CategoryGroup
      shape="cover"
      count={series.length}
      pending={found.isPending}
      error={failed(found, 'Metron')}
    >
      <FavouriteSections category="comics" entities={series} view={view} title="Series" />
    </CategoryGroup>
  )
}

function ScreenResults({ term, view }: ResultsProps) {
  const [params] = useSearchParams()
  const results = useQuery({
    queryKey: ['screen-search', term],
    queryFn: () => api.searchScreens(term),
    retry: false,
  })
  const genres = {
    movie: useQuery({
      queryKey: ['screen-genres', 'movie'],
      queryFn: () => api.screenGenres('movie'),
      staleTime: Infinity,
    }),
    tv: useQuery({
      queryKey: ['screen-genres', 'tv'],
      queryFn: () => api.screenGenres('tv'),
      staleTime: Infinity,
    }),
  }
  const reminders = useQuery({ queryKey: ['screen-reminders'], queryFn: api.reminders })
  const inLibrary = useLibrary()
  const items = (results.data ?? []).map((t) => ({
    ...screenItem(
      t,
      withParam(params, 'title', `${t.kind}-${t.id}`),
      new Map(genres[t.kind].data?.map((g) => [g.id, g.name])),
      (reminders.data ?? []).filter((r) => r.kind === t.kind && r.tmdb_id === t.id),
      inLibrary(`${t.kind}-${t.id}`),
    ),
    menu: <ScreenMenu kind={t.kind} id={t.id} />,
  }))
  return (
    <CategoryGroup
      shape="cover"
      count={items.length}
      pending={results.isPending}
      error={failed(results, 'TMDB')}
    >
      {items.length ? (
        <Section title="Movies & TV" icon={Clapperboard} count={items.length}>
          <Items view={view} metaLabel="Release" items={items} />
        </Section>
      ) : null}
    </CategoryGroup>
  )
}

function BookResults({ term, view }: ResultsProps) {
  const [params] = useSearchParams()
  const results = useQuery({
    queryKey: ['book-search', term],
    queryFn: () => api.searchBooks(term),
    retry: false,
  })
  const reminders = useQuery({ queryKey: ['book-reminders'], queryFn: api.bookReminders })
  const items = (results.data ?? []).map((b) => ({
    ...bookItem(b, withParam(params, 'book', b.id), bookRemindersOf(b, reminders.data ?? [])),
    menu: <BookMenu id={b.id} />,
  }))
  return (
    <CategoryGroup
      shape="cover"
      count={items.length}
      pending={results.isPending}
      error={failed(results, 'Hardcover')}
    >
      {items.length ? (
        <Section title="Books" icon={LibraryBig} count={items.length}>
          <Items view={view} metaLabel="Release" items={items} />
        </Section>
      ) : null}
    </CategoryGroup>
  )
}

/** One kind of what a category's titles come from, people or studios or authors. */
function KindResults({ term, view, scope }: ResultsProps) {
  const category = scope.category as FavouriteCategory
  const found = useFavouriteSearch(category, term, scope.kind)
  const entities = (found.data ?? []).filter(
    (e) => e.kind === scope.kind && (!scope.role || e.roles?.includes(scope.role)),
  )
  return (
    <CategoryGroup
      shape="cover"
      count={entities.length}
      pending={found.isPending}
      error={failed(found, SOURCE[category])}
    >
      <FavouriteSections category={category} entities={entities} view={view} title={scope.label} />
    </CategoryGroup>
  )
}

/** Each category's titles. */
const RESULTS: Record<Category, (props: ResultsProps) => React.ReactNode> = {
  games: GameResults,
  comics: ComicResults,
  screens: ScreenResults,
  books: BookResults,
}
