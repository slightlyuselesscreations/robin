import { useEffect, useState } from 'react'

/** A wait shorter than this ends without ceremony, so a quick page is never held back. */
const LONG_MS = 1000

/** For `Loading`: whether to show it while `pending`, and through its ending after a long wait. */
export function useWait(pending: boolean) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setLong(true), LONG_MS)
    return () => clearTimeout(timer)
  }, [pending])
  return { waiting: pending || long, arriving: long && !pending, onEnd: () => setLong(false) }
}
