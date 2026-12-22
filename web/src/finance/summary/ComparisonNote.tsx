// Linha de comparação de um total. O atributo separa o complemento do valor (e avisa quando ainda está lendo).
export function ComparisonNote({ text, className }: { text: string | null | undefined; className: string }) {
  if (text === null) return null
  return (
    <dd data-comparison={text === undefined ? 'pending' : 'ready'} className={`mt-1 type-micro ${className}`}>
      {text ?? 'Comparando com o mês anterior…'}
    </dd>
  )
}
