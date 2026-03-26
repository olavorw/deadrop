'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Check, Copy, QrCode, RotateCcw } from 'lucide-react'
import QRCode from 'qrcode'

interface ShareLinkProps {
  url: string
  onReset: () => void
}

export function ShareLink({ url, onReset }: ShareLinkProps) {
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

  useEffect(() => {
    QRCode.toDataURL(url, {
      width: 256,
      margin: 2,
      color: { dark: '#00ff88', light: '#0a0a0a' },
    }).then(setQrDataUrl)
  }, [url])

  const handleCopy = async () => {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="animate-slide-up space-y-6">
      <div className="text-center">
        <div className="mb-2 text-accent">drop created</div>
        <p className="text-xs text-text-muted">
          share this link — the decryption key is in the URL fragment and never reaches the server
        </p>
      </div>

      {/* Link display */}
      <div className="group relative rounded border border-accent/30 bg-bg-secondary p-4 animate-pulse-glow">
        <code className="block break-all text-xs text-accent">{url}</code>
        <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            onClick={handleCopy}
            className="cursor-pointer rounded bg-bg-tertiary p-1.5 text-text-muted transition-colors hover:text-accent"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3">
        <Button onClick={handleCopy} className="flex-1">
          {copied ? (
            <span className="flex items-center gap-2">
              <Check size={16} /> Copied!
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <Copy size={16} /> Copy Link
            </span>
          )}
        </Button>
        <Button variant="ghost" onClick={() => setShowQr(!showQr)}>
          <QrCode size={16} />
        </Button>
        <Button variant="ghost" onClick={onReset}>
          <RotateCcw size={16} />
        </Button>
      </div>

      {/* QR Code */}
      {showQr && qrDataUrl && (
        <div className="animate-fade-in flex justify-center rounded border border-border bg-bg-secondary p-6">
          <img src={qrDataUrl} alt="QR Code" className="h-64 w-64" />
        </div>
      )}
    </div>
  )
}
