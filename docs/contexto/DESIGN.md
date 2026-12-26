# Sistema visual — Ez-Finance

Leia antes de criar ou mudar interface. Aqui fica o que linter e código sozinhos não explicam: papéis de cor, hierarquia, estados, acessibilidade, movimento e densidade. Cor literal, tipografia, espaço, raio, sombra, gradiente, corte de texto e caixa alta fora do sistema já falham em `npm --prefix web run lint`; a mensagem de erro diz o que usar.

## Fontes de verdade no código

Antes de estilizar ou criar componentes, leia diretamente estes arquivos:

| Arquivo | O que define |
|---|---|
| `web/src/styles/theme.css` | Única fonte de cores: valores crus e papéis semânticos, além de foco, gradiente do saldo e animações. |
| `web/src/styles/index.css` | Escala tipográfica (`type-*`). |
| `web/src/ui/classes.ts` | Receitas prontas de painel, título, campo, botão, aviso e colunas do extrato. **Reaproveite antes de montar classes novas.** |
| `web/tests/e2e/visual-contrast.mjs` | Pares de cor com contraste medido no Chromium (4,5:1 para texto; 3:1 para elementos essenciais não textuais). |

Referência visual no Figma: [Ez-Finance Design System](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System). Em caso de divergência, `theme.css` e o código atual vencem para telas já implementadas.

## Cores e como estender o tema

- **Marca e ação (`--surface-accent`, `--surface-accent-hover`, `--text-accent`, `--icon-accent`):** branco passa sobre o verde primário; sobre menta clara/média usar `--text-accent` (verde profundo), não `--icon-accent`.
- **Saldo (`balance-surface`):** única superfície larga saturada nas telas de dados, com paletas próprias para positivo, negativo e zerado. A seta indica o sinal, não tendência financeira.
- **Lima (`--text-logo`, `--surface-success`):** restrita ao monograma sobre fundo escuro e ao fundo de confirmação com texto escuro.
- **Menta (`--surface-tint`, `--surface-hover`, `--surface-selected`, `--flow-expense`):** recorte, vazio, carregamento, hover/seleção e barra de despesa (sempre com contorno `--flow-expense-stroke` e legenda). Não mapear a escada menta a categorias financeiras.
- **Orçamento (`--budget-*`):** gasto em menta com contorno, excesso em verde cheio e traço do limite em preto. Passar do limite não é erro: sem vermelho.
- **Azul (`--focus`, `--text-link`, `--surface-info`):** foco de teclado (3 px), apoio, diagnóstico e aviso informativo (ex.: gravação fora do recorte).
- **Vermelho (`--surface-danger*`, `--text-danger`, `--border-danger`):** exclusivo de erro e exclusão. **Despesa não é erro**, e saldo negativo tem paleta própria distinta de erro.

**Novo papel de cor:** procure um papel existente com a mesma intenção; se não houver, declare o novo papel em `theme.css` sobre um `--raw-*` existente e adicione o par em `web/tests/e2e/visual-contrast.mjs`. Crie novo `--raw-*` só quando nenhum atual atende ao contraste ou à função. Não silencie o lint para contornar a falta de um papel.

## Tipografia, formas e profundidade

- **Famílias:** **Montserrat** nos títulos (`type-display`, `type-title` e `type-section`); **Manrope** no resto.
- **Números e texto:** sempre `tabular-nums`, moeda em BRL com duas casas decimais. `type-caps` só em rótulos de seção e cabeçalhos de coluna, nunca em botões. Abaixo de 384 px, totais da Carteira usam `type-body`.
- **Profundidade:** separar estrutura por filetes (`--border-subtle`, `--border-panel`) e preenchimento. Campos mantêm borda visível (`--border-control`). `rounded-full` só em ícones, marcas pequenas (como a legenda do gráfico) e arte decorativa. Não transformar o extrato em cartões flutuantes.

## Layout, navegação e reflow

- **Grade e alvos:** conteúdo até `1200 px` (`max-w-[75rem]`), alvos interativos principais de `44 px` (`min-h-11`). Sem rolagem horizontal nem corte de dados até `320 px` e zoom de 200%.
- **Pontos de quebra:**
  - `< 640 px`: “Registrar” vira botão-ícone com nome acessível; “Sair” vai para o menu.
  - `< 768 px`: saldo em largura total com receitas e despesas lado a lado.
  - `< 1024 px`: navegação abre em diálogo (`#finance-menu`); cada lançamento ocupa 2 linhas (descrição + valor / categoria + data). A partir de `1024 px`, 4 colunas (`ledgerColumns`).
  - `>= 1280 px`: filtros na linha do título; extrato divide a tela com coluna de apoio de `300 px`.
