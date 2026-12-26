# Telas desenhadas e ainda não implementadas

Decisões de produto que o código ainda não tem. Ao implementar uma seção, apague-a daqui no mesmo PR: a partir daí valem o código, `web/src/styles/theme.css` e os testes. Catálogo de peças: [design system no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=8-2).

**Navegação proposta.** No Figma, Planejamento (`?area=planejamento`) entra depois de Carteira e Cartões sai até existir de verdade. O código ainda mostra Cartões; a troca acontece junto com a tela de Planejamento.

**Casos-limite de toda tela nova.** Saldo negativo, valor máximo com descrição sem espaços, mês vazio, filtro sem resultados, leitura lenta e falha de atualização após gravação confirmada. Preservar a diferença entre dado confirmado, anterior e rascunho. Se uma gravação já foi confirmada, “Tentar novamente” só recupera a leitura.

## Planejamento: aba Orçamento

Desenho aprovado em 23/12/2026 e ainda não implementado: nada daqui existe em `web/src/` ou em `theme.css`. Pranchas e estados na seção [Planejamento · Orçamento](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=135-2126) do Figma; peças na seção 16 do catálogo.

**Perguntas da tela.** Quanto ainda posso gastar? Qual categoria pede atenção?

**Ordem de leitura.** “Restam R$ 321,70” em `type-display`, num painel branco → categorias com limite, das que passaram para as de menor percentual → categorias sem limite. A partir de 1280 px, “Sem limite” ocupa a coluna de apoio de 300 px; abaixo disso, vem depois da lista. O gradiente continua exclusivo do saldo.

| Peça | Base | Uso |
|---|---|---|
| Barra de orçamento | Barra de `TopExpenses` | O traço vertical é o limite e aparece em toda barra. Até ele, o gasto; depois dele, o que passou, em verde cheio. Decorativa (`aria-hidden`): a linha traz os mesmos valores em texto. |
| Linha de orçamento | `EntryRow` | Categoria e situação à esquerda, valor que importa à direita, barra e apoio em `type-micro`. O botão da linha abre o limite; “Ver lançamentos” é uma ação separada e, no celular, um ícone de 44 px com nome acessível. |

| Situação | Quando | Texto |
|---|---|---|
| Dentro do limite | Até 79% | “Restam R$ 114,00” |
| Perto do limite | De 80% a 99% | O mesmo, com “Perto do limite” em negrito |
| Limite atingido | 100% | “Limite atingido” e “Restam R$ 0,00” |
| Acima do limite | Mais de 100% | “R$ 40,00 acima”; sem vermelho, porque gastar demais não é erro do sistema |
| Sem limite | — | Só o gasto e “Definir limite”; sem barra |

“Restam” vira “Sobraram” no mês encerrado, que não mostra valor por dia nem permite mudar o limite. No mês futuro ficam só os limites, com “Ainda sem gastos”.

Na Carteira, “Maiores despesas” acrescenta o limite em texto (“R$ 712,40 de R$ 800,00”). A barra continua proporcional à maior categoria e não recebe o traço do limite.

**Papéis propostos**, todos sobre valores crus existentes:

| Papel | Valor cru | Intenção |
|---|---|---|
| `--budget-track` | `neutral-100` | Trilho, decorativo |
| `--budget-used` | `mint-200` | Gasto até o limite |
| `--budget-used-stroke` | `green-700` | Contorno do gasto |
| `--budget-over` | `green-700` | Trecho depois do limite |
| `--budget-limit` | `neutral-1000` | Traço do limite |

**Pares para `test:contrast`** quando os papéis entrarem no tema, com mínimo de 3:1: `budget-used-stroke`, `budget-over` e `budget-limit` sobre `surface-raised` e `surface-hover`; `budget-used-stroke`, `budget-over` e `budget-limit` sobre `budget-used`; `budget-limit` sobre `budget-track`. O traço não contrasta 3:1 com `budget-over`: ele se destaca por ser mais alto que a barra.

## Planejamento: aba Previstos

Proposta ainda não implementada. Pranchas em [Planejamento · Previstos e conciliação](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=142-4900); peças na seção 18 do catálogo.

**Perguntas da tela.** Como o mês deve terminar? O que ainda vai entrar e sair?

**Ordem de leitura.** Saldo previsto em `type-display` → a conta em texto (“R$ 1.826,70 hoje + R$ 300,00 a receber − R$ 249,80 a pagar”) → previstas do mês, atrasadas primeiro e depois por data → “Confirmadas e puladas”, recolhido → todas as recorrências.

