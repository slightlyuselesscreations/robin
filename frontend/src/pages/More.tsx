import { useQuery } from '@tanstack/react-query'
import {
  ChevronRight,
  Eye,
  LogOut,
  type LucideIcon,
  Menu,
  ScrollText,
  Search,
  Settings2,
  Star,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { Page, PageHeader } from '@/components/Page'
import { UpdateNotice } from '@/components/UpdateNotice'
import { useSignOut } from '@/hooks/use-sign-out'
import { api } from '@/lib/api'
import { useMonitoredCounts } from '@/lib/tracked'
import { isoDay } from '@/lib/utils'

const ROW = 'flex min-h-16 w-full items-center gap-3.5 px-4 py-2 text-left'

function RowBody({ icon: Icon, title, note }: { icon: LucideIcon; title: string; note?: string }) {
  return (
    <>
      <Icon className="size-[1.125rem] shrink-0 text-ink-dim" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{title}</span>
        {note ? <span className="block text-sm text-ink-dim">{note}</span> : null}
      </span>
      <ChevronRight className="size-4 shrink-0 text-ink-dim" />
    </>
  )
}

/** What the phone's tabs have no room for: what spans the categories, then what runs this instance. */
export function More() {
  const counts = useMonitoredCounts()
  const signOut = useSignOut()
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: Infinity })
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.health() })
  const logs = useQuery({ queryKey: ['logs'], queryFn: () => api.logs(0) })

  const monitored = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const faulty = Object.values(health.data ?? {}).filter((s) => s.state === 'faulty').length
  const today = isoDay(new Date())
  const errors = (logs.data ?? []).filter(
    (l) => (l.level === 'error' || l.level === 'critical') && isoDay(new Date(l.at)) === today,
  ).length

  return (
    <Page>
      <PageHeader title="More" icon={Menu} />
      <div className="divide-y divide-line rounded-card border border-line bg-surface">
        <Link to="/search" className={ROW}>
          <RowBody icon={Search} title="Search" />
        </Link>
        <Link to="/monitored" className={ROW}>
          <RowBody
            icon={Eye}
            title="Monitored"
            note={monitored ? `${monitored} ${monitored === 1 ? 'title' : 'titles'}` : undefined}
          />
        </Link>
        <Link to="/favourites" className={ROW}>
          <RowBody icon={Star} title="Favourites" />
        </Link>
      </div>
      <div className="divide-y divide-line rounded-card border border-line bg-surface">
        <Link to="/settings" className={ROW}>
          <RowBody
            icon={Settings2}
            title="Settings"
            note={
              faulty
                ? `${faulty} ${faulty === 1 ? 'service is' : 'services are'} faulty`
                : undefined
            }
          />
        </Link>
        <Link to="/logs" className={ROW}>
          <RowBody
            icon={ScrollText}
            title="Logs"
            note={errors ? `${errors} ${errors === 1 ? 'error' : 'errors'} today` : undefined}
          />
        </Link>
        <button type="button" onClick={signOut} className={ROW}>
          <RowBody icon={LogOut} title="Sign out" />
        </button>
      </div>
      <div className="flex flex-col items-center gap-4 text-sm text-ink-dim">
        {me.data ? <span>Robin v{me.data.version}</span> : null}
        <UpdateNotice wide />
      </div>
    </Page>
  )
}
