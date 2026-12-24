// Part of the offline script. Runs once, when a new version of the app replaces an older one on this phone.
//
// The first version doesn't know what an invite link is and never reloads itself, so its open pages are replaced here.
// It is recognised by its database, which the app upgrades as soon as it opens. Nobody else is interrupted.
const FIRST_VERSION = 10 // Dexie counts its version 1 as 10

async function replaceFirstVersion() {
  const databases = await indexedDB.databases()
  if (!databases.some(({ name, version }) => name === 'nextcheck' && version === FIRST_VERSION)) return
  await self.clients.claim()
  for (const page of await self.clients.matchAll({ type: 'window' })) {
    // "?new" makes this a real reload. With only the part after the # the page would stay as it is.
    // Not waited for: the new page can't load until this function is done.
    page.navigate(`/?new${new URL(page.url).hash}`).catch(console.error)
  }
}

self.addEventListener('activate', (event) => event.waitUntil(replaceFirstVersion().catch(console.error)))
