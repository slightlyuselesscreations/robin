import { Film, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBar, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { LIBRARY_NAME } from '@/lib/api'
import { ARR_REMOVE, type Held, LIBRARY_CLASS, useArrRemove } from '@/lib/arr'
import { cn } from '@/lib/utils'

/**
 * Whether to remove titles from Radarr or Sonarr as well, asked by `askArrRemove` from anywhere,
 * a right click menu included, so it is mounted once beside the app. Files stay unless asked.
 */
export function ArrRemoveDialog() {
  const [titles, setTitles] = useState<Held[]>([])
  const [deleteFiles, setDeleteFiles] = useState(false)
  const remove = useArrRemove()

  useEffect(() => {
    const ask = (event: Event) => {
      setTitles((event as CustomEvent<Held[]>).detail)
      setDeleteFiles(false)
    }
    window.addEventListener(ARR_REMOVE, ask)
    return () => window.removeEventListener(ARR_REMOVE, ask)
  }, [])

  const apps = [...new Set(titles.map((t) => LIBRARY_NAME[t.library]))].join(' and ')
  const close = () => setTitles([])

  return (
    <Dialog open={titles.length > 0} onOpenChange={(open) => (open ? null : close())}>
      <DialogContent>
        <DialogBar icon={Film} title={`Also remove from ${apps}?`} />
        <DialogBody className="space-y-4 text-sm">
          <ul className="divide-y divide-line rounded-card border border-line">
            {titles.map((t) => (
              <li
                key={`${t.kind}-${t.id}`}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2"
              >
                <span className="min-w-0 font-medium text-ink">{t.title}</span>
                <span className={cn('shrink-0', LIBRARY_CLASS[t.library])}>
                  {LIBRARY_NAME[t.library]}
                </span>
              </li>
            ))}
          </ul>
          <DeleteFiles checked={deleteFiles} onChange={setDeleteFiles} />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={remove.isPending}>
            Keep
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ titles, deleteFiles }, { onSettled: close })}
          >
            {remove.isPending ? <Spinner /> : <Trash2 />}
            Remove
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteFiles({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Label className="flex min-h-11 items-center gap-3 font-normal">
      <Checkbox checked={checked} onCheckedChange={(on) => onChange(on === true)} />
      <span>
        <span className="block font-medium text-ink">Delete files too</span>
        <span className="mt-0.5 block text-ink-dim">
          What is already downloaded goes from the disk
        </span>
      </span>
    </Label>
  )
}
