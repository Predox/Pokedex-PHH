import { useEffect, useRef } from 'react'

interface UseInfiniteScrollProps {
  hasMore: boolean
  onLoadMore: () => void
  root?: Element | null
}

export function useInfiniteScroll({
  hasMore,
  onLoadMore,
  root = null,
}: UseInfiniteScrollProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!hasMore || !triggerRef.current) {
      return
    }

    if (typeof IntersectionObserver === 'undefined') {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0]
        if (first?.isIntersecting) {
          onLoadMore()
        }
      },
      { root, rootMargin: '280px 0px' },
    )

    observer.observe(triggerRef.current)
    return () => observer.disconnect()
  }, [hasMore, onLoadMore, root])

  return triggerRef
}
