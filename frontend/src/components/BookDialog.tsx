import { useQuery } from '@tanstack/react-query'
import { BookmarkCheck, BookmarkPlus, LibraryBig, Star } from 'lucide-react'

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
  SideLine,
  Summary,
  Until,
} from '@/components/MediaDialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { type BookDetail, REMINDER_STATE, STATE_LABEL, api } from '@/lib/api'
import { useBookReminders, useShelf } from '@/lib/bookReminders'
import { calendarDay, seriesLabel } from '@/lib/items'
import { ahead, outBeforeMonth } from '@/lib/utils'

/** One book, opened from any page by `?book=<hardcover id>`. */
export function BookDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  return (
    <MediaDialog open={id !== null} onClose={onClose}>
      {id !== null ? <Body id={id} /> : null}
    </MediaDialog>
  )
}

function Body({ id }: { id: number }) {
  const detail = useQuery({
    queryKey: ['book', id],
    queryFn: () => api.book(id),
    staleTime: 60 * 60_000,
  })

  if (!detail.data)
    return <MediaWait icon={LibraryBig} title="Book" source="Hardcover" query={detail} />
  return <Detail book={detail.data} />
}

function Detail({ book }: { book: BookDetail }) {
  return (
    <>
      <MediaBar icon={LibraryBig} title={book.title} />
      <MediaBody
        side={
          <MediaSide
            art={book.cover}
            shape="cover"
            title={book.title}
            links={<OutLink href={book.hardcover}>Hardcover</OutLink>}
          >
            <Until date={book.date} />
            {book.series ? (
              <SideLine icon={LibraryBig}>{seriesLabel(book.series) ?? book.series.name}</SideLine>
            ) : null}
          </MediaSide>
        }
      >
        <MediaHead
          title={book.title}
          meta={[book.subtitle, book.pages && `${book.pages} pages`]}
          tagline={book.headline}
        />
        {book.rating || book.readers ? (
          <p className="flex items-center gap-3 text-base text-ink-dim">
            {book.rating ? (
              <span className="flex items-center gap-1.5 font-medium text-ink">
                <Star className="size-4 fill-star text-star" />
                {book.rating}
              </span>
            ) : null}
            {book.readers ? `${book.readers.toLocaleString()} readers on Hardcover` : null}
          </p>
        ) : null}
        {book.overview ? <Summary>{book.overview}</Summary> : null}
        <Facts>
          <FavouriteFact label="Author" category="books" kind="author" refs={book.author_refs} />
          <FavouriteFact
            label="Series"
            category="books"
            kind="series"
            refs={
              book.series
                ? [{ id: book.series.id, name: seriesLabel(book.series) ?? book.series.name }]
                : null
            }
          />
          <Fact label="Genres" value={book.genres} />
        </Facts>
      </MediaBody>
      <Footer book={book} />
    </>
  )
}

/**
 * Monitoring a book is a reminder on the Books topic ahead of its date. Its series is followed
 * by favouriting the series. Want to Read shelves the book on Hardcover and is apart from
 * monitoring.
 */
function Footer({ book }: { book: BookDetail }) {
  const { ready, mine, choose } = useBookReminders(book)
  const shelf = useShelf(book.id)
  const [shown] = mine

  return (
    <MediaFooter
      status={
        shown
          ? {
              state: REMINDER_STATE[shown.status],
              origin: shown.origin,
              text:
                shown.status === 'waiting' && ahead(book.date)
                  ? `Waiting for ${calendarDay(book.date)}`
                  : STATE_LABEL[REMINDER_STATE[shown.status]],
            }
          : null
      }
    >
      <CountdownButton
        target={{
          category: 'books',
          target: `book=${book.id}`,
          title: book.title,
          image: book.cover,
          date: book.date,
        }}
      />
      <Button
        variant="outline"
        onClick={() => shelf.set.mutate(!shelf.want)}
        disabled={!shelf.loaded || shelf.set.isPending}
      >
        {shelf.set.isPending ? (
          <Spinner className="size-4" />
        ) : shelf.want ? (
          <BookmarkCheck className="size-4" />
        ) : (
          <BookmarkPlus className="size-4" />
        )}
        {shelf.want ? 'On Want to Read' : 'Want to Read'}
      </Button>
      {ready && (mine.length > 0 || !outBeforeMonth(book.date)) ? (
        <MonitorButton
          monitored={mine.length > 0}
          pending={choose.isPending}
          onMonitor={() => choose.mutate(true)}
          onStop={() => choose.mutate(false)}
        />
      ) : null}
    </MediaFooter>
  )
}
