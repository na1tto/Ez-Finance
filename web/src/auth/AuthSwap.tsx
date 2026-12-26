// Os dois textos dividem a mesma célula: a altura é sempre a do maior, e trocar de aba não move nada.
// `away` é o texto da outra aba; fica invisível e só aparece por um instante, saindo (styles/motion.css).
export function AuthSwap({ now, away }: { now: string; away: string }) {
  return (
    <span className="grid *:[grid-area:1/1]">
      <span className="auth-now">{now}</span>
      <span className="auth-away invisible" aria-hidden="true">
        {away}
      </span>
    </span>
  )
}
