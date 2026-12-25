import { findPatterns } from 'engine'
import { expect, it } from 'vitest'
import { MADE_UP } from './madeUp'
import { patternInput } from './patterns'

it('has one made-up record for each answer the pattern finder can give', () => {
  const answers = MADE_UP.map(({ state, now }) => {
    const { episodes, calmDays, suspects, seed } = patternInput(state, now)
    return findPatterns(episodes, calmDays, suspects, seed)
  })
  expect(answers).toMatchObject([[{ suspect: 'noStool' }], [], 'notEnough'])
})
