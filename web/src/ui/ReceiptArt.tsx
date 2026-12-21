export function ReceiptArt({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 104 80" className={className}>
      <circle cx="52" cy="40" r="35" fill="var(--surface-selected)" />
      <path
        d="M33 14h38v51l-5-4-5 4-5-4-5 4-5-4-5 4-4-4-4 4z"
        fill="var(--surface-raised)"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M41 30h22M41 38h22M41 49h12m5 0h5M22 53v10m-5-5h10m50-35h10m-5-5v10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
