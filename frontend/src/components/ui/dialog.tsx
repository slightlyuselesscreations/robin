'use client'

import * as React from 'react'
import { ArrowLeft, XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { cn } from '@/lib/utils'

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-ground/70 backdrop-blur-sm data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
        className,
      )}
      {...props}
    />
  )
}

/**
 * A window: a header bar with what it is and the X, a body that scrolls on its own, and a footer
 * bar for the actions. It fills a phone. The bars are siblings of the body, `DialogBar`,
 * `DialogBody` and `DialogFooter`, so each stays put while the body scrolls.
 */
function DialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        aria-describedby={undefined}
        className={cn(
          'fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[92dvh] md:w-[calc(100%-4rem)] md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:border md:border-line-strong md:shadow-overlay',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

const BAR_BUTTON =
  'grid size-8 shrink-0 place-items-center rounded-md text-ink-dim hover:text-ink max-md:size-11'

/** The header bar. `onBack` returns to the window this one was opened from. */
function DialogBar({
  icon: Icon,
  title,
  onBack,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: React.ReactNode
  onBack?: (() => void) | null
}) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-b border-line bg-raised py-1.5 pr-2 pl-4 max-md:pt-[calc(0.375rem+var(--edge-top))] max-md:pr-1">
      {onBack ? (
        <button
          type="button"
          aria-label="Back"
          onClick={onBack}
          className={cn(BAR_BUTTON, '-ml-2.5')}
        >
          <ArrowLeft className="size-4" />
        </button>
      ) : null}
      <Icon className="size-4 shrink-0 text-accent" />
      <DialogPrimitive.Title
        data-slot="dialog-title"
        className="min-w-0 flex-1 truncate text-xs font-semibold tracking-wider text-ink-dim uppercase"
      >
        {title}
      </DialogPrimitive.Title>
      <DialogPrimitive.Close aria-label="Close" className={BAR_BUTTON}>
        <XIcon className="size-4" />
      </DialogPrimitive.Close>
    </div>
  )
}

function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 max-md:last:pb-[calc(1rem+var(--edge-bottom))] md:p-6',
        className,
      )}
      {...props}
    />
  )
}

/** The actions, right of what `children` start with. On a phone they share the width. */
function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-line bg-raised px-4 py-3 max-md:pb-[max(0.75rem,var(--edge-bottom))] max-md:[&_[data-slot=button-group]]:flex-1 max-md:[&_[data-slot=button]]:h-11 max-md:[&_[data-slot=button]:not([data-size=icon])]:flex-1',
        className,
      )}
      {...props}
    />
  )
}

export { Dialog, DialogBar, DialogBody, DialogContent, DialogFooter }
