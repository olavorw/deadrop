'use client'

import { useState, useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  generateKey,
  encrypt,
  encryptBinary,
  chunkFile,
  wrapKey,
  hashPasswordForServer,
} from '@/lib/crypto'
import { createDrop, uploadChunk } from '@/lib/api'
import { ShareLink } from '@/components/share-link'
import { Lock, Clock, Eye, Flame, Upload, FileText, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MAX_DROP_SIZE, CHUNK_SIZE } from '@deadrop/types'

type Tab = 'text' | 'file'
type ExpiryOption = '1h' | '24h' | '7d' | '30d'

export function CreateDrop() {
  const [tab, setTab] = useState<Tab>('text')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [expiry, setExpiry] = useState<ExpiryOption>('24h')
  const [burnAfterRead, setBurnAfterRead] = useState(false)
  const [maxViews, setMaxViews] = useState<string>('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleSubmit = async () => {
    setError(null)
    setLoading(true)
    setProgress(null)

    try {
      const key = await generateKey()
      let contentType: 'text' | 'file' = 'text'
      let fileName: string | undefined
      let size = 0

      // Prepare password wrapping if needed
      let salt: string | undefined
      let passwordHash: string | undefined
      let shareKey = key

      if (password) {
        const wrapped = await wrapKey(key, password)
        salt = wrapped.salt
        // The share URL will contain the wrapped key + wrapIv instead of the raw key
        shareKey = wrapped.wrappedKey + '.' + wrapped.wrapIv
        passwordHash = await hashPasswordForServer(password)
      }

      if (tab === 'text') {
        if (!text.trim()) throw new Error('Enter some text to encrypt')
        size = new TextEncoder().encode(text).byteLength

        if (size > MAX_DROP_SIZE) throw new Error('Text exceeds maximum size of 100MB')

        const { encrypted, iv } = await encrypt(text, key)

        const result = await createDrop({
          encrypted_blob: encrypted,
          iv,
          salt,
          expiry,
          burn_after_read: burnAfterRead,
          max_views: maxViews ? parseInt(maxViews, 10) : undefined,
          password_protected: !!password,
          password_hash: passwordHash,
          content_type: 'text',
          size,
        })

        setShareUrl(`${window.location.origin}/d/${result.id}#${shareKey}`)
      } else {
        if (!file) throw new Error('Select a file to encrypt')
        contentType = 'file'
        fileName = file.name
        size = file.size

        if (size > MAX_DROP_SIZE) throw new Error('File exceeds maximum size of 100MB')

        const fileData = await file.arrayBuffer()

        if (size <= CHUNK_SIZE) {
          // Small file: single upload
          const { encrypted, iv } = await encryptBinary(fileData, key)

          const result = await createDrop({
            encrypted_blob: encrypted,
            iv,
            salt,
            expiry,
            burn_after_read: burnAfterRead,
            max_views: maxViews ? parseInt(maxViews, 10) : undefined,
            password_protected: !!password,
            password_hash: passwordHash,
            content_type: contentType,
            file_name: fileName,
            size,
          })

          setShareUrl(`${window.location.origin}/d/${result.id}#${shareKey}`)
        } else {
          // Large file: chunked upload
          const chunks = chunkFile(fileData)
          setProgress({ current: 0, total: chunks.length })

          // Create the drop first with placeholder blob
          const { encrypted: headerBlob, iv: headerIv } = await encrypt(
            JSON.stringify({ fileName, size, totalChunks: chunks.length }),
            key,
          )

          const result = await createDrop({
            encrypted_blob: headerBlob,
            iv: headerIv,
            salt,
            expiry,
            burn_after_read: burnAfterRead,
            max_views: maxViews ? parseInt(maxViews, 10) : undefined,
            password_protected: !!password,
            password_hash: passwordHash,
            content_type: contentType,
            file_name: fileName,
            size,
            total_chunks: chunks.length,
          })

          // Upload chunks sequentially
          for (let i = 0; i < chunks.length; i++) {
            const { encrypted, iv } = await encryptBinary(chunks[i], key)
            await uploadChunk({
              drop_id: result.id,
              chunk_index: i,
              encrypted_blob: encrypted,
              iv,
            })
            setProgress({ current: i + 1, total: chunks.length })
          }

          setShareUrl(`${window.location.origin}/d/${result.id}#${shareKey}`)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
      setProgress(null)
    }
  }

  if (shareUrl) {
    return (
      <ShareLink
        url={shareUrl}
        onReset={() => {
          setShareUrl(null)
          setText('')
          setFile(null)
          setPassword('')
        }}
      />
    )
  }

  const progressPercent = progress ? Math.round((progress.current / progress.total) * 100) : 0

  return (
    <div className="animate-fade-in space-y-6">
      {/* Tabs */}
      <div className="flex gap-2 border-b border-border pb-3">
        <button
          onClick={() => setTab('text')}
          className={cn(
            'flex cursor-pointer items-center gap-2 px-4 py-2 text-sm transition-all',
            tab === 'text'
              ? 'border-b-2 border-accent text-accent'
              : 'text-text-muted hover:text-text',
          )}
        >
          <FileText size={16} /> Text
        </button>
        <button
          onClick={() => setTab('file')}
          className={cn(
            'flex cursor-pointer items-center gap-2 px-4 py-2 text-sm transition-all',
            tab === 'file'
              ? 'border-b-2 border-accent text-accent'
              : 'text-text-muted hover:text-text',
          )}
        >
          <Upload size={16} /> File
        </button>
      </div>

      {/* Content input */}
      {tab === 'text' ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="paste your secret text here..."
          className="h-48 w-full resize-none rounded border border-border bg-bg-secondary p-4 font-mono text-sm text-text placeholder:text-text-muted focus:border-accent/50 focus:outline-none focus:ring-1 focus:ring-accent/30"
        />
      ) : (
        <label
          className={cn(
            'flex h-48 w-full cursor-pointer flex-col items-center justify-center rounded border-2 border-dashed transition-all',
            file ? 'border-accent/50 bg-accent/5' : 'border-border hover:border-border-hover',
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <div className="text-center">
              <p className="text-accent">{file.name}</p>
              <p className="mt-1 text-xs text-text-muted">
                {file.size < 1024 * 1024
                  ? `${(file.size / 1024).toFixed(1)} KB`
                  : `${(file.size / (1024 * 1024)).toFixed(1)} MB`}
                {file.size > CHUNK_SIZE && ' (chunked upload)'}
              </p>
            </div>
          ) : (
            <div className="text-center text-text-muted">
              <Upload size={32} className="mx-auto mb-2 opacity-50" />
              <p className="text-sm">drop a file or click to select</p>
              <p className="mt-1 text-xs opacity-50">max 100MB</p>
            </div>
          )}
        </label>
      )}

      {/* Options */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Expiry */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-xs text-text-muted">
            <Clock size={14} /> Expires after
          </label>
          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
            className="w-full rounded border border-border bg-bg-secondary px-3 py-2 text-sm text-text focus:border-accent/50 focus:outline-none"
          >
            <option value="1h">1 hour</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
          </select>
        </div>

        {/* Max views */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-xs text-text-muted">
            <Eye size={14} /> Max views
          </label>
          <input
            type="number"
            min="1"
            placeholder="unlimited"
            value={maxViews}
            onChange={(e) => setMaxViews(e.target.value)}
            className="w-full rounded border border-border bg-bg-secondary px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent/50 focus:outline-none"
          />
        </div>

        {/* Password */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-xs text-text-muted">
            <KeyRound size={14} /> Password
          </label>
          <input
            type="password"
            placeholder="optional"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded border border-border bg-bg-secondary px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-accent/50 focus:outline-none"
          />
        </div>

        {/* Burn after read */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-xs text-text-muted">
            <Flame size={14} /> Burn after read
          </label>
          <button
            onClick={() => setBurnAfterRead(!burnAfterRead)}
            className={cn(
              'w-full cursor-pointer rounded border px-3 py-2 text-sm transition-all',
              burnAfterRead
                ? 'border-danger/50 bg-danger/10 text-danger'
                : 'border-border bg-bg-secondary text-text-muted hover:border-border-hover',
            )}
          >
            {burnAfterRead ? 'Enabled' : 'Disabled'}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="animate-fade-in rounded border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Progress bar for chunked upload */}
      {progress && (
        <div className="space-y-2">
          <div className="flex justify-between text-xs text-text-muted">
            <span>
              uploading chunk {progress.current}/{progress.total}
            </span>
            <span>{progressPercent}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-bg-tertiary">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Submit */}
      <Button
        onClick={handleSubmit}
        disabled={loading || (tab === 'text' ? !text.trim() : !file)}
        size="lg"
        className="w-full"
      >
        {loading ? (
          <span className="flex items-center gap-2">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
            {progress ? `uploading ${progressPercent}%...` : 'encrypting...'}
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <Lock size={16} /> Encrypt & Share
          </span>
        )}
      </Button>
    </div>
  )
}
