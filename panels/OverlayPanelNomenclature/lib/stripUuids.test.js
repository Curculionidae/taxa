import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { stripUuids, hasUuid, stripUuidsInElement } from './stripUuids.js'

describe('stripUuids', () => {
  it('removes a UUID between separators', () => {
    assert.equal(
      stripUuids('Holotype; male, adult; 7969d101-32b7-49f0-87e4-d6ac4d85ac0d; deposited at: ZIN'),
      'Holotype; male, adult; deposited at: ZIN'
    )
  })

  it('removes several UUIDs', () => {
    assert.equal(
      stripUuids(
        'Syntypes (n= 4); bfd1f956-932f-4d13-ba05-4975c2754530; Bagdad, IV.1936. Syntype; male; 8fed4399-51ac-42a2-83f1-3b0800a1f353; Hille, 4.IV.36'
      ),
      'Syntypes (n= 4); Bagdad, IV.1936. Syntype; male; Hille, 4.IV.36'
    )
  })

  it('removes a leading UUID', () => {
    assert.equal(stripUuids('7969D101-32B7-49F0-87E4-D6AC4D85AC0D; male'), 'male')
  })

  it('keeps a UUID that is part of something longer', () => {
    for (const text of [
      'label: urn:uuid:7969d101-32b7-49f0-87e4-d6ac4d85ac0d',
      'see https://x.org/7969d101-32b7-49f0-87e4-d6ac4d85ac0d',
      'x7969d101-32b7-49f0-87e4-d6ac4d85ac0d',
      '7969d101-32b7-49f0-87e4-d6ac4d85ac0d-2'
    ]) {
      assert.equal(stripUuids(text), text)
      assert.equal(hasUuid(text), false)
    }
  })

  it('keeps catalog numbers', () => {
    const line = 'Holotype; female; NHRS-JLKB 000012345; ZMUH 123'
    assert.equal(stripUuids(line), line)
    assert.equal(hasUuid(line), false)
  })
})

describe('stripUuidsInElement', () => {
  // Minimal stand-in for the DOM: text nodes in document order.
  function fakeElement(values) {
    const nodes = values.map((nodeValue) => ({ nodeValue }))
    return {
      nodes,
      get textContent() { return nodes.map((n) => n.nodeValue).join('') },
      ownerDocument: {
        createTreeWalker: () => {
          let i = -1
          return {
            nextNode() { i++; return i < nodes.length },
            get currentNode() { return nodes[i] }
          }
        }
      }
    }
  }

  it('edits text only, so a link target is untouched', () => {
    // <a href=".../uuid">ZIN 1</a>: the href is not a text node
    const el = fakeElement(['Holotype; ', 'ZIN 1'])
    stripUuidsInElement(el)
    assert.deepEqual(el.nodes.map((n) => n.nodeValue), ['Holotype; ', 'ZIN 1'])
  })

  it('drops the doubled separator around a UUID in its own tag', () => {
    const el = fakeElement(['male; ', '7969d101-32b7-49f0-87e4-d6ac4d85ac0d', '; ZIN'])
    stripUuidsInElement(el)
    assert.equal(el.textContent, 'male; ZIN')
  })

  it('leaves separators alone when no UUID was removed between them', () => {
    const el = fakeElement(['a; 7969d101-32b7-49f0-87e4-d6ac4d85ac0d; b; ', '; c'])
    stripUuidsInElement(el)
    assert.equal(el.textContent, 'a; b; ; c')
  })
})
