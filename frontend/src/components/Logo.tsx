import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { Mark, type MarkHandle } from '@/components/Mark'
import { api } from '@/lib/api'
import { useTheme } from '@/lib/theme'

/** The app's robin. It chirps when a notification goes out, and turns when the theme changes. */
export function Logo({ className }: { className?: string }) {
  const { theme } = useTheme()
  const mark = useRef<MarkHandle>(null)
  const sent = useQuery({ queryKey: ['notices'], queryFn: api.notices, refetchInterval: 60_000 })
  const newest = sent.data && Math.max(0, ...sent.data.map((notice) => notice.id))
  const heard = useRef(newest)

  useEffect(() => {
    if (newest === undefined) return
    if (heard.current !== undefined && newest > heard.current) mark.current?.play('chirp')
    heard.current = newest
  }, [newest])

  return <Mark ref={mark} theme={theme} className={className} />
}
