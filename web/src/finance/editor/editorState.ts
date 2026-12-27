import type { Item } from '../model/transaction'

/** Fase do diálogo: criação, leitura do lançamento, falha de leitura ou edição. */
export type Editor =
  | { mode: 'create' }
  | { mode: 'loading'; id: string }
  | { mode: 'error'; id: string; unavailable: boolean }
  | { mode: 'edit'; item: Item }

/** Ação que pode exigir confirmação antes de descartar o rascunho. */
export type Confirmation =
  { action: 'exit' | 'reset' | 'delete' } | { action: 'open'; id: string } | { action: 'leave'; navigate: () => void }

/** Descartar e excluir perguntam no rodapé do painel; sair e trocar de tela, na janela (ConfirmDialog). */
export const inPanel = (confirmation: Confirmation | null) =>
  confirmation?.action === 'reset' || confirmation?.action === 'delete'
