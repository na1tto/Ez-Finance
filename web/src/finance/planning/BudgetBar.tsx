const percent = (part: number, whole: number) => `${(part / whole) * 100}%`

// Decorativa: quem usa traz os mesmos valores em texto. O traço é o limite; depois dele, o que passou.
export function BudgetBar({ spentCents, limitCents }: { spentCents: number; limitCents: number }) {
  const whole = Math.max(spentCents, limitCents)
  const over = spentCents > limitCents
  return (
    <span aria-hidden="true" data-budget-bar className="relative flex h-2 rounded-e-sm bg-(--budget-track)">
      {spentCents > 0 ? (
        <span
          style={{ width: percent(Math.min(spentCents, limitCents), whole) }}
          className={`min-w-1 border border-(--budget-used-stroke) bg-(--budget-used) ${over ? '' : 'rounded-e-sm'}`}
        />
      ) : null}
      {over ? (
        <span
          style={{ width: percent(spentCents - limitCents, whole) }}
          className="min-w-1 shrink-0 rounded-e-sm bg-(--budget-over)"
        />
      ) : null}
      <span
        style={{ left: percent(limitCents, whole) }}
        className="absolute -inset-y-1 w-0.5 -translate-x-full bg-(--budget-limit)"
      />
    </span>
  )
}
