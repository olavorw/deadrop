'use client'

import { cn } from '@/lib/utils'
import { type ButtonHTMLAttributes, forwardRef } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex cursor-pointer items-center justify-center rounded border font-mono text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-50',
          {
            default:
              'border-accent/30 bg-accent/10 text-accent hover:bg-accent/20 hover:border-accent/50',
            ghost: 'border-border bg-transparent text-text-muted hover:bg-bg-tertiary hover:text-text',
            danger: 'border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
          }[variant],
          {
            sm: 'px-3 py-1.5 text-xs',
            md: 'px-4 py-2 text-sm',
            lg: 'px-6 py-3 text-base',
          }[size],
          className,
        )}
        {...props}
      />
    )
  },
)
Button.displayName = 'Button'
