import { useEffect } from 'react'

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
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:start-auto sm:w-88">
      {toast && (
        <div
          key={toast.id}
          className="overflow-hidden rounded-lg border border-(--border-accent) bg-(--surface-success) text-(--text-accent) shadow-lg"
        >
          <div aria-hidden="true" className="h-1 bg-current/20">
            <div
              className="toast-countdown h-full origin-left bg-current"
              style={{ animationDuration: `${duration}ms` }}
            />
          </div>
          <p className="px-4 py-3 type-ui font-semibold [overflow-wrap:anywhere]">{toast.message}</p>
        </div>
      )}
    </div>
  )
}