- **Ordem de leitura (DOM = teclado = visual):**
  - Cabeçalho: título precede ações; Configurações fica no grupo da conta.
  - Carteira: saldo/receitas/despesas → explicação do saldo → extrato → “Maiores despesas” → “Fluxo de caixa”.
  - Planejamento: total → categorias com limite, da mais usada para a menos usada → sem limite. Sem nenhum limite, convite → categorias por gasto.
  - Análises: gráfico e leitura do período podem dividir colunas no desktop, mantendo a ordem de leitura no empilhamento.
  - Primeira parada de teclado pula a navegação; trocar de área foca o título (`#monthly-title`).
- **URL:** restaura apenas `?area=...` (`routes.ts`, com `replaceState`); sem área válida abre Carteira. Nunca gravar filtros, rascunhos ou resultados na URL.

## Estados, fluxos e acessibilidade

- **Nunca inventar dados:** sem zero fictício antes da leitura confirmada; sem bandeira, limite, ranking, estrelas ou suporte fictício. Configurações mantém o escopo ilustrativo atual até receber implementação real.
- **Três estados distintos:** separar sempre **dado confirmado**, **dado anterior** e **rascunho**.
  - **Carregando:** “Carregando resumo…”, sem totais inventados nem botão de retentativa simultâneo. Em gravação: rótulo explícito (“Salvando…” / “Excluindo…”) com reenvio bloqueado.
  - **Falha de leitura:** exibir recorte anterior rotulado (“Exibindo dados anteriores”), sem ação de limpar categoria nem atalhos que dependam de dados atuais.
  - **Falha de leitura após gravação confirmada:** informar os dois resultados e explicar que “Tentar novamente” só atualiza o resumo — uma falha de leitura nunca autoriza repetir uma escrita.
  - **Toast e avisos:** confirmação de escrita anuncia sem mover o foco e some em 2 s; se o lançamento confirmado estiver fora do recorte atual, o aviso azul permanece junto aos filtros até mudar mês ou categoria. Erros e recuperação não expiram.
- **Não depender de um único canal:** nunca usar só cor, animação ou `hover` para comunicar situação ou liberar informação.
- **Faixa de contexto (`#confirmed-scope`):** visível quando há filtro de categoria ou dados anteriores; sem filtro fica só para leitor de tela e foco. “Limpar categoria” devolve foco ao seletor.
- **Vazio e comparação:** mês vazio sem filtro mostra `ReceiptArt` (decorativo; texto e ação funcionam sem ele); filtro sem resultados não leva ilustração. Na Carteira, a linha `type-micro` de comparação sob cada total usa a mesma base de dias no mês em curso (e o mês inteiro se encerrado), sem cor de julgamento; falha na leitura da comparação apenas omite a linha; mês futuro não compara.
- **Maiores despesas e Análises:** até 4 categorias clicáveis com `aria-pressed` (segundo clique desfaz e mantém foco no seletor). Em Análises, o gráfico oferece tabela equivalente (“Ver valores do gráfico”); “Ver lançamentos de [categoria]” preserva o mês e foca o título do extrato; “Voltar a Análises” restaura recorte e origem (com confirmação se houver rascunho).
- **Planejamento:**
  - O total é a soma dos limites menos o gasto nas categorias com limite: o excesso de uma reduz o total, e o gasto sem limite fica fora.
  - A barra é decorativa. A linha traz em texto a situação e os valores: “Perto do limite” a partir de 80%, “Limite atingido” e “R$ 40,00 acima”.
  - Só o mês atual edita limites e mostra valor por dia (o que resta dividido pelos dias que faltam, contando hoje, arredondado para baixo). No mês encerrado, “Restam” vira “Sobraram”; no futuro ficam só os limites.
  - Com dados anteriores na tela, somem a edição e “Ver lançamentos”.
  - Gravação sem resposta: reler o orçamento e só avisar se o limite salvo não for o pedido.
  - Ao salvar ou remover, o foco volta à linha ou, se a categoria mudou de grupo, ao título do novo grupo.
