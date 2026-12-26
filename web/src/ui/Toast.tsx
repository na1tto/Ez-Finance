import { useEffect } from 'react'
import '../styles/motion.css'

export type ToastMessage = { id: number; message: string }

export function Toast({
  toast,
  duration,
  onExpire,
}: {
  toast: ToastMessage | null
  duration: number
  onExpire: (toast: ToastMessage) => void
}) {
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => onExpire(toast), duration)
    return () => window.clearTimeout(timer)
  }, [toast, duration, onExpire])

  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-26 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 lg:bottom-7"
    >
      {toast && (
        <div
          key={toast.id}
          className="toast-pill relative overflow-hidden rounded-full bg-(--surface-success) text-(--text-on-fill) shadow-lg"
        >
          <div className="flex items-center gap-2 px-4 py-3">
            <svg
              aria-hidden="true"
              className="size-5.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="11" className="fill-(--surface-accent) stroke-none" />
              <path d="M7.5 12.5 10.5 15.5 16.5 9" />
            </svg>
            <p className="type-ui font-semibold [overflow-wrap:anywhere]">{toast.message}</p>
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-x-4 bottom-0 h-0.5 overflow-hidden rounded-full bg-current/20"
          >
            <div
              className="toast-countdown h-full origin-left bg-current"
              style={{ animationDuration: `${duration}ms` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
