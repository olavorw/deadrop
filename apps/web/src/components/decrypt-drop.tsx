'use client'

import { useState, useEffect } from 'react'
import { getDrop, getDropMeta, getChunks } from '@/lib/api'
import { decrypt, decryptBinary, unwrapKey, base64ToArrayBuffer } from '@/lib/crypto'
import { Button } from '@/components/ui/button'
import { Lock, Unlock, Download, AlertTriangle, Copy, Check, KeyRound } from 'lucide-react'
import type { DropMetadata } from '@deadrop/types'

interface DecryptDropProps {
  dropId: string
}

type State = 'loading' | 'ready' | 'password_prompt' | 'decrypting' | 'decrypted' | 'error'

export function DecryptDrop({ dropId }: DecryptDropProps) {
  const [state, setState] = useState<State>('loading')
  const [error, setError] = useState('')
  const [meta, setMeta] = useState<DropMetadata | null>(null)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [plaintext, setPlaintext] = useState('')
  const [fileBlob, setFileBlob] = useState<Blob | null>(null)
  const [copied, setCopied] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<{
    current: number
    total: number
  } | null>(null)

  useEffect(() => {
    const fragment = window.location.hash.slice(1)
    if (!fragment) {
      setError('No decryption key found in URL. The link may be incomplete.')
      setState('error')
      return
    }

    getDropMeta(dropId)
      .then((metadata) => {
        setMeta(metadata)
        if (metadata.password_protected) {
          setState('password_prompt')
        } else {
          setState('ready')
        }
      })
      .catch((err) => {
        setError(err.message)
        setState('error')
      })
  }, [dropId])

  const resolveKey = async (): Promise<string> => {
    const fragment = window.location.hash.slice(1)

    if (meta?.password_protected && password) {
      // Fragment contains wrappedKey.wrapIv — need to unwrap with password
      const dotIndex = fragment.lastIndexOf('.')
      if (dotIndex === -1) throw new Error('Invalid key format in URL')
      const wrappedKey = fragment.slice(0, dotIndex)
      const wrapIv = fragment.slice(dotIndex + 1)

      // We also need the salt from the drop response
      const drop = await getDrop(dropId, password)
      if (!drop.salt) throw new Error('Missing salt for password-protected drop')

      const dataKey = await unwrapKey(wrappedKey, password, drop.salt, wrapIv)
      return { key: dataKey, drop } as any
    }

    return fragment
  }

  const handleDecrypt = async (providedPassword?: string) => {
    const pw = providedPassword ?? password
    setState('decrypting')
    setPasswordError('')

    try {
      const fragment = window.location.hash.slice(1)
      let key: string
      let drop: Awaited<ReturnType<typeof getDrop>>

      if (meta?.password_protected) {
        // Fragment is wrappedKey.wrapIv
        const dotIndex = fragment.lastIndexOf('.')
        if (dotIndex === -1) throw new Error('Invalid key format in URL')
        const wrappedKey = fragment.slice(0, dotIndex)
        const wrapIv = fragment.slice(dotIndex + 1)

        try {
          drop = await getDrop(dropId, pw)
        } catch (err: any) {
          if (
            err.message?.includes('Incorrect password') ||
            err.message?.includes('password')
          ) {
            setPasswordError('Wrong password')
            setState('password_prompt')
            return
          }
          throw err
        }

        if (!drop.salt) throw new Error('Missing salt for password-protected drop')
        try {
          key = await unwrapKey(wrappedKey, pw, drop.salt, wrapIv)
        } catch {
          setPasswordError('Wrong password — could not unwrap key')
          setState('password_prompt')
          return
        }
      } else {
        key = fragment
        drop = await getDrop(dropId)
      }

      // Handle chunked drops
      if (drop.metadata.total_chunks > 0) {
        // Decrypt header to get file info
        const headerJson = await decrypt(drop.encrypted_blob, key, drop.iv)
        const header = JSON.parse(headerJson)

        // Download and decrypt all chunks
        const { chunks } = await getChunks(dropId)
        setDownloadProgress({ current: 0, total: chunks.length })

        const decryptedParts: ArrayBuffer[] = []
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i]
          const decryptedChunk = await decryptBinary(chunk.encrypted_blob, key, chunk.iv)
          decryptedParts.push(decryptedChunk)
          setDownloadProgress({ current: i + 1, total: chunks.length })
        }

        const blob = new Blob(decryptedParts)
        setFileBlob(blob)
        setDownloadProgress(null)
        setState('decrypted')
      } else if (drop.metadata.content_type === 'file') {
        // Single-chunk file
        const decryptedBuffer = await decryptBinary(drop.encrypted_blob, key, drop.iv)
        setFileBlob(new Blob([decryptedBuffer]))
        setState('decrypted')
      } else {
        // Text
        const result = await decrypt(drop.encrypted_blob, key, drop.iv)
        setPlaintext(result)
        setState('decrypted')
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Decryption failed — wrong key or corrupted data',
      )
      setState('error')
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(plaintext)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    if (!fileBlob) return
    const url = URL.createObjectURL(fileBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = meta?.file_name ?? 'deadrop-file'
    a.click()
    URL.revokeObjectURL(url)
  }

  // Loading skeleton
  if (state === 'loading') {
    return (
      <div className="animate-fade-in space-y-4 py-10">
        <div className="mx-auto h-10 w-10 animate-pulse rounded bg-bg-tertiary" />
        <div className="mx-auto h-5 w-48 animate-pulse rounded bg-bg-tertiary" />
        <div className="mx-auto h-4 w-64 animate-pulse rounded bg-bg-tertiary" />
        <div className="mx-auto mt-6 h-12 w-40 animate-pulse rounded bg-bg-tertiary" />
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="animate-fade-in py-10 text-center">
        <AlertTriangle size={40} className="mx-auto mb-4 text-danger" />
        <h2 className="mb-2 text-lg text-danger">Access failed</h2>
        <p className="text-sm text-text-muted">{error}</p>
        <Button variant="ghost" className="mt-6" onClick={() => (window.location.href = '/')}>
          Create a new drop
        </Button>
      </div>
    )
  }

  if (state === 'password_prompt') {
    return (
      <div className="animate-fade-in py-10 text-center">
        <KeyRound size={40} className="mx-auto mb-4 text-accent" />
        <h2 className="mb-2 text-lg text-text">Password protected</h2>
        <p className="mb-6 text-sm text-text-muted">
          {meta?.content_type === 'file' ? `File: ${meta.file_name}` : 'Encrypted text'}
        </p>

        <div className="mx-auto max-w-xs space-y-3">
          <input
            type="password"
            placeholder="enter password..."
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setPasswordError('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && password && handleDecrypt()}
            className="w-full rounded border border-border bg-bg-secondary px-4 py-3 text-center font-mono text-sm text-text placeholder:text-text-muted focus:border-accent/50 focus:outline-none focus:ring-1 focus:ring-accent/30"
            autoFocus
          />
          {passwordError && (
            <p className="animate-fade-in text-sm text-danger">{passwordError}</p>
          )}
          <Button
            onClick={() => handleDecrypt()}
            disabled={!password}
            size="lg"
            className="w-full"
          >
            <span className="flex items-center gap-2">
              <Unlock size={16} /> Decrypt
            </span>
          </Button>
        </div>

        {meta?.burn_after_read && (
          <p className="mt-4 flex items-center justify-center gap-1 text-xs text-warning">
            <AlertTriangle size={12} /> This drop will be destroyed after viewing
          </p>
        )}
      </div>
    )
  }

  if (state === 'ready') {
    return (
      <div className="animate-fade-in py-10 text-center">
        <Lock size={40} className="mx-auto mb-4 text-accent" />
        <h2 className="mb-2 text-lg text-text">Encrypted drop</h2>
        <p className="mb-1 text-sm text-text-muted">
          {meta?.content_type === 'file' ? `File: ${meta.file_name}` : 'Text content'}
        </p>
        {meta?.burn_after_read && (
          <p className="mb-4 flex items-center justify-center gap-1 text-xs text-warning">
            <AlertTriangle size={12} /> This drop will be destroyed after viewing
          </p>
        )}
        <Button onClick={() => handleDecrypt()} size="lg" className="mt-4">
          <span className="flex items-center gap-2">
            <Unlock size={16} /> Decrypt
          </span>
        </Button>
      </div>
    )
  }

  if (state === 'decrypting') {
    return (
      <div className="animate-fade-in py-10 text-center">
        <div className="mx-auto mb-4 flex items-center justify-center">
          <span className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        </div>
        <p className="text-sm text-text-muted">decrypting...</p>
        {downloadProgress && (
          <div className="mx-auto mt-4 max-w-xs space-y-2">
            <div className="flex justify-between text-xs text-text-muted">
              <span>
                chunk {downloadProgress.current}/{downloadProgress.total}
              </span>
              <span>
                {Math.round((downloadProgress.current / downloadProgress.total) * 100)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-bg-tertiary">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{
                  width: `${Math.round((downloadProgress.current / downloadProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>
    )
  }

  // Decrypted state
  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-accent">
          <Unlock size={16} />
          <span className="text-sm">decrypted</span>
        </div>
        {meta?.content_type === 'text' && (
          <button
            onClick={handleCopy}
            className="flex cursor-pointer items-center gap-1 text-xs text-text-muted transition-colors hover:text-accent"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'copied!' : 'copy'}
          </button>
        )}
      </div>

      {meta?.content_type === 'text' || (!fileBlob && plaintext) ? (
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded border border-border bg-bg-secondary p-4 text-sm">
          {plaintext}
        </pre>
      ) : (
        <div className="text-center">
          <p className="mb-4 text-sm text-text-muted">File ready: {meta?.file_name}</p>
          <Button onClick={handleDownload} size="lg">
            <span className="flex items-center gap-2">
              <Download size={16} /> Download {meta?.file_name}
            </span>
          </Button>
        </div>
      )}

      {meta?.burn_after_read && (
        <div className="animate-fade-in rounded border border-danger/30 bg-danger/10 px-4 py-3 text-center text-xs text-danger">
          This drop has been destroyed and cannot be accessed again.
        </div>
      )}
    </div>
  )
}
