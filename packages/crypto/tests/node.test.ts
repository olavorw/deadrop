import { describe, it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import {
  generateKeyNode,
  encryptNode,
  decryptNode,
  encryptBuffer,
  decryptBuffer,
  wrapKeyNode,
  unwrapKeyNode,
  hashPassword,
  verifyPassword,
} from '../src/node.js'

describe('generateKeyNode', () => {
  it('returns a 64-character hex string', () => {
    const key = generateKeyNode()
    expect(key).toHaveLength(64)
    expect(key).toMatch(/^[0-9a-f]{64}$/)
  })

  it('generates unique keys on each call', () => {
    const keys = new Set(Array.from({ length: 10 }, () => generateKeyNode()))
    expect(keys.size).toBe(10)
  })
})

describe('encryptNode / decryptNode', () => {
  it('roundtrips a simple string', () => {
    const key = generateKeyNode()
    const plaintext = 'Hello, deadrop!'
    const { encrypted, iv, tag } = encryptNode(plaintext, key)
    const decrypted = decryptNode(encrypted, key, iv, tag)
    expect(decrypted).toBe(plaintext)
  })

  it('roundtrips an empty string', () => {
    const key = generateKeyNode()
    const { encrypted, iv, tag } = encryptNode('', key)
    const decrypted = decryptNode(encrypted, key, iv, tag)
    expect(decrypted).toBe('')
  })

  it('roundtrips unicode content', () => {
    const key = generateKeyNode()
    const plaintext = 'Emoji: \u{1F680}\u{1F30D} and accents: \u00E9\u00E0\u00FC\u00F1'
    const { encrypted, iv, tag } = encryptNode(plaintext, key)
    const decrypted = decryptNode(encrypted, key, iv, tag)
    expect(decrypted).toBe(plaintext)
  })

  it('returns hex-encoded values', () => {
    const key = generateKeyNode()
    const { encrypted, iv, tag } = encryptNode('test', key)
    expect(encrypted).toMatch(/^[0-9a-f]+$/)
    expect(iv).toMatch(/^[0-9a-f]+$/)
    expect(tag).toMatch(/^[0-9a-f]+$/)
  })

  it('produces a 24-char hex IV (12 bytes)', () => {
    const key = generateKeyNode()
    const { iv } = encryptNode('test', key)
    expect(iv).toHaveLength(24)
  })

  it('produces a 32-char hex auth tag (16 bytes)', () => {
    const key = generateKeyNode()
    const { tag } = encryptNode('test', key)
    expect(tag).toHaveLength(32)
  })

  it('fails to decrypt with wrong key', () => {
    const key1 = generateKeyNode()
    const key2 = generateKeyNode()
    const { encrypted, iv, tag } = encryptNode('secret', key1)
    expect(() => decryptNode(encrypted, key2, iv, tag)).toThrow()
  })

  it('fails to decrypt with tampered ciphertext', () => {
    const key = generateKeyNode()
    const { encrypted, iv, tag } = encryptNode('secret', key)
    const tampered = encrypted.slice(0, -2) + 'ff'
    expect(() => decryptNode(tampered, key, iv, tag)).toThrow()
  })

  it('fails to decrypt with tampered auth tag', () => {
    const key = generateKeyNode()
    const { encrypted, iv, tag } = encryptNode('secret', key)
    const tampered = tag.slice(0, -2) + 'ff'
    expect(() => decryptNode(encrypted, key, iv, tampered)).toThrow()
  })
})

describe('encryptBuffer / decryptBuffer', () => {
  function makeBase64urlKey(): string {
    return randomBytes(32).toString('base64url')
  }

  it('roundtrips binary data', () => {
    const key = makeBase64urlKey()
    const original = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd])
    const { encrypted, iv } = encryptBuffer(original, key)
    const decrypted = decryptBuffer(encrypted, key, iv)
    expect(decrypted).toEqual(original)
  })

  it('roundtrips a large buffer (64 KB)', () => {
    const key = makeBase64urlKey()
    const original = randomBytes(65536)
    const { encrypted, iv } = encryptBuffer(original, key)
    const decrypted = decryptBuffer(encrypted, key, iv)
    expect(decrypted).toEqual(original)
  })

  it('roundtrips an empty buffer', () => {
    const key = makeBase64urlKey()
    const original = Buffer.alloc(0)
    const { encrypted, iv } = encryptBuffer(original, key)
    const decrypted = decryptBuffer(encrypted, key, iv)
    expect(decrypted).toEqual(original)
  })

  it('returns base64url-encoded values', () => {
    const key = makeBase64urlKey()
    const { encrypted, iv } = encryptBuffer(Buffer.from('test'), key)
    expect(encrypted).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(iv).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('fails to decrypt with wrong key', () => {
    const key1 = makeBase64urlKey()
    const key2 = makeBase64urlKey()
    const { encrypted, iv } = encryptBuffer(Buffer.from('secret'), key1)
    expect(() => decryptBuffer(encrypted, key2, iv)).toThrow()
  })
})

describe('wrapKeyNode / unwrapKeyNode', () => {
  function makeBase64urlKey(): string {
    return randomBytes(32).toString('base64url')
  }

  it('roundtrips a key with a password', () => {
    const originalKey = makeBase64urlKey()
    const password = 'strong-password-123!'
    const { wrappedKey, salt, wrapIv } = wrapKeyNode(originalKey, password)
    const unwrapped = unwrapKeyNode(wrappedKey, password, salt, wrapIv)
    expect(unwrapped).toBe(originalKey)
  })

  it('returns base64url-encoded values', () => {
    const key = makeBase64urlKey()
    const { wrappedKey, salt, wrapIv } = wrapKeyNode(key, 'pw')
    expect(wrappedKey).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(salt).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(wrapIv).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('fails to unwrap with wrong password', () => {
    const key = makeBase64urlKey()
    const { wrappedKey, salt, wrapIv } = wrapKeyNode(key, 'correct')
    expect(() => unwrapKeyNode(wrappedKey, 'wrong', salt, wrapIv)).toThrow()
  })

  it('produces different wrapped keys for the same input (random salt/iv)', () => {
    const key = makeBase64urlKey()
    const password = 'test'
    const wrap1 = wrapKeyNode(key, password)
    const wrap2 = wrapKeyNode(key, password)
    expect(wrap1.wrappedKey).not.toBe(wrap2.wrappedKey)
  })
})

describe('hashPassword', () => {
  it('returns salt:hash format', () => {
    const result = hashPassword('my-password')
    const parts = result.split(':')
    expect(parts).toHaveLength(2)
    expect(parts[0]).toMatch(/^[0-9a-f]+$/)
    expect(parts[1]).toMatch(/^[0-9a-f]+$/)
  })

  it('salt is 32 hex chars (16 bytes)', () => {
    const result = hashPassword('pw')
    const salt = result.split(':')[0]
    expect(salt).toHaveLength(32)
  })

  it('hash is 64 hex chars (32 bytes)', () => {
    const result = hashPassword('pw')
    const hash = result.split(':')[1]
    expect(hash).toHaveLength(64)
  })

  it('produces different hashes for the same password (random salt)', () => {
    const h1 = hashPassword('same-password')
    const h2 = hashPassword('same-password')
    expect(h1).not.toBe(h2)
  })
})

describe('verifyPassword', () => {
  it('returns true for correct password', () => {
    const stored = hashPassword('correct-password')
    expect(verifyPassword('correct-password', stored)).toBe(true)
  })

  it('returns false for incorrect password', () => {
    const stored = hashPassword('correct-password')
    expect(verifyPassword('wrong-password', stored)).toBe(false)
  })

  it('returns false for empty stored string', () => {
    expect(verifyPassword('password', '')).toBe(false)
  })

  it('returns false for malformed stored string (no colon)', () => {
    expect(verifyPassword('password', 'nocolonhere')).toBe(false)
  })

  it('verifies password consistently across multiple calls', () => {
    const stored = hashPassword('test-pw')
    for (let i = 0; i < 5; i++) {
      expect(verifyPassword('test-pw', stored)).toBe(true)
      expect(verifyPassword('other', stored)).toBe(false)
    }
  })
})
