import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EyeOff, Star, StarOff, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { DeleteFiles } from '@/components/ArrRemoveDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBar, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { LIBRARY_NAME, api, errorText } from '@/lib/api'
import { STOP_FAVOURITE, type StopAsk } from '@/lib/favourites'

const HOLD_FILES: string[] = Object.values(LIBRARY_NAME)

/**
 * Unstarring, asked every time before anything goes, from anywhere, so it is mounted once beside
 * the app: everything the favourite put in Robin and in each integration goes with it, or stays.
 * What you monitored yourself is never listed.
 */
export function FavouriteStopDialog() {
  const queryClient = useQueryClient()
  const [ask, setAsk] = useState<StopAsk | null>(null)
  const [deleteFiles, setDeleteFiles] = useState(false)

  useEffect(() => {
    const listen = (event: Event) => {
      setAsk((event as CustomEvent<StopAsk>).detail)
      setDeleteFiles(false)
    }
    window.addEventListener(STOP_FAVOURITE, listen)
    return () => window.removeEventListener(STOP_FAVOURITE, listen)
  }, [])

  const reach = useQuery({
    queryKey: ['favourite-reach', ask?.id],
    queryFn: () => api.favouriteReach(ask!.id),
    enabled: ask !== null,
    gcTime: 0,
  })
  const titles = reach.data?.titles ?? []
  const unread = reach.data?.unread ?? []
  const holdsFiles = titles.some((t) => t.places.some((p) => HOLD_FILES.includes(p)))

  const remove = useMutation({
    mutationFn: async ({ id, everything }: { id: number; everything: boolean }) => {
      const done = everything ? await api.stopFavourite(id, deleteFiles) : null
      await api.removeFavourite(id)
      return done
    },
    onSuccess: (done) => {
      if (done?.failed) toast.error(`Could not remove ${done.failed}`)
      else toast.success('Removed from favourites')
      ask?.then?.()
    },
    onError: (error: unknown) =>
      toast.error('Could not change the favourite', { description: errorText(error) }),
    onSettled: () => {
      void queryClient.invalidateQueries()
      setAsk(null)
    },
  })

  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => (open || remove.isPending ? null : setAsk(null))}
    >
      <DialogContent className="md:max-w-xl">
        <DialogBar
          icon={ask?.then ? EyeOff : Star}
          title={ask?.then ? `Always hide ${ask.name}?` : `Remove ${ask?.name} from favourites?`}
        />
        <DialogBody className="space-y-4 text-sm">
          <p className="text-ink">
            {ask?.then
              ? 'It is one of your favourites, and hiding it removes it from them.'
              : `Robin stops following what ${ask?.name} does next.`}
            {titles.length === 1
              ? ' This title came from it.'
              : titles.length
                ? ` These ${titles.length} titles came from it.`
                : ''}
          </p>
          {reach.isPending ? (
            <Spinner className="size-5 text-ink-dim" />
          ) : titles.length ? (
            <ul className="divide-y divide-line rounded-card border border-line">
              {titles.map((t) => (
                <li
                  key={`${t.category}-${t.key}`}
                  className="flex min-h-11 items-center justify-between gap-3 px-4 py-2"
                >
                  <span className="min-w-0 font-medium text-ink">{t.title}</span>
                  <span className="shrink-0 text-ink-dim">{t.places.join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {unread.length ? <p className="text-bad">Could not read {unread.join(' and ')}</p> : null}
          {holdsFiles ? <DeleteFiles checked={deleteFiles} onChange={setDeleteFiles} /> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAsk(null)} disabled={remove.isPending}>
            Cancel
          </Button>
          {titles.length ? (
            <Button
              variant="outline"
              disabled={remove.isPending}
              onClick={() => ask && remove.mutate({ id: ask.id, everything: false })}
            >
              <StarOff />
              Favourite only
            </Button>
          ) : null}
          <Button
            variant="destructive"
            disabled={remove.isPending || reach.isPending}
            onClick={() => ask && remove.mutate({ id: ask.id, everything: titles.length > 0 })}
          >
            {remove.isPending ? <Spinner /> : <Trash2 />}
            {titles.length ? 'Remove everything' : 'Remove'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
