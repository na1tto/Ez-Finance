// Cor e desenho por id de categoria. As classes ficam por inteiro: o Tailwind não gera as montadas aos pedaços.
const other = {
  tint: 'bg-(--category-other-tint)',
  ink: 'text-(--category-other)',
  path: 'M5.5 8h13l1.2 12H4.3zM9 10.5V7a3 3 0 0 1 6 0v3.5',
}
const looks = new Map([
  [
    'expense-food',
    {
      tint: 'bg-(--category-food-tint)',
      ink: 'text-(--category-food)',
      path: 'M17 13v8M6.5 3v6a2.5 2.5 0 0 0 5 0V3M9 3v18M17 3c-2.2 1-3.3 4-3.3 7 0 2 1.3 3 3.3 3z',
    },
  ],
  [
    'expense-transport',
    {
      tint: 'bg-(--category-transport-tint)',
      ink: 'text-(--category-transport)',
      path: 'M3.5 12h17v5.5h-17zM4.5 12l1.7-4.7A2 2 0 0 1 8.1 6h7.8a2 2 0 0 1 1.9 1.3L19.5 12M7 17.5V20m10-2.5V20M7.5 14.8h.01m9 0h.01',
    },
  ],
  [
    'expense-leisure',
    {
      tint: 'bg-(--category-leisure-tint)',
      ink: 'text-(--category-leisure)',
      path: 'M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM14 6.5v2m0 2.5v2m0 2.5v2',
    },
  ],
  [
    'expense-health',
    {
      tint: 'bg-(--category-health-tint)',
      ink: 'text-(--category-health)',
      path: 'M12 20s-8.3-4.7-8.3-10.5A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.3 2.5C20.3 15.3 12 20 12 20zM8 12h2l1.5-2.5 1.8 4L14.5 12H16',
    },
  ],
  [
    'expense-education',
    {
      tint: 'bg-(--category-education-tint)',
      ink: 'text-(--category-education)',
      path: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13',
    },
  ],
  ['expense-other', other],
  [
    'income-salary',
    {
      tint: 'bg-(--category-salary-tint)',
      ink: 'text-(--category-salary)',
      path: 'M3 6.5h18v11H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 12h.01m11.99 0h.01',
    },
  ],
  [
    'income-extra',
    {
      tint: 'bg-(--category-extra-tint)',
      ink: 'text-(--category-extra)',
      path: 'M4 8h16v11H4zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4 13h16',
    },
  ],
  [
    'income-yield',
    {
      tint: 'bg-(--category-yield-tint)',
      ink: 'text-(--category-yield)',
      path: 'M4 19V13l5-4 4 3 7-7v14zM4 13l5-4 4 3 7-7m0 4.5V5h-4.5',
    },
  ],
  [
    'income-other',
    {
      tint: 'bg-(--category-income-tint)',
      ink: 'text-(--category-income)',
      path: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 8.5v7M8.5 12h7',
    },
  ],
])

/** Fundo claro e cor da categoria, para quem precisa pintar algo além do ícone. */
export const categoryTone = (category: string) => {
  const { tint, ink } = looks.get(category) ?? other
  return `${tint} ${ink}`
}
/** Cor da categoria como cor de texto: barras e realces a usam com `bg-current`. */
export const categoryInk = (category: string) => (looks.get(category) ?? other).ink

// Decorativo: o nome da categoria sempre aparece ao lado. Um id desconhecido, como o de uma categoria criada
// pela pessoa, sai com o ícone e a cor de "Outros".
export function CategoryIcon({
  category,
  compact = false,
  raised = false,
  bare = false,
}: {
  category: string
  compact?: boolean
  /** Fundo branco, para usar sobre o bloco lilás. */
  raised?: boolean
  /** Só o desenho, na cor de quem está em volta, para o meio de um anel. */
  bare?: boolean
}) {
  const { tint, ink, path } = looks.get(category) ?? other
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-sm ${compact ? 'size-9' : 'size-10.5'} ${bare ? '' : `${raised ? 'bg-(--surface-raised)' : tint} ${ink}`}`}
    >
      <svg
        className={compact ? 'size-4.5' : 'size-5.5'}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={path} />
      </svg>
    </span>
  )
}