**O estado previsto.** É dinheiro que ainda não entrou nem saiu, e não pode parecer confirmado:

- a palavra “Previsto” ou “Prevista” aparece na linha, no título do grupo ou na faixa;
- contorno e divisória tracejados em `--border-control`, sobre `--surface-raised`, e valor em peso regular; o confirmado usa linha cheia e peso forte;
- fica fora do saldo confirmado e do cartão verde;
- só vira lançamento por ação da pessoa. Atrasadas contam no saldo previsto até serem confirmadas ou puladas.

| Peça | Base | Uso |
|---|---|---|
| Linha de previsto | `EntryRow` e `ledgerColumns` | Colunas do extrato mais a situação. O botão da linha abre a edição, com “Pular este mês” e “Encerrar recorrência”. “Confirmar” é um botão à parte, só em “Vence hoje” e “Atrasada”, e fica na segunda linha no celular. |
| Linha de recorrência | Linha de previsto | O modelo: dia, valor, próxima data e “Ativa” ou “Encerrada”. |
| Faixa de saldo previsto | Faixa de contexto | Na Carteira, entre os totais e o extrato, na tela e no DOM. Some no mês encerrado, com filtro de categoria, sem recorrências ou se a leitura falhar, sem virar erro. |
| Par de conciliação | `ImportPreviewRow` | A transação do extrato e a prevista que parece corresponder, com o motivo em texto. “É o mesmo” já vem marcado só com valor igual e uma candidata. Se já foi confirmada à mão, a linha vem desmarcada. |
| Escolha de alcance | Controle segmentado | “Só esta” (padrão) ou “Esta e as próximas”, com o efeito escrito abaixo. O que já foi confirmado nunca muda. |
| Opção | Caixa da prévia | Caixa ou rádio com rótulo e alvo de 44 px. |

Saldo previsto negativo leva o sinal e a palavra “Negativo”, sem vermelho. No mês futuro não há saldo previsto, só as previstas. Se o resultado de uma confirmação for incerto, a repetição fica bloqueada e a única ação é “Verificar operação”.

## Categorização por regras

Proposta ainda não implementada. Pranchas em [Categorização por regras](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=139-4418); peças na seção 17 do catálogo.

**Pergunta da prévia.** O que ainda preciso corrigir antes de importar? Linhas para revisar vêm primeiro; em cada grupo, por data.

| Peça | Base | Uso |
|---|---|---|
| Linha da prévia | `ImportPreviewRow` | Acrescenta a origem da categoria em `type-micro`: “Por regra: MERCADO SOL”, “Escolhida por você” ou “Escolha uma categoria”. Importar sem revisar continua permitido. |
| Faixa de oferta de regra | Aviso azul | Aparece abaixo da linha corrigida, sem tirar o foco dela, uma por vez. O texto da regra pode ser editado antes de criar. “Só desta vez” não pergunta de novo para o mesmo texto naquela importação. |
| Linha de regra | `EntryRow` | Em Configurações: texto procurado, categoria, tipo, “Editar” e “Excluir”. Uma linha no desktop, duas no celular. |

Se duas regras servirem, vale a de texto mais longo. Uma regra só afeta as próximas importações.

## Conta, acesso e demonstração

Proposta ainda não implementada. Pranchas em [Conta, acesso e demonstração](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=144-7115); peça na seção 19 do catálogo.

- **Recuperar a senha:** usa o cartão e o fundo atuais. A resposta é a mesma, exista a conta ou não. A nova senha reaproveita os requisitos do cadastro.
- **Entrada:** “Explorar demonstração” ocupa o lugar de “Continuar com Google”. Senha alterada e conta excluída avisam na própria entrada.
- **Faixa de demonstração:** azul (`--surface-info`), logo depois do cabeçalho em todas as telas, e não fecha. Traz “Criar conta” e “Sair da demonstração”, que substitui o “Sair” do cabeçalho. Na demonstração não há senha para alterar nem conta para excluir.
- **Configurações:** Minha conta → Regras de categoria → Seus dados → Suporte → Excluir conta, este separado dos demais.
- **Excluir conta:** o foco começa em “Cancelar”, e a pessoa confirma com a senha. Durante a exclusão, Escape não fecha.

**Pares para `test:contrast`** das peças novas: `text-accent` e `text-body` sobre `surface-info`, com mínimo de 4,5:1; `border-control`, `border-accent` e `focus` sobre `surface-info`, com mínimo de 3:1. Os demais pares já são testados.
