import { useQuery } from '@tanstack/react-query'
import {
  Eye,
  House,
  LogOut,
  type LucideIcon,
  Menu,
  PanelLeft,
  ScrollText,
  Settings2,
  Star,
} from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { Logo } from '@/components/Logo'
import { Wordmark } from '@/components/Page'
import { UpdateNotice } from '@/components/UpdateNotice'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar'
import { useIsMobile } from '@/hooks/use-mobile'
import { useScrollTop } from '@/hooks/use-scroll-top'
import { useSignOut } from '@/hooks/use-sign-out'
import { api } from '@/lib/api'
import { CATEGORIES, useShown } from '@/lib/categories'
import { useMonitoredCounts } from '@/lib/tracked'
import { cn } from '@/lib/utils'

type Entry = { to: string; label: string; icon: LucideIcon }

const HOME: Entry = { to: '/', label: 'Home', icon: House }
const MONITORED: Entry = { to: '/monitored', label: 'Monitored', icon: Eye }
const FAVOURITES: Entry = { to: '/favourites', label: 'Favourites', icon: Star }
const MORE: Entry = { to: '/more', label: 'More', icon: Menu }

const RUNNING: Entry[] = [
  { to: '/logs', label: 'Logs', icon: ScrollText },
  { to: '/settings', label: 'Settings', icon: Settings2 },
]

const isActive = (pathname: string, { to }: Entry) =>
  to === '/' ? pathname === '/' : pathname.startsWith(to)

/** Folded, an entry keeps its height and its icon's place, and only loses its words. */
const ENTRY =
  'h-10 gap-3 px-3 group-data-[collapsible=icon]:h-10! group-data-[collapsible=icon]:w-full! group-data-[collapsible=icon]:px-3! data-[active=true]:font-medium data-[active=true]:[&>svg]:text-accent [&>svg]:size-[1.125rem]!'

const LINE = 'mx-1.5 my-2 data-[orientation=horizontal]:w-auto'

function NavEntry({ entry, count }: { entry: Entry; count?: number }) {
  const { pathname } = useLocation()
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive(pathname, entry)}
        tooltip={entry.label}
        className={ENTRY}
      >
        <NavLink to={entry.to}>
          <entry.icon />
          <span>{entry.label}</span>
          {count ? <span className="ml-auto text-xs">{count}</span> : null}
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function Fold() {
  const { toggleSidebar, open } = useSidebar()
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: Infinity })
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip="Unfold"
        aria-expanded={open}
        aria-label={open ? 'Fold the sidebar' : 'Unfold the sidebar'}
        onClick={toggleSidebar}
        className={ENTRY}
      >
        <PanelLeft />
        <span>Fold</span>
      </SidebarMenuButton>
      {/* Beside the button, as the notice is one of its own. */}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-2xs font-semibold text-ink group-data-[collapsible=icon]:hidden">
        <UpdateNotice fallback={me.data ? <>v{me.data.version}</> : null} />
      </span>
    </SidebarMenuItem>
  )
}

function DesktopNav() {
  const shown = useShown()
  const counts = useMonitoredCounts()
  const signOut = useSignOut()
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const categories = CATEGORIES.filter((c) => shown(c.key))
  return (
    <Sidebar collapsible="icon" className="ml-(--edge-left)">
      <SidebarHeader className="p-2.5 pt-[calc(0.875rem+var(--edge-top))]">
        <Link
          to="/"
          aria-label="Home"
          className="flex h-10 items-center gap-3 overflow-hidden px-0.5"
        >
          <Logo className="size-10! shrink-0" />
          <span className="flex flex-col items-start gap-0.5 group-data-[collapsible=icon]:hidden">
            <Wordmark className="h-[1.375rem] w-auto! text-ink" />
            <span className="rounded-sm bg-accent/12 px-1.5 py-px text-2xs font-semibold tracking-wider text-accent">
              CHIRP ♫
            </span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="overflow-x-hidden px-2.5 pt-1">
        <SidebarMenu className="gap-0.5">
          <NavEntry entry={HOME} />
          <NavEntry entry={MONITORED} count={total} />
          <NavEntry entry={FAVOURITES} />
          {categories.length ? <SidebarSeparator className={LINE} /> : null}
          {categories.map((c) => (
            <NavEntry key={c.key} entry={c} />
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="p-2.5 pb-[calc(0.875rem+var(--edge-bottom))]">
        <SidebarMenu className="gap-0.5">
          {RUNNING.map((entry) => (
            <NavEntry key={entry.to} entry={entry} />
          ))}
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign out" onClick={signOut} className={ENTRY}>
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarSeparator className={LINE} />
          <Fold />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

/** The phone's tabs. A page none of them names sits under More. */
function PhoneTabs() {
  const { pathname } = useLocation()
  const shown = useShown()
  const tabs: Entry[] = [HOME, ...CATEGORIES.filter((c) => shown(c.key)), MORE]
  const on = tabs.find((tab) => isActive(pathname, tab)) ?? MORE
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface px-1.5 pt-2 pb-[max(0.75rem,var(--edge-bottom))]"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab === on ? 'page' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center gap-0.5 text-xs font-medium',
            tab === on ? 'text-ink' : 'text-ink-dim',
          )}
        >
          <span
            className={cn(
              'grid h-[1.875rem] w-full max-w-13 place-items-center rounded-full',
              tab === on && 'bg-accent/25 text-accent',
            )}
          >
            <tab.icon className="size-5" />
          </span>
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

/** The provider keeps the fold in this cookie, and leaves reading it to the page. */
const unfolded = () => !document.cookie.includes('sidebar_state=false')

/** The app frame: a sidebar that folds to its icons, or on a phone a bar of tabs. */
export function Shell({ children }: { children: React.ReactNode }) {
  const phone = useIsMobile()
  useScrollTop()
  return (
    <SidebarProvider defaultOpen={unfolded()}>
      {phone ? <PhoneTabs /> : <DesktopNav />}
      <SidebarInset className="min-w-0 bg-ground pt-(--edge-top) pb-(--edge-bottom) max-md:pb-[calc(6rem+var(--edge-bottom))]">
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
