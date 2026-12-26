import { createRoot } from 'react-dom/client'
import { App } from './App'
import { openStore } from './db'
import { isDemo } from './demo'
import { startSync } from './sync'
import '@fontsource-variable/atkinson-hyperlegible-next'
import './styles.css'

const root = createRoot(document.getElementById('root')!)

openStore().then(
  () => {
    root.render(<App />)
    if (!isDemo) startSync()
  },
  (error: unknown) => {
    console.error(error)
    root.render(
      <main>
        <h1>NextCheck can’t open its storage</h1>
        <p>Private browsing or a full phone can cause this. Open it in a normal window and try again.</p>
        <p>If you are worried about a child, don’t wait.</p>
        <a className="call" href="tel:911">Call 911</a>
      </main>,
    )
  },
)
