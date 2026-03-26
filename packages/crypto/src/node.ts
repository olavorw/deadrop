/**
 * Node.js encryption utilities using node:crypto
 */
import { randomBytes, createCipheriv, createDecipheriv, pbkdf2Sync, timingSafeEqual } from 'node:crypto'
import { AES_IV_LENGTH, PBKDF2_ITERATIONS, SALT_LENGTH } from './shared.js'

const ALGORITHM = 'aes-256-gcm'
const AUTH_TAG_LENGTH = 16

/** Generate a random 256-bit key as hex */
export function generateKeyNode(): string {
  return randomBytes(32).toString('hex')
}

/** Encrypt plaintext with AES-256-GCM, returning hex-encoded ciphertext, IV, and auth tag */
export function encryptNode(
  plaintext: string,
  keyHex: string,
): { encrypted: string; iv: string; tag: string } {
  const key = Buffer.from(keyHex, 'hex')
  const iv = randomBytes(AES_IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  let encrypted = cipher.update(plaintext, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  const tag = cipher.getAuthTag().toString('hex')
  return { encrypted, iv: iv.toString('hex'), tag }
}

/** Decrypt hex-encoded ciphertext with AES-256-GCM */
export function decryptNode(
  encryptedHex: string,
  keyHex: string,
  ivHex: string,
  tagHex: string,
): string {
  const key = Buffer.from(keyHex, 'hex')
  const iv = Buffer.from(ivHex, 'hex')
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

/** Encrypt binary data with AES-256-GCM, return base64url ciphertext (with auth tag appended) */
export function encryptBuffer(data: Buffer, keyB64: string): { encrypted: string; iv: string } {
  const key = Buffer.from(keyB64, 'base64url')
  const iv = randomBytes(AES_IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  const encrypted = Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()])
  return {
    encrypted: encrypted.toString('base64url'),
    iv: iv.toString('base64url'),
  }
}

/** Decrypt base64url ciphertext (with auth tag appended) */
export function decryptBuffer(encryptedB64: string, keyB64: string, ivB64: string): Buffer {
  const key = Buffer.from(keyB64, 'base64url')
  const iv = Buffer.from(ivB64, 'base64url')
  const data = Buffer.from(encryptedB64, 'base64url')
  const authTag = data.subarray(data.length - 16)
  const ciphertext = data.subarray(0, data.length - 16)
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

/** Derive a PBKDF2 key from password and wrap an AES key (Node.js) */
export function wrapKeyNode(
  keyB64: string,
  password: string,
): { wrappedKey: string; salt: string; wrapIv: string } {
  const salt = randomBytes(SALT_LENGTH)
  const wrapIv = randomBytes(AES_IV_LENGTH)
  const derivedKey = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')

  const keyBuf = Buffer.from(keyB64, 'base64url')
  const cipher = createCipheriv(ALGORITHM, derivedKey, wrapIv, { authTagLength: AUTH_TAG_LENGTH })
  const wrapped = Buffer.concat([cipher.update(keyBuf), cipher.final(), cipher.getAuthTag()])

  return {
    wrappedKey: wrapped.toString('base64url'),
    salt: salt.toString('base64url'),
    wrapIv: wrapIv.toString('base64url'),
  }
}

/** Unwrap a password-protected AES key (Node.js) */
export function unwrapKeyNode(
  wrappedKeyB64: string,
  password: string,
  saltB64: string,
  wrapIvB64: string,
): string {
  const salt = Buffer.from(saltB64, 'base64url')
  const wrapIv = Buffer.from(wrapIvB64, 'base64url')
  const derivedKey = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')

  const wrapped = Buffer.from(wrappedKeyB64, 'base64url')
  const authTag = wrapped.subarray(wrapped.length - 16)
  const ciphertext = wrapped.subarray(0, wrapped.length - 16)

  const decipher = createDecipheriv(ALGORITHM, derivedKey, wrapIv, { authTagLength: AUTH_TAG_LENGTH })
  decipher.setAuthTag(authTag)
  const key = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return key.toString('base64url')
}

/** Hash a password with bcrypt-style PBKDF2 for server-side pre-check */
export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LENGTH)
  const hash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
  return salt.toString('hex') + ':' + hash.toString('hex')
}

/** Verify a password against a stored hash using constant-time comparison */
export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':')
  if (!saltHex || !hashHex) return false
  const salt = Buffer.from(saltHex, 'hex')
  const expectedHash = Buffer.from(hashHex, 'hex')
  const actualHash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
  return timingSafeEqual(expectedHash, actualHash)
}
