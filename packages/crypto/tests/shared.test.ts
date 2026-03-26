import { describe, it, expect } from 'vitest'
import { arrayBufferToBase64, base64ToArrayBuffer } from '../src/shared.js'

describe('arrayBufferToBase64 / base64ToArrayBuffer', () => {
  it('roundtrips empty buffer', () => {
    const original = new Uint8Array([]).buffer as ArrayBuffer
    const encoded = arrayBufferToBase64(original)
    const decoded = base64ToArrayBuffer(encoded)
    expect(new Uint8Array(decoded)).toEqual(new Uint8Array(original))
  })

  it('roundtrips a single byte', () => {
    const original = new Uint8Array([0xff]).buffer as ArrayBuffer
    const encoded = arrayBufferToBase64(original)
    const decoded = base64ToArrayBuffer(encoded)
    expect(new Uint8Array(decoded)).toEqual(new Uint8Array([0xff]))
  })

  it('roundtrips small data', () => {
    const data = new Uint8Array([72, 101, 108, 108, 111]) // "Hello"
    const encoded = arrayBufferToBase64(data.buffer as ArrayBuffer)
    const decoded = base64ToArrayBuffer(encoded)
    expect(new Uint8Array(decoded)).toEqual(data)
  })

  it('roundtrips 256 bytes (all byte values)', () => {
    const data = new Uint8Array(256)
    for (let i = 0; i < 256; i++) data[i] = i
    const encoded = arrayBufferToBase64(data.buffer as ArrayBuffer)
    const decoded = base64ToArrayBuffer(encoded)
    expect(new Uint8Array(decoded)).toEqual(data)
  })

  it('roundtrips large random buffer (1024 bytes)', () => {
    const data = new Uint8Array(1024)
    for (let i = 0; i < 1024; i++) data[i] = Math.floor(Math.random() * 256)
    const encoded = arrayBufferToBase64(data.buffer as ArrayBuffer)
    const decoded = base64ToArrayBuffer(encoded)
    expect(new Uint8Array(decoded)).toEqual(data)
  })

  it('produces URL-safe output (no +, /, or = characters)', () => {
    // Use data that would produce +, /, and = in standard base64
    const data = new Uint8Array([0xfb, 0xff, 0xfe, 0x3e, 0x3f, 0x00, 0x01])
    const encoded = arrayBufferToBase64(data.buffer as ArrayBuffer)
    expect(encoded).not.toContain('+')
    expect(encoded).not.toContain('/')
    expect(encoded).not.toContain('=')
  })

  it('produces URL-safe output for all 256 byte values', () => {
    const data = new Uint8Array(256)
    for (let i = 0; i < 256; i++) data[i] = i
    const encoded = arrayBufferToBase64(data.buffer as ArrayBuffer)
    expect(encoded).not.toContain('+')
    expect(encoded).not.toContain('/')
    expect(encoded).not.toContain('=')
  })

  it('roundtrips data whose base64 length is not a multiple of 4', () => {
    // 1 byte => 2 base64 chars (no padding in URL-safe)
    const one = new Uint8Array([0xab]).buffer as ArrayBuffer
    expect(new Uint8Array(base64ToArrayBuffer(arrayBufferToBase64(one)))).toEqual(new Uint8Array(one))

    // 2 bytes => 3 base64 chars
    const two = new Uint8Array([0xab, 0xcd]).buffer as ArrayBuffer
    expect(new Uint8Array(base64ToArrayBuffer(arrayBufferToBase64(two)))).toEqual(new Uint8Array(two))

    // 3 bytes => 4 base64 chars (exact multiple)
    const three = new Uint8Array([0xab, 0xcd, 0xef]).buffer as ArrayBuffer
    expect(new Uint8Array(base64ToArrayBuffer(arrayBufferToBase64(three)))).toEqual(new Uint8Array(three))
  })
})
