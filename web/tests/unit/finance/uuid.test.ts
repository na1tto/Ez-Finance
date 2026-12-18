// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { importNamespace, uuidV5 } from '../../../src/finance/model/uuid'

describe('uuidV5', () => {
  it('segue a RFC 4122 (vetor conhecido)', async () => {
    expect(await uuidV5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'python.org')).toBe(
      '886313e1-3b8a-5372-9b90-0c9aee199e5d',
    )
  })

  it('é determinístico e sensível ao nome', async () => {
    const a = await uuidV5(importNamespace, 'ofx:u:1:2:F1')
    expect(await uuidV5(importNamespace, 'ofx:u:1:2:F1')).toBe(a)
    expect(await uuidV5(importNamespace, 'ofx:u:1:2:F2')).not.toBe(a)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})
