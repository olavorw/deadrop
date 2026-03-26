/** Shared constants */
export const AES_KEY_LENGTH = 256
export const AES_IV_LENGTH = 12 // 96 bits for GCM
export const PBKDF2_ITERATIONS = 600_000
export const SALT_LENGTH = 16

/** Convert ArrayBuffer to URL-safe base64 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Convert URL-safe base64 to ArrayBuffer */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const padded = base64.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer as ArrayBuffer
}

/** Derive an AES-GCM key from a password using PBKDF2 (Web Crypto API) */
export async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  crypto: Crypto,
): Promise<CryptoKey> {
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    true,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  )
}

/** Wrap (encrypt) an AES key with a password-derived wrapping key */
export async function wrapKeyWithPassword(
  keyToWrap: CryptoKey,
  password: string,
  cryptoImpl: Crypto,
): Promise<{ wrappedKey: string; salt: string; wrapIv: string }> {
  const salt = cryptoImpl.getRandomValues(new Uint8Array(SALT_LENGTH))
  const wrapIv = cryptoImpl.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const wrappingKey = await deriveKeyFromPassword(password, salt, cryptoImpl)

  const wrapped = await cryptoImpl.subtle.wrapKey('raw', keyToWrap, wrappingKey, {
    name: 'AES-GCM',
    iv: wrapIv,
  })

  return {
    wrappedKey: arrayBufferToBase64(wrapped),
    salt: arrayBufferToBase64(salt.buffer as ArrayBuffer),
    wrapIv: arrayBufferToBase64(wrapIv.buffer as ArrayBuffer),
  }
}

/** Unwrap (decrypt) an AES key using password-derived wrapping key */
export async function unwrapKeyWithPassword(
  wrappedKeyBase64: string,
  password: string,
  saltBase64: string,
  wrapIvBase64: string,
  cryptoImpl: Crypto,
): Promise<CryptoKey> {
  const salt = new Uint8Array(base64ToArrayBuffer(saltBase64))
  const wrapIv = base64ToArrayBuffer(wrapIvBase64)
  const wrappedKey = base64ToArrayBuffer(wrappedKeyBase64)
  const wrappingKey = await deriveKeyFromPassword(password, salt, cryptoImpl)

  return cryptoImpl.subtle.unwrapKey(
    'raw',
    wrappedKey,
    wrappingKey,
    { name: 'AES-GCM', iv: wrapIv },
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    true,
    ['encrypt', 'decrypt'],
  )
}
