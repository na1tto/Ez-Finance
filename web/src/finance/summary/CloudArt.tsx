// Nuvem riscada: a leitura não chegou.
export function CloudArt({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 104 80" className={className}>
      <circle cx="52" cy="40" r="35" fill="var(--surface-hero-raised)" />
      <path
        d="M38 54h29a10 10 0 0 0 1.5-19.9A16 16 0 0 0 38 31.5 11.3 11.3 0 0 0 38 54z"
        fill="var(--surface-raised)"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M33 64 73 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
