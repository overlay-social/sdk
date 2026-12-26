import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')

// BRC-100 wallets refuse an action or output description outside 5 to 50
// characters, so an example that breaks the rule fails for whoever copies it.
describe('README examples', () => {
  const descriptions = [...readme.matchAll(/\b(?:description|outputDescription): '([^']*)'/g)].map((m) => m[1]!)

  it('has action descriptions to check', () => {
    expect(descriptions.length).toBeGreaterThan(8)
  })

  it.each(descriptions)('"%s" is a description a wallet accepts', (d) => {
    expect(d.length).toBeGreaterThanOrEqual(5)
    expect(d.length).toBeLessThanOrEqual(50)
  })
})
