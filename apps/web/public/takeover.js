// Part of the offline script. Runs once, when a new version of the app replaces an older one on this phone.
//
// Open pages of an older version stay as they are, except for two kinds that would do the wrong thing. They are replaced:
// 1. Every page of the first version. It doesn't know what an invite link is and never reloads itself.
//    It is recognised by its database, which the app upgrades as soon as it opens.
// 2. A page at "?demo" from before there was a demo. It shows the real record there, so whatever somebody tries would be saved.
//    It is recognised by the demo's own database, which every newer version makes as soon as it opens.
const FIRST_VERSION = 10 // Dexie counts its version 1 as 10

const isDemo = (page) => new URL(page.url).searchParams.has('demo')

async function replaceOldPages() {
  const databases = await indexedDB.databases()
  const isFirstVersion = databases.some(({ name, version }) => name === 'nextcheck' && version === FIRST_VERSION)
  const knowsDemo = databases.some(({ name }) => name === 'nextcheck-demo')
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const old = pages.filter((page) => isFirstVersion || (isDemo(page) && !knowsDemo))
  if (old.length === 0) return
  await self.clients.claim()
  for (const page of old) {
    // "?new" makes this a real reload. With only the part after the # the page would stay as it is.
    // Not waited for: the new page can't load until this function is done.
    page.navigate(isDemo(page) ? '/?demo' : `/?new${new URL(page.url).hash}`).catch(console.error)
  }
}

self.addEventListener('activate', (event) => event.waitUntil(replaceOldPages().catch(console.error)))
