import { useQuery } from '@tanstack/react-query'
import { ArrowUpCircle, Copy, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogBar, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { calendarDay } from '@/lib/items'
import { isoDay } from '@/lib/utils'

/** The update command on the Docker host, which only pulls. */
const UPDATE = 'docker compose pull && docker compose up -d'

/**
 * Shown while GitHub has a newer Robin, opening its release notes and how to update. Until then
 * it is `fallback`, the version in the sidebar.
 */
export function UpdateNotice({
  wide = false,
  fallback = null,
}: {
  /** A button in words, for a phone. */
  wide?: boolean
  fallback?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const { data: found } = useQuery({
    queryKey: ['update'],
    queryFn: api.update,
    staleTime: 60 * 60_000,
    retry: false,
  })
  if (!found) return fallback
  return (
    <>
      {wide ? (
        <Button variant="outline" onClick={() => setOpen(true)} className="text-accent">
          <ArrowUpCircle />v{found.version} is out
        </Button>
      ) : (
        <button
          type="button"
          aria-label={`Robin v${found.version} is out`}
          onClick={() => setOpen(true)}
          className="pointer-events-auto inline-flex items-center gap-1 text-accent hover:underline"
        >
          <ArrowUpCircle className="size-3" />v{found.version}
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          <DialogBar icon={ArrowUpCircle} title={`Robin v${found.version}`} />
          <DialogBody className="space-y-4 text-sm">
            <p className="text-ink-dim">
              Out since {calendarDay(isoDay(new Date(found.published)))}
            </p>
            {found.notes ? <Markdown text={found.notes} /> : null}
            <h3 className="pt-2 text-base font-medium text-ink">Update on the Docker host</h3>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 rounded-md border border-line bg-ground px-3 py-2.5 font-mono text-xs break-words text-ink">
                {UPDATE}
              </code>
              {/* The clipboard needs HTTPS or localhost. */}
              {navigator.clipboard ? (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Copy the command"
                  onClick={() =>
                    void navigator.clipboard.writeText(UPDATE).then(() => toast.success('Copied'))
                  }
                  className="max-md:size-11"
                >
                  <Copy />
                </Button>
              ) : null}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" asChild>
              <a href={found.url} target="_blank" rel="noreferrer">
                <ExternalLink />
                Read it on GitHub
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

const CODE = 'rounded-sm bg-ground px-1 font-mono text-xs text-ink'

/**
 * Release notes as GitHub writes them: headings, lists, paragraphs and fenced code, with inline
 * code, bold and links. Built as elements, never as HTML, so nothing in the notes runs. Anything
 * else reads as its plain text.
 */
function Markdown({ text }: { text: string }) {
  const blocks: React.ReactNode[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('```')) {
      const code: string[] = []
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i])
      blocks.push(
        <pre key={i} className="overflow-x-auto rounded-md border border-line bg-ground px-3 py-2">
          <code className="font-mono text-xs text-ink">{code.join('\n')}</code>
        </pre>,
      )
    } else if (/^#{1,6} /.test(line)) {
      blocks.push(
        <h3 key={i} className="pt-2 text-base font-medium text-ink">
          {inline(line.replace(/^#+ /, ''))}
        </h3>,
      )
    } else if (/^[-*] /.test(line)) {
      const items: string[] = []
      for (; i < lines.length && /^[-*] /.test(lines[i]); i++) items.push(lines[i].slice(2))
      i--
      blocks.push(
        <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
          {items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </ul>,
      )
    } else if (line.trim()) {
      blocks.push(<p key={i}>{inline(line)}</p>)
    }
  }
  return <div className="flex flex-col gap-2 text-sm text-ink-dim">{blocks}</div>
}

/** Inline code, bold and http links in one line, the rest as text. */
function inline(text: string): React.ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/).map((part, n) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1)
      return (
        <code key={n} className={CODE}>
          {part.slice(1, -1)}
        </code>
      )
    if (part.startsWith('**') && part.endsWith('**') && part.length > 3)
      return (
        <strong key={n} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      )
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part)
    if (link)
      return (
        <a
          key={n}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="text-accent hover:underline"
        >
          {link[1]}
        </a>
      )
    return part
  })
}
