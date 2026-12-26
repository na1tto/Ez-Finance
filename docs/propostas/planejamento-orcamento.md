# Proposta — Planejamento: aba Orçamento

> **Status:** desenho aprovado em 23/12/2026, **ainda não implementado**. Nada daqui existe em `web/src/` ou em `web/src/styles/theme.css`.

Referência no Figma: [Planejamento · Orçamento](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=135-2126) (peças na seção 16 do catálogo).

## Navegação

Planejamento (`?area=planejamento`) entra depois de Carteira, e Cartões sai até existir de verdade. A troca na navegação acontece junto com a entrega desta tela.

## Perguntas da tela

- Quanto ainda posso gastar?
- Qual categoria pede atenção?

## Ordem de leitura e layout

1. “Restam R$ 321,70” em `type-display`, num painel branco (`panel`) — o gradiente continua exclusivo do saldo.
2. Categorias com limite, ordenadas das que passaram para as de menor percentual.
3. Categorias sem limite.

A partir de `1280 px`, “Sem limite” ocupa a coluna de apoio de `300 px`; abaixo disso, vem depois da lista.

## Peças

| Peça | Base no código | Uso |
|---|---|---|
| Barra de orçamento | Barra de `TopExpenses` | O traço vertical é o limite e aparece em toda barra. Até ele, o gasto; depois dele, o que passou, em verde cheio. Decorativa (`aria-hidden`): a linha traz os mesmos valores em texto. |
| Linha de orçamento | `EntryRow` | Categoria e situação à esquerda, valor que importa à direita, barra e apoio em `type-micro`. O botão da linha abre o limite; “Ver lançamentos” é uma ação separada e, no celular, um ícone de 44 px com nome acessível. |

## Situações e cópia

| Situação | Quando | Texto |
|---|---|---|
| Dentro do limite | Até 79% | “Restam R$ 114,00” |
| Perto do limite | De 80% a 99% | O mesmo, com “Perto do limite” em negrito |
| Limite atingido | 100% | “Limite atingido” e “Restam R$ 0,00” |
| Acima do limite | Mais de 100% | “R$ 40,00 acima”; sem vermelho, porque gastar demais não é erro do sistema |
| Sem limite | — | Só o gasto e “Definir limite”; sem barra |

- “Restam” vira “Sobraram” no mês encerrado, que não mostra valor por dia nem permite mudar o limite.
- No mês futuro ficam só os limites, com “Ainda sem gastos”.
- Na Carteira, “Maiores despesas” acrescenta o limite em texto (“R$ 712,40 de R$ 800,00”). A barra continua proporcional à maior categoria e não recebe o traço do limite.

## Papéis propostos para `theme.css`

Todos sobre valores crus já existentes:

| Papel | Valor cru | Intenção |
|---|---|---|
| `--budget-track` | `neutral-100` | Trilho, decorativo |
| `--budget-used` | `mint-200` | Gasto até o limite |
| `--budget-used-stroke` | `green-700` | Contorno do gasto |
| `--budget-over` | `green-700` | Trecho depois do limite |
| `--budget-limit` | `neutral-1000` | Traço do limite |

## Pares para `test:contrast`

Incluir em `web/tests/e2e/visual-contrast.mjs` quando os papéis entrarem no tema (mínimo 3:1):

- `budget-used-stroke`, `budget-over` e `budget-limit` sobre `surface-raised` e `surface-hover`;
- `budget-used-stroke`, `budget-over` e `budget-limit` sobre `budget-used`;
- `budget-limit` sobre `budget-track`.

O traço (`budget-limit`) não contrasta 3:1 com `budget-over`: ele se destaca por ser mais alto que a barra.
