import { describe, expect, test } from 'vitest'
import { linkFor, readLink, type Invitation } from './link'

const invitation: Invitation = {
  circleId: '7b0c1f4e-2d3a-4c5b-8e6f-9a0b1c2d3e4f',
  invite: 'b-Zk3_yQeX8sW0pLrT5uVnMa7cHd1fGjKi2oE4tR6wY',
  key: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
}

describe('an invite link', () => {
  test('gives back what was put in', () => {
    const link = new URL(linkFor('https://nextcheck.example', invitation))
    expect(readLink(link.hash)).toEqual(invitation)
  })

  test('keeps everything after the #, which browsers do not send to servers', () => {
    const { origin, pathname, search } = new URL(linkFor('https://nextcheck.example', invitation))
    expect([origin, pathname, search]).toEqual(['https://nextcheck.example', '/', ''])
  })

  test.each([
    ['nothing', ''],
    ['another page part', '#top'],
    ['a missing key', `#join=${invitation.circleId}.${invitation.invite}`],
    ['a key that was cut short', `#join=${invitation.circleId}.${invitation.invite}.AAEC`],
    ['an id that is not one', `#join=nope.${invitation.invite}.${invitation.key}`],
    ['an id our events can’t use', `#join=7b0c1f4e-2d3a-0c5b-0e6f-9a0b1c2d3e4f.${invitation.invite}.${invitation.key}`],
    ['something added at the end', `#join=${invitation.circleId}.${invitation.invite}.${invitation.key}.x`],
  ])('is refused when it has %s', (_, hash) => {
    expect(readLink(hash)).toBeNull()
  })
})
