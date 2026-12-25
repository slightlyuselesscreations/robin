import { useQuery } from '@tanstack/react-query'
import { ChevronRight, LogOut, type LucideIcon, Menu, ScrollText, Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Page, PageHeader } from '@/components/Page'
import { UpdateNotice } from '@/components/UpdateNotice'
import { useSignOut } from '@/hooks/use-sign-out'
import { api } from '@/lib/api'
import { CATEGORIES, useShown } from '@/lib/categories'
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

/** What the phone's tabs have no room for: each category, then what runs this instance. */
export function More() {
  const shown = useShown()
  const counts = useMonitoredCounts()
  const signOut = useSignOut()
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: Infinity })
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.health() })
  const logs = useQuery({ queryKey: ['logs'], queryFn: () => api.logs(0) })

  const faulty = Object.values(health.data ?? {}).filter((s) => s.state === 'faulty').length
  const today = isoDay(new Date())
  const errors = (logs.data ?? []).filter(
    (l) => (l.level === 'error' || l.level === 'critical') && isoDay(new Date(l.at)) === today,
  ).length

  return (
    <Page>
      <PageHeader title="More" icon={Menu} />
      <div className="grid grid-cols-2 gap-3">
        {CATEGORIES.filter((c) => shown(c.key)).map(({ key, to, label, icon: Icon }) => (
          <Link key={key} to={to} className="rounded-card border border-line bg-surface p-4">
            <Icon className="size-5 text-ink-dim" />
            <span className="mt-2.5 block text-lg font-medium text-ink">{label}</span>
            <span className="mt-1 block text-sm text-ink-dim">{counts[key] ?? 0} monitored</span>
          </Link>
        ))}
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