- **Diálogo de lançamento e importação OFX:** centralizado no desktop e ancorado na base no celular; foco entra em Descrição (ou título se indisponível), Tab fica preso no diálogo, clicar fora não fecha, Escape/Cancelar protegem rascunho; diálogo destrutivo começa no botão seguro; ao concluir, devolve foco ao acionador (ou ao título do extrato se a linha sumiu). “Importar extrato” divide o mesmo diálogo via `segmentOption`, reutiliza o layout de linha do extrato com situação sempre em texto e pede confirmação de descarte avisando que itens já importados continuam salvos.
- **Acesso (entrada e cadastro):** marca acima de cartão branco até `400 px` (`AuthFrame`) sobre fundo menta de tela cheia (`AuthBackdrop`). No cadastro, checklist `type-micro` sob a senha usa a mesma regra de `passwordPolicy.ts` e anuncia progresso para leitor de tela.

## Movimento

Tempos, curvas e keyframes vivem em `web/src/styles/theme.css` e `web/src/ui/motion.ts`. Regras ao criar ou alterar componentes:

- **Discreto e rápido:** hover/active mudam cor e filete interno sem deslocar o alvo; foco e Escape são imediatos; ação destrutiva inverte fundo e texto juntos sem interpolação; não animar altura de accordion nem aplicar fade no formulário do editor.
- **Onde animar:** contagem animada é exclusiva do saldo confirmado (sem animar receitas/despesas nem repetir ao trocar filtros; valor e rótulo finais acessíveis imediatamente); realce menta temporário só em lançamento criado/editado dentro do recorte; movimento ambiente contínuo (`AuthBackdrop`) é exclusivo da tela de acesso — nunca repetir nas telas de dados.
- **Movimento reduzido:** com `prefers-reduced-motion: reduce`, todas as transições/animações são omitidas. A lógica da aplicação nunca aguarda `animationend` para abrir, salvar, navegar ou restaurar foco.

## Densidade e novas telas

Densidade é responder mais perguntas por tela sem encolher texto, contraste ou alvos de 44 px — cortando repetição. A Carteira é a referência.

| Prática | Como aplicar | Base pronta |
|---|---|---|
| Começar pela pergunta | Escrever as 2–3 perguntas da tela antes de escolher peças; bloco que não responde nenhuma sai. | — |
| Número com contexto | Todo total principal informa “comparado a quê” em texto na mesma base de dias. | `ComparisonNote`, `compareMonths` |
| Recorte no título | Período e filtros na linha do título, sem repetir o recorte em cada painel. | `toolbar` de `FinanceShell`, `ScopeFilters` |
| Linha comparável | 1 linha no desktop, 2 no celular, colunas fixas e números tabulares à direita. | `EntryRow`, `ledgerColumns` |
| Lista larga, apoio estreito | Conteúdo principal flexível + coluna de apoio de `300 px` (abaixo da lista em telas menores). | grade de `MonthlySummary` |
| Resumo que filtra | Ranking ou síntese leva direto aos lançamentos que o compõem. | `TopExpenses`, `CategoryReading` |
| Vazio não é preenchido | Tela curta pode terminar cedo; não inventar indicador decorativo. | — |

- **Onde não adensar:** entrada, edição, confirmação e erro pedem uma decisão por vez e mantêm respiro.
- **Abstração:** só mover uma peça de área específica para `web/src/ui/` quando uma segunda área realmente precisar dela.
- **Linguagem (PT-BR):** nomear o resultado e o próximo passo (“Nenhum lançamento neste mês” ≠ “Nenhum lançamento para este filtro”); datas em formato local com mês por extenso na faixa.
- **Checklist antes de aprovar uma tela:** testar em `1280×900` e `390×844` (primeira dobra mostra número principal, contexto e primeiras linhas; sem texto repetido) e cobrir os casos-limite: saldo negativo, valor máximo com descrição sem espaços, mês vazio, filtro sem resultados, leitura lenta e falha de atualização após gravação confirmada.
- **Verificação:** prints de antes e depois no PR, `npm --prefix web run test:contrast` para contraste e `make test-web-stage2-pilot` (`EZ_WEB_TEST_SCREENSHOTS` salva capturas) para jornadas E2E.

## Propostas futuras (fora do código atual)

Specs de telas ainda **não implementadas** ficam isoladas em `docs/propostas/` para não se misturarem ao sistema vivo. Leia apenas a proposta da tarefa em andamento e, ao implementá-la, apague o arquivo e o link no mesmo PR:

- [Orçamento: limite na Carteira e média no diálogo](../propostas/planejamento-orcamento.md)
- [Planejamento: aba Previstos e conciliação](../propostas/planejamento-previstos.md)
- [Categorização por regras](../propostas/regras-de-categoria.md)
- [Conta, acesso e demonstração](../propostas/conta-acesso-demonstracao.md)
