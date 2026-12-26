# Identidade visual

Leia antes de criar ou mudar interface. Aqui fica só o que o lint não percebe; cor, tipografia, espaço, raio, sombra e gradiente já falham em `npm --prefix web run lint`.

**Onde está cada coisa:** papéis de cor em [`theme.css`](../../web/src/styles/theme.css), degraus `type-*` em [`index.css`](../../web/src/styles/index.css), botões, campos e painéis em [`classes.ts`](../../web/src/ui/classes.ts). Referência: [design system no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System). Se divergirem numa tela pronta, vale o código. Telas ainda não feitas: [propostas](../propostas/telas.md).

## Antes de criar

Procure uma peça parecida e reaproveite: `EntryRow` (linha de dados), `TopExpenses` (resumo que filtra), `ComparisonNote` (total com contexto), `ScopeFilters` (recorte), `ConfirmDialog` (confirmação). Se faltar um papel ou degrau, proponha-o no sistema em vez de silenciar o lint.

## Cor tem significado

- **Verde:** marca e ação principal.
- **Vermelho:** só erro e exclusão. Despesa não é erro, e saldo negativo tem paleta própria.
- **Saldo:** única superfície larga saturada nas telas de dados. A prévia de Cartões reaproveita o mesmo gradiente. A seta indica o sinal, não tendência.
- **Menta:** recorte, vazio, carregamento, hover e seleção. Não vira cor de categoria.
- **Lima:** monograma e fundo de confirmação.
- **Azul:** foco, link e aviso informativo.
- Cor, animação ou hover nunca são o único sinal: o texto também diz.

## Composição

- O extrato é uma lista com filetes, não cartões flutuantes. Uma linha no desktop, duas no celular.
- Ordem de leitura: título e ação, filtros, totais, extrato, apoio. A mesma no DOM, no teclado e no celular.
- Comece pelas 2 ou 3 perguntas que a tela responde; bloco que não responde nenhuma sai. Vazio não precisa ser preenchido.
- Todo total principal diz comparado a quê. Números com `tabular-nums`, em BRL, alinhados à direita.
- Alvos de 44 px (`min-h-11`), conteúdo até 1200 px, sem rolagem horizontal a 320 px nem com zoom de 200%.

## Estados

- Nunca invente dado: sem zero antes da leitura confirmada, sem cartão, limite ou ranking fictício.
- Dado confirmado, dado anterior e rascunho são sempre distinguíveis.
- Gravação confirmada com falha na releitura: informe os dois resultados. “Tentar novamente” só relê.
- O texto nomeia o resultado e o próximo passo: “Nenhum lançamento neste mês” é diferente de “Nenhum lançamento para este filtro”.
- Diálogo devolve o foco a quem o abriu, e o destrutivo começa no botão seguro.

## Movimento

Curto e sem deslocar o alvo. Só o saldo conta, e movimento contínuo é exclusivo da tela de acesso. Com `prefers-reduced-motion`, nada anima.

## Antes do PR

Confira a 390 e 1280 px com saldo negativo, valor máximo, descrição longa, mês vazio, filtro sem resultado e falha de leitura. Coloque os prints de antes e depois no PR.
