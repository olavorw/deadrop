'use client'

import { useState, useEffect } from 'react'

const TAGLINE = 'share secrets with end-to-end encryption'
const TYPING_SPEED = 40

export function TypingTagline() {
  const [displayed, setDisplayed] = useState('')
  const [showCursor, setShowCursor] = useState(true)

  useEffect(() => {
    let i = 0
    const interval = setInterval(() => {
      if (i < TAGLINE.length) {
        setDisplayed(TAGLINE.slice(0, i + 1))
        i++
      } else {
        clearInterval(interval)
        // Keep cursor blinking after typing finishes
      }
    }, TYPING_SPEED)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const blink = setInterval(() => setShowCursor((v) => !v), 530)
    return () => clearInterval(blink)
  }, [])

  return (
    <p className="text-sm text-text-muted">
      {displayed}
      <span
        className={`ml-0.5 inline-block w-[2px] bg-accent transition-opacity ${showCursor ? 'opacity-100' : 'opacity-0'}`}
      >
        &nbsp;
      </span>
    </p>
  )
}
