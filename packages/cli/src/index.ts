#!/usr/bin/env node

import { randomBytes, createCipheriv, createDecipheriv, pbkdf2Sync } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { createInterface } from 'node:readline'
import { getExpiryDate, CHUNK_SIZE, MAX_DROP_SIZE } from '@deadrop/types'

const API_URL = process.env.DEADROP_API_URL ?? 'http://localhost:3001'
const WEB_URL = process.env.DEADROP_WEB_URL ?? 'http://localhost:3000'
const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const PBKDF2_ITERATIONS = 600_000
const SALT_LENGTH = 16

function printHelp() {
  console.log(`
  deadrop cli

  Usage:
    deadrop send <text>              Encrypt and upload text
    deadrop send-file <path>         Encrypt and upload a file
    deadrop get <url>                Fetch and decrypt a drop
    deadrop help                     Show this help

  Options:
    --expiry <1h|24h|7d|30d>         Set expiry (default: 24h)
    --burn                           Burn after read
    --max-views <n>                  Max view count
    --password <pw>                  Password protect the drop
    --output <path>                  Output file path (for get)

  Environment:
    DEADROP_API_URL                  API base URL (default: http://localhost:3001)
    DEADROP_WEB_URL                  Web UI URL (default: http://localhost:3000)
`)
}

function encryptData(plaintext: Buffer): { encrypted: string; iv: string; key: string } {
  const key = randomBytes(32)
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: 16 })
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
  return {
    encrypted: encrypted.toString('base64url'),
    iv: iv.toString('base64url'),
    key: key.toString('base64url'),
  }
}

function decryptData(encryptedB64: string, keyB64: string, ivB64: string): Buffer {
  const key = Buffer.from(keyB64, 'base64url')
  const iv = Buffer.from(ivB64, 'base64url')
  const data = Buffer.from(encryptedB64, 'base64url')
  const authTag = data.subarray(data.length - 16)
  const ciphertext = data.subarray(0, data.length - 16)
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: 16 })
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

function wrapKey(
  keyB64: string,
  password: string,
): { wrappedKey: string; salt: string; wrapIv: string } {
  const salt = randomBytes(SALT_LENGTH)
  const wrapIv = randomBytes(IV_LENGTH)
  const derivedKey = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
  const keyBuf = Buffer.from(keyB64, 'base64url')
  const cipher = createCipheriv(ALGORITHM, derivedKey, wrapIv, { authTagLength: 16 })
  const wrapped = Buffer.concat([cipher.update(keyBuf), cipher.final(), cipher.getAuthTag()])
  return {
    wrappedKey: wrapped.toString('base64url'),
    salt: salt.toString('base64url'),
    wrapIv: wrapIv.toString('base64url'),
  }
}

function unwrapKeyData(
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
  const decipher = createDecipheriv(ALGORITHM, derivedKey, wrapIv, { authTagLength: 16 })
  decipher.setAuthTag(authTag)
  const key = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return key.toString('base64url')
}

function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LENGTH)
  const hash = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
  return salt.toString('hex') + ':' + hash.toString('hex')
}

function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      resolve(answer)
    })
  })
}

function parseArgs(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = []
  const flags: Record<string, string | boolean> = {}
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const flag = args[i].slice(2)
      const next = args[i + 1]
      if (next && !next.startsWith('--')) {
        flags[flag] = next
        i++
      } else {
        flags[flag] = true
      }
    } else {
      positional.push(args[i])
    }
  }
  return { positional, flags }
}

function progressBar(current: number, total: number, label: string) {
  const width = 30
  const pct = current / total
  const filled = Math.round(width * pct)
  const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(width - filled)
  process.stdout.write(`\r  ${label} [${bar}] ${Math.round(pct * 100)}%`)
  if (current === total) process.stdout.write('\n')
}

