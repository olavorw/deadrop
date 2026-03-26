'use client'

/**
 * Browser-side encryption helpers wrapping @deadrop/crypto
 */

const AES_KEY_LENGTH = 256
const AES_IV_LENGTH = 12
const PBKDF2_ITERATIONS = 600_000
const SALT_LENGTH = 16
const CHUNK_SIZE = 1024 * 1024 // 1MB

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const padded =
    base64.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer as ArrayBuffer
}

export async function generateKey(): Promise<string> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: AES_KEY_LENGTH }, true, [
    'encrypt',
    'decrypt',
  ])
  const exported = await crypto.subtle.exportKey('raw', key)
  return arrayBufferToBase64(exported)
}

async function importKey(keyBase64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    base64ToArrayBuffer(keyBase64),
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    true,
    ['encrypt', 'decrypt'],
  )
}

export async function encrypt(
  plaintext: string,
  keyBase64: string,
): Promise<{ encrypted: string; iv: string }> {
  const key = await importKey(keyBase64)
  const iv = crypto.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  )
  return {
    encrypted: arrayBufferToBase64(ciphertext),
    iv: arrayBufferToBase64(iv.buffer as ArrayBuffer),
  }
}

export async function encryptBinary(
  data: ArrayBuffer,
  keyBase64: string,
): Promise<{ encrypted: string; iv: string }> {
  const key = await importKey(keyBase64)
  const iv = crypto.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)
  return {
    encrypted: arrayBufferToBase64(ciphertext),
    iv: arrayBufferToBase64(iv.buffer as ArrayBuffer),
  }
}

export async function decrypt(
  encryptedBase64: string,
  keyBase64: string,
  ivBase64: string,
): Promise<string> {
  const key = await importKey(keyBase64)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToArrayBuffer(ivBase64) },
    key,
    base64ToArrayBuffer(encryptedBase64),
  )
  return new TextDecoder().decode(plaintext)
}

export async function decryptBinary(
  encryptedBase64: string,
  keyBase64: string,
  ivBase64: string,
): Promise<ArrayBuffer> {
  const key = await importKey(keyBase64)
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToArrayBuffer(ivBase64) },
    key,
    base64ToArrayBuffer(encryptedBase64),
  )
}

/** Split a file into CHUNK_SIZE pieces */
export function chunkFile(data: ArrayBuffer): ArrayBuffer[] {
  const chunks: ArrayBuffer[] = []
  for (let offset = 0; offset < data.byteLength; offset += CHUNK_SIZE) {
    chunks.push(data.slice(offset, offset + CHUNK_SIZE))
  }
  return chunks
}

/** Derive PBKDF2 wrapping key from password */
async function deriveWrappingKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['wrapKey', 'unwrapKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

/** Wrap (encrypt) the AES data key with a password-derived key */
export async function wrapKey(
  keyBase64: string,
  password: string,
): Promise<{ wrappedKey: string; salt: string; wrapIv: string }> {
  const rawKey = await importKey(keyBase64)
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH))
  const wrapIv = crypto.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const wrappingKey = await deriveWrappingKey(password, salt)

  const wrapped = await crypto.subtle.wrapKey('raw', rawKey, wrappingKey, {
    name: 'AES-GCM',
    iv: wrapIv,
  })

  return {
    wrappedKey: arrayBufferToBase64(wrapped),
    salt: arrayBufferToBase64(salt.buffer as ArrayBuffer),
    wrapIv: arrayBufferToBase64(wrapIv.buffer as ArrayBuffer),
  }
}

/** Unwrap a password-protected data key */
export async function unwrapKey(
  wrappedKeyBase64: string,
  password: string,
  saltBase64: string,
  wrapIvBase64: string,
): Promise<string> {
  const salt = new Uint8Array(base64ToArrayBuffer(saltBase64))
  const wrappingKey = await deriveWrappingKey(password, salt)

  const unwrapped = await crypto.subtle.unwrapKey(
    'raw',
    base64ToArrayBuffer(wrappedKeyBase64),
    wrappingKey,
    { name: 'AES-GCM', iv: base64ToArrayBuffer(wrapIvBase64) },
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    true,
    ['encrypt', 'decrypt'],
  )

  const exported = await crypto.subtle.exportKey('raw', unwrapped)
  return arrayBufferToBase64(exported)
}

/** Hash password for server-side pre-check (PBKDF2-based, same as Node) */
export async function hashPasswordForServer(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH))
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const hashBits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  )
  // Format: saltHex:hashHex (matches Node verifyPassword format)
  const saltHex = Array.from(salt)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const hashHex = Array.from(new Uint8Array(hashBits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return saltHex + ':' + hashHex
}
