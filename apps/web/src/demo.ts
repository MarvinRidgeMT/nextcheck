/** Maya's demo is open. It has its own database and never talks to the server, so it can't reach a real record. */
export const isDemo: boolean = new URLSearchParams(globalThis.location?.search ?? '').has('demo')

export const DEMO_ADDRESS = '/?demo'

/** Reloading, or coming back to it, keeps the demo going. Opening it again starts over. */
export function isDemoStart(): boolean {
  const [opened] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  return opened?.type !== 'reload' && opened?.type !== 'back_forward'
}
