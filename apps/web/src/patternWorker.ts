import { findPatterns } from 'engine'
import type { PatternInput } from './patterns'

// Shuffling thousands of times can take a moment, so it runs here and the screen never freezes.
addEventListener('message', ({ data }: MessageEvent<PatternInput>) => {
  postMessage(findPatterns(data.episodes, data.calmDays, data.suspects, data.seed))
})