async function sendText(text: string, flags: Record<string, string | boolean>) {
  const pw = flags.password as string | undefined
  console.log('  encrypting...')
  const { encrypted, iv, key } = encryptData(Buffer.from(text, 'utf-8'))

  let shareKey = key
  let salt: string | undefined
  let passwordHash: string | undefined

  if (pw) {
    const wrapped = wrapKey(key, pw)
    shareKey = wrapped.wrappedKey + '.' + wrapped.wrapIv
    salt = wrapped.salt
    passwordHash = hashPassword(pw)
  }

  console.log('  uploading...')
  const res = await fetch(`${API_URL}/drops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      encrypted_blob: encrypted,
      iv,
      salt,
      expiry: (flags.expiry as string) ?? '24h',
      burn_after_read: !!flags.burn,
      max_views: flags['max-views'] ? parseInt(flags['max-views'] as string, 10) : undefined,
      password_protected: !!pw,
      password_hash: passwordHash,
      content_type: 'text',
      size: text.length,
    }),
  })

  if (!res.ok) {
    const err = await res.json()
    console.error(`  error: ${err.message ?? err.error}`)
    process.exit(1)
  }

  const result = (await res.json()) as { id: string; expires_at: string }
  const url = `${WEB_URL}/d/${result.id}#${shareKey}`

  console.log(`\n  drop created`)
  console.log(`  ${url}`)
  console.log(`  expires: ${result.expires_at}`)
  if (pw) console.log(`  password protected`)
  console.log()
}

async function sendFile(path: string, flags: Record<string, string | boolean>) {
  const data = readFileSync(path)
  const name = basename(path)
  const pw = flags.password as string | undefined

  if (data.length > MAX_DROP_SIZE) {
    console.error(`  error: file exceeds maximum size of 100MB`)
    process.exit(1)
  }

  console.log(`  encrypting ${name} (${(data.length / 1024).toFixed(1)} KB)...`)

  const key = randomBytes(32).toString('base64url')
  let shareKey = key
  let salt: string | undefined
  let passwordHash: string | undefined

  if (pw) {
    const wrapped = wrapKey(key, pw)
    shareKey = wrapped.wrappedKey + '.' + wrapped.wrapIv
    salt = wrapped.salt
    passwordHash = hashPassword(pw)
  }

  if (data.length <= CHUNK_SIZE) {
    // Single upload
    const { encrypted, iv } = (() => {
      const keyBuf = Buffer.from(key, 'base64url')
      const iv = randomBytes(IV_LENGTH)
      const cipher = createCipheriv(ALGORITHM, keyBuf, iv, { authTagLength: 16 })
      const enc = Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()])
      return { encrypted: enc.toString('base64url'), iv: iv.toString('base64url') }
    })()

    console.log('  uploading...')
    const res = await fetch(`${API_URL}/drops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        encrypted_blob: encrypted,
        iv,
        salt,
        expiry: (flags.expiry as string) ?? '24h',
        burn_after_read: !!flags.burn,
        max_views: flags['max-views'] ? parseInt(flags['max-views'] as string, 10) : undefined,
        password_protected: !!pw,
        password_hash: passwordHash,
        content_type: 'file',
        file_name: name,
        size: data.length,
      }),
    })

    if (!res.ok) {
      const err = await res.json()
      console.error(`  error: ${err.message ?? err.error}`)
      process.exit(1)
    }

    const result = (await res.json()) as { id: string; expires_at: string }
    const url = `${WEB_URL}/d/${result.id}#${shareKey}`

    console.log(`\n  drop created`)
    console.log(`  ${url}`)
    console.log(`  expires: ${result.expires_at}\n`)
  } else {
    // Chunked upload
    const totalChunks = Math.ceil(data.length / CHUNK_SIZE)
    console.log(`  chunked upload: ${totalChunks} chunks`)

    // Encrypt a header blob
    const headerJson = JSON.stringify({ fileName: name, size: data.length, totalChunks })
    const { encrypted: headerBlob, iv: headerIv } = encryptData(Buffer.from(headerJson, 'utf-8'))

    const createRes = await fetch(`${API_URL}/drops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        encrypted_blob: headerBlob,
        iv: headerIv,
        salt,
        expiry: (flags.expiry as string) ?? '24h',
        burn_after_read: !!flags.burn,
        max_views: flags['max-views'] ? parseInt(flags['max-views'] as string, 10) : undefined,
        password_protected: !!pw,
        password_hash: passwordHash,
        content_type: 'file',
        file_name: name,
        size: data.length,
        total_chunks: totalChunks,
      }),
    })

    if (!createRes.ok) {
      const err = await createRes.json()
      console.error(`  error: ${err.message ?? err.error}`)
      process.exit(1)
    }

    const result = (await createRes.json()) as { id: string; expires_at: string }

    for (let i = 0; i < totalChunks; i++) {
      const chunk = data.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
      const keyBuf = Buffer.from(key, 'base64url')
      const iv = randomBytes(IV_LENGTH)
      const cipher = createCipheriv(ALGORITHM, keyBuf, iv, { authTagLength: 16 })
      const encrypted = Buffer.concat([cipher.update(chunk), cipher.final(), cipher.getAuthTag()])

      const chunkRes = await fetch(`${API_URL}/drops/chunks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drop_id: result.id,
          chunk_index: i,
          encrypted_blob: encrypted.toString('base64url'),
          iv: iv.toString('base64url'),
        }),
      })

      if (!chunkRes.ok) {
        const err = await chunkRes.json()
        console.error(`\n  error uploading chunk ${i}: ${err.message ?? err.error}`)
        process.exit(1)
      }

      progressBar(i + 1, totalChunks, 'uploading')
    }

    const url = `${WEB_URL}/d/${result.id}#${shareKey}`
    console.log(`\n  drop created`)
    console.log(`  ${url}`)
    console.log(`  expires: ${result.expires_at}\n`)
  }
}

