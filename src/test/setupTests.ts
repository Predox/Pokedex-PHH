import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { server } from './mswServer'

interface ObserverRecord {
  callback: IntersectionObserverCallback
  elements: Set<Element>
}

const records: ObserverRecord[] = []

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null
  readonly rootMargin = '0px'
  readonly thresholds: ReadonlyArray<number> = [0]
  private readonly elements = new Set<Element>()

  constructor(callback: IntersectionObserverCallback) {
    records.push({ callback, elements: this.elements })
  }

  disconnect(): void {
    this.elements.clear()
  }

  observe(target: Element): void {
    this.elements.add(target)
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }

  unobserve(target: Element): void {
    this.elements.delete(target)
  }
}

Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
})

declare global {
  interface Window {
    __triggerInfiniteIntersection: (isIntersecting?: boolean) => void
  }
}

window.__triggerInfiniteIntersection = (isIntersecting = true) => {
  records.forEach((record) => {
    const entries: IntersectionObserverEntry[] = Array.from(record.elements).map(
      (element) =>
        ({
          boundingClientRect: element.getBoundingClientRect(),
          intersectionRatio: isIntersecting ? 1 : 0,
          intersectionRect: element.getBoundingClientRect(),
          isIntersecting,
          rootBounds: null,
          target: element,
          time: Date.now(),
        }) as IntersectionObserverEntry,
    )

    if (entries.length > 0) {
      record.callback(entries, {} as IntersectionObserver)
    }
  })
}

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
})

afterAll(() => {
  server.close()
})
