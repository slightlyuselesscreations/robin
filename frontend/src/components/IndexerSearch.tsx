import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Download, ExternalLink, RefreshCw, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Notice } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBar, DialogBody, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { type Release, api, errorText, leech, releaseAge, releaseSize } from '@/lib/api'
import { INPUT, cn } from '@/lib/utils'

/**
 * A game searched for on the chosen indexers, stacked over the game dialog so it scrolls on
 * its own. Each release can be grabbed, which monitors the game when it is not.
 */
export function IndexerSearch({
  igdbId,
  gameName,
  open,
  onClose,
}: {
  igdbId: number
  gameName: string
  open: boolean
  onClose: () => void
}) {
  const [typed, setTyped] = useState(gameName)
  // What the results are for, empty for the game's own name as a grab matches on it.
  const [q, setQ] = useState('')
  const search = useQuery({
    queryKey: ['indexer-search', igdbId, q],
    queryFn: () => api.searchIndexers(igdbId, q),
    enabled: open,
    // Every call fans out to every indexer, so it is not repeated on a whim.
    staleTime: 5 * 60_000,
    retry: false,
  })

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="md:h-[min(47.5rem,92dvh)] md:max-w-[67.5rem]">
        <DialogBar icon={Search} title={`Prowlarr, ${gameName}`} onBack={onClose} />
        <form
          className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-line px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault()
            const next = typed.trim() === gameName ? '' : typed.trim()
            if (next === q) void search.refetch()
            else setQ(next)
          }}
        >
          <Input
            type="search"
            aria-label="Search the indexers for"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className={cn(INPUT, 'min-w-48 flex-1')}
          />
          <Button type="submit" variant="outline" disabled={search.isFetching}>
            {search.isFetching ? <Spinner /> : <RefreshCw />}
            Search again
          </Button>
          {search.data ? (
            <span className="text-sm text-ink-dim">
              {search.data.releases.length} for “{search.data.term}”
            </span>
          ) : null}
        </form>

        <DialogBody className="p-0 md:p-0">
          {search.isPending || (search.isFetching && !search.data) ? (
            <p className="flex items-center justify-center gap-2 px-5 py-16 text-sm text-ink-dim">
              <Spinner className="size-4" />
              Asking every indexer
            </p>
          ) : search.isError ? (
            <div className="p-5">
              <Notice tone="bad">{errorText(search.error, 'Search failed')}</Notice>
            </div>
          ) : search.data.releases.length === 0 ? (
            <div className="p-5">
              <Notice>Nothing on your indexers yet.</Notice>
            </div>
          ) : (
            <Releases igdbId={igdbId} q={q} releases={search.data.releases} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

/** Every release in full, a row each, and on a phone a card each with its Grab under it. */
function Releases({ igdbId, q, releases }: { igdbId: number; q: string; releases: Release[] }) {
  return (
    <ul className="divide-y divide-line">
      {releases.map((release) => {
        const flag = leech(release.flags)
        return (
          <li
            key={`${release.indexer_id}:${release.guid}`}
            className="flex gap-x-4 gap-y-2 px-4 py-3 text-sm max-md:flex-col md:items-center md:py-2"
          >
            <span className="min-w-0 flex-1 font-mono text-xs break-all text-ink">
              {release.title}
              {flag ? (
                <span
                  className={cn(
                    'ml-2 rounded-sm px-1.5 py-0.5 font-sans text-2xs font-medium whitespace-nowrap',
                    flag.className,
                  )}
                >
                  {flag.label}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-ink-dim md:justify-end [&>*]:md:w-16">
              {release.info_url ? (
                <a
                  href={release.info_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-accent md:w-28!"
                >
                  <span className="truncate">{release.indexer}</span>
                  <ExternalLink className="size-3 shrink-0" />
                </a>
              ) : (
                <span className="truncate md:w-28!">{release.indexer}</span>
              )}
              <span className="text-ink">{releaseSize(release.size)}</span>
              <span>{releaseAge(release.age)}</span>
              <span>
                <span className={release.seeders > 0 ? 'text-good' : 'text-bad'}>
                  {release.seeders}
                </span>{' '}
                / {release.leechers}
                <span className="sr-only"> seeders and leechers</span>
              </span>
            </span>
            <GrabButton igdbId={igdbId} q={q} release={release} />
          </li>
        )
      })}
    </ul>
  )
}

/** Grabs one release, once, as a monitored game's grab is sent. */
function GrabButton({ igdbId, q, release }: { igdbId: number; q: string; release: Release }) {
  const queryClient = useQueryClient()
  const [sent, setSent] = useState(false)
  const grab = useMutation({
    mutationFn: () => api.grab(igdbId, release.guid, q),
    onSuccess: () => {
      setSent(true)
      toast.success('Grabbed', { description: release.title })
      void queryClient.invalidateQueries({ queryKey: ['monitored'] })
    },
    onError: (error: unknown) => toast.error(errorText(error, 'Could not grab that release')),
  })
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => grab.mutate()}
      disabled={grab.isPending || sent}
      className="md:w-20"
    >
      {grab.isPending ? <Spinner /> : sent ? <Check /> : <Download />}
      {sent ? 'Sent' : 'Grab'}
    </Button>
  )
}
