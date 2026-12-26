import { useLayoutEffect, useRef } from 'react'

const panes = () => document.querySelectorAll('.app,main .scroller,main .scroll,main .reader')
const positions = () => Array.from(panes(), (el) => el.scrollTop)

// Keep queries and sender addresses out of the URL. Save the view and its
// independent scroll positions on each browser history entry.
export function useNavigation(route, restore, ready) {
  const initial = useRef(history.state?.mail ? history.state : null)
  const pending = useRef(null)
  const started = useRef(false)
  const change = useRef('replaceState')
  const handle = useRef(restore)
  handle.current = restore
  const hash = route.opened
    ? '#message/' + encodeURIComponent(route.opened)
    : '#' + encodeURIComponent(route.view.toLowerCase())
  const signature = JSON.stringify(route)
  useLayoutEffect(() => {
    const pop = (e) => {
      if (!e.state?.mail) return
      pending.current = e.state.scroll
      handle.current(e.state.mail)
    }
    history.scrollRestoration = 'manual'
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useLayoutEffect(() => {
    if (!ready) return
    if (!started.current) {
      started.current = true
      if (initial.current && JSON.stringify(initial.current.mail) !== signature) {
        pending.current = initial.current.scroll
        handle.current(initial.current.mail)
        return
      }
    }
    const push = change.current === 'pushState'
    history[change.current](
      { mail: route, scroll: pending.current || [], inside: push || !!history.state?.inside },
      '',
      hash,
    )
    if (pending.current || push) {
      const targets = pending.current || []
      panes().forEach((node, i) => {
        node.scrollTop = targets[i] || 0
      })
    }
    pending.current = null
    change.current = 'replaceState'
  }, [ready, signature])
  function navigate() {
    if (!ready) return
    history.replaceState({ ...history.state, mail: route, scroll: positions() }, '')
    change.current = 'pushState'
  }
  return navigate
}