async function getDropCmd(rawUrl: string, flags: Record<string, string | boolean>) {
  const url = new URL(rawUrl)
  const fragment = url.hash.slice(1)
  const id = url.pathname.split('/').pop()

  if (!fragment || !id) {
    console.error('  error: invalid drop URL')
    process.exit(1)
  }

  // Check if password-protected via metadata
  console.log('  fetching metadata...')
  const metaRes = await fetch(`${API_URL}/drops/${id}/meta`)
  if (!metaRes.ok) {
    const err = await metaRes.json()
    console.error(`  error: ${err.message ?? err.error}`)
    process.exit(1)
  }

  const meta = (await metaRes.json()) as {
    password_protected: boolean
    content_type: string
    file_name: string | null
    total_chunks: number
  }

  let key: string
  let drop: any

  if (meta.password_protected) {
    const pw = (flags.password as string) || (await prompt('  password: '))

    // Fragment is wrappedKey.wrapIv
    const dotIdx = fragment.lastIndexOf('.')
    if (dotIdx === -1) {
      console.error('  error: invalid URL format for password-protected drop')
      process.exit(1)
    }
    const wrappedKey = fragment.slice(0, dotIdx)
    const wrapIv = fragment.slice(dotIdx + 1)

    console.log('  authenticating...')
    const accessRes = await fetch(`${API_URL}/drops/${id}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    })

    if (!accessRes.ok) {
      const err = await accessRes.json()
      console.error(`  error: ${err.message ?? err.error}`)
      process.exit(1)
    }

    drop = await accessRes.json()

    console.log('  unwrapping key...')
    key = unwrapKeyData(wrappedKey, pw, drop.salt, wrapIv)
  } else {
    key = fragment
    console.log('  fetching drop...')
    const res = await fetch(`${API_URL}/drops/${id}`)
    if (!res.ok) {
      const err = await res.json()
      console.error(`  error: ${err.message ?? err.error}`)
      process.exit(1)
    }
    drop = await res.json()
  }

  console.log('  decrypting...')

  if (meta.total_chunks > 0) {
    // Chunked file: fetch and reassemble
    const chunksRes = await fetch(`${API_URL}/drops/${id}/chunks`)
    if (!chunksRes.ok) {
      const err = await chunksRes.json()
      console.error(`  error: ${err.message ?? err.error}`)
      process.exit(1)
    }

    const { chunks } = (await chunksRes.json()) as {
      chunks: Array<{ chunk_index: number; encrypted_blob: string; iv: string }>
    }

    const parts: Buffer[] = []
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]
      parts.push(decryptData(chunk.encrypted_blob, key, chunk.iv))
      progressBar(i + 1, chunks.length, 'decrypting')
    }

    const outPath = (flags.output as string) ?? meta.file_name ?? 'deadrop-file'
    writeFileSync(outPath, Buffer.concat(parts))
    console.log(`  file saved to ${outPath}\n`)
  } else if (meta.content_type === 'file') {
    const decrypted = decryptData(drop.encrypted_blob, key, drop.iv)
    const outPath = (flags.output as string) ?? meta.file_name ?? 'deadrop-file'
    writeFileSync(outPath, decrypted)
    console.log(`\n  file saved to ${outPath}\n`)
  } else {
    const decrypted = decryptData(drop.encrypted_blob, key, drop.iv)
    console.log(`\n  decrypted content:\n`)
    console.log(decrypted.toString('utf-8'))
    console.log()
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2))
  const command = positional[0]

  switch (command) {
    case 'send':
      if (!positional[1]) {
        console.error('  error: provide text to send')
        process.exit(1)
      }
      await sendText(positional.slice(1).join(' '), flags)
      break
    case 'send-file':
      if (!positional[1]) {
        console.error('  error: provide file path')
        process.exit(1)
      }
      await sendFile(positional[1], flags)
      break
    case 'get':
      if (!positional[1]) {
        console.error('  error: provide drop URL')
        process.exit(1)
      }
      await getDropCmd(positional[1], flags)
      break
    case 'help':
    case undefined:
      printHelp()
      break
    default:
      console.error(`  unknown command: ${command}`)
      printHelp()
      process.exit(1)
  }
}

main().catch((err) => {
  console.error(`  fatal: ${err.message}`)
  process.exit(1)
})
