import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Moves the window to the top when the path changes, before the new page is painted. Back and
 * Forward (POP) keep the reader's place, because the browser puts it back itself. Only the path
 * counts: a change of the search parameters leaves the page where it is.
 */
export function useScrollTop() {
  const { pathname } = useLocation()
  const type = useNavigationType()
  const previous = useRef(pathname)
  useLayoutEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (type !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, type])
}
