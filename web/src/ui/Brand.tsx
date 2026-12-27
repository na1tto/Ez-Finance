export function Brand() {
  return (
    <div className="brand flex items-center whitespace-nowrap font-display font-bold text-(--text-brand)">
      <b
        aria-hidden="true"
        className="brand-mark grid shrink-0 place-items-center bg-(--surface-brand) font-bold text-(--text-logo)"
      >
        Ez
      </b>
      <span>Ez Finance</span>
    </div>
  )
}
