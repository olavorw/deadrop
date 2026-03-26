/**
 * Browser encryption utilities using Web Crypto API
 */
import {
  AES_KEY_LENGTH,
  AES_IV_LENGTH,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  wrapKeyWithPassword,
  unwrapKeyWithPassword,
} from './shared.js'

export { arrayBufferToBase64, base64ToArrayBuffer }

/** Generate a random AES-256-GCM key and return it as base64 */
export async function generateKey(): Promise<{ key: string; rawKey: CryptoKey }> {
  const cryptoKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: AES_KEY_LENGTH },
    true,
    ['encrypt', 'decrypt'],
  )
  const exported = await crypto.subtle.exportKey('raw', cryptoKey)
  return {
    key: arrayBufferToBase64(exported),
    rawKey: cryptoKey,
  }
}

/** Import a base64 key string into a CryptoKey */
export async function importKey(keyBase64: string): Promise<CryptoKey> {
  const keyBuffer = base64ToArrayBuffer(keyBase64)
  return crypto.subtle.importKey('raw', keyBuffer, { name: 'AES-GCM', length: AES_KEY_LENGTH }, true, [
    'encrypt',
    'decrypt',
  ])
}

/** Encrypt plaintext, returning base64-encoded ciphertext and IV */
export async function encryptText(
  plaintext: string,
  keyBase64: string,
): Promise<{ encrypted: string; iv: string }> {
  const cryptoKey = await importKey(keyBase64)
  const iv = crypto.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const encoder = new TextEncoder()
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    encoder.encode(plaintext),
  )
  return {
    encrypted: arrayBufferToBase64(ciphertext),
    iv: arrayBufferToBase64(iv.buffer as ArrayBuffer),
  }
}

/** Encrypt binary data, returning base64-encoded ciphertext and IV */
export async function encryptBinary(
  data: ArrayBuffer,
  keyBase64: string,
): Promise<{ encrypted: string; iv: string }> {
  const cryptoKey = await importKey(keyBase64)
  const iv = crypto.getRandomValues(new Uint8Array(AES_IV_LENGTH))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, data)
  return {
    encrypted: arrayBufferToBase64(ciphertext),
    iv: arrayBufferToBase64(iv.buffer as ArrayBuffer),
  }
}

/** Decrypt base64-encoded ciphertext with the given key and IV */
export async function decryptText(
  encryptedBase64: string,
  keyBase64: string,
  ivBase64: string,
): Promise<string> {
  const cryptoKey = await importKey(keyBase64)
  const iv = base64ToArrayBuffer(ivBase64)
  const ciphertext = base64ToArrayBuffer(encryptedBase64)
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, ciphertext)
  return new TextDecoder().decode(plaintext)
}

/** Decrypt base64-encoded ciphertext to raw binary */
export async function decryptBinary(
  encryptedBase64: string,
  keyBase64: string,
  ivBase64: string,
): Promise<ArrayBuffer> {
  const cryptoKey = await importKey(keyBase64)
  const iv = base64ToArrayBuffer(ivBase64)
  const ciphertext = base64ToArrayBuffer(encryptedBase64)
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, ciphertext)
}

/** Wrap an AES key with a password for password-protected drops */
export async function wrapKey(
  password: string,
  keyBase64: string,
): Promise<{ wrappedKey: string; salt: string; wrapIv: string }> {
  const cryptoKey = await importKey(keyBase64)
  return wrapKeyWithPassword(cryptoKey, password, crypto)
}

/** Unwrap a password-protected AES key */
export async function unwrapKey(
  wrappedKeyBase64: string,
  password: string,
  saltBase64: string,
  wrapIvBase64: string,
): Promise<string> {
  const cryptoKey = await unwrapKeyWithPassword(wrappedKeyBase64, password, saltBase64, wrapIvBase64, crypto)
  const exported = await crypto.subtle.exportKey('raw', cryptoKey)
  return arrayBufferToBase64(exported)
}
