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
          className="overflow-hidden rounded-lg bg-(--surface-success) text-(--text-on-fill) shadow-lg"
        >
          <div aria-hidden="true" className="mx-4 mt-3 h-1 overflow-hidden rounded-full bg-current/20">
            <div
              className="toast-countdown h-full origin-left bg-current"
              style={{ animationDuration: `${duration}ms` }}
            />
          </div>
          <p className="px-4 pt-2 pb-3 type-ui font-semibold [overflow-wrap:anywhere]">{toast.message}</p>
        </div>
      )}
    </div>
  )
}
