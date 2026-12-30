# Sistema visual — Ez-Finance

Leia antes de criar ou mudar interface. Aqui fica só o que exige julgamento; escala visual, receitas, sombras, `SheetDialog`, `goTo` e animações ficam no ESLint (`web/eslint.config.js`), e o contraste em `web/tests/e2e/visual-contrast.mjs`.

## Onde olhar primeiro

- `web/src/styles/theme.css`: cores, papéis e foco.
- `web/src/styles/index.css`: letras e cantos.
- `web/src/ui/classes.ts`: receitas prontas (`hero`, `panel`, botões, campos, avisos). Reaproveite antes de montar classe nova.
- `web/src/ui/`: peças compartilhadas (`SheetDialog`, `Field`, `CategoryIcon` e `goTo` em `motion.ts`). Só mova uma peça para cá quando outra área precisar dela.

Figma: [Ez-Finance Design System](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System) (mostra a identidade atual, com as propostas ainda no layout anterior; se divergir, o código vence).

## Decisões da identidade nova

Valem para toda tela, nova ou existente.

- **Topo:** cada tela responde a uma pergunta no bloco lilás do topo (`hero`): número, comparação e ação. Um bloco por tela; cartões brancos embaixo detalham. Configurações não tem pergunta nem bloco, só cartões.
- **Gráficos:** comparação de valores é em barras; quanto já foi usado de um limite, em anel. Nunca linha, bolha ou mapa. Até 5 ou 6 itens; o resto vai no painel. Todo gráfico oferece leitura equivalente em texto ou tabela.
- **Navegação:** menu lateral a partir de 1024 px e barra embaixo até lá, com Registrar em todas as telas. O mês fica ao lado do título; “Sair”, em Configurações.
- **Painel:** criar, editar e importar acontecem no painel (`SheetDialog`), sem sair da tela: cabeçalho e rodapé parados, só o meio rola. A ação principal, o progresso, o erro da operação e a pergunta de descartar ou excluir dividem o rodapé; janela separada só ao sair da conta ou da tela com algo pendente.
- **Filtro por categoria:** na Carteira recorta só a lista e marca a barra; o topo continua o do mês inteiro. Em Lançamentos recorta a lista e os totais do topo. Em Análises recorta o bloco lilás e as semanas; “Para onde foi” continua o do mês inteiro. Nada é relido.
- **Destino na tela:** toda ação que leva a outro ponto da mesma tela chama `goTo`, que destaca o destino mesmo quando já está visível e nada rola; com zoom muito baixo, a pessoa pode não perceber para onde foi.
- **Sem empurrar:** nada empurra nada; erro e confirmação usam espaço já reservado.
- **Movimento:** só anima o que mudou, do valor antigo ao novo. Nenhuma ação espera a animação. Com `prefers-reduced-motion: reduce`, tudo aparece pronto; foco e Escape são imediatos; hover não desloca o alvo; movimento contínuo só no login.
- **Cores:** verde é marca, ação e dinheiro que entra. Vermelho é erro, exclusão, saldo negativo ou limite estourado; despesa comum não é vermelha.
- **Categorias:** categoria tem sempre ícone e nome; a cor sozinha não identifica, porque vai se repetir. As pessoas ainda vão criar as próprias: toda tela aguenta 20 categorias e nomes longos.
- **Login:** a arte de fundo do login (`AuthBackdrop`) não muda; pode ganhar detalhes em lilás. O cartão do login não cresce ao trocar entre entrar e criar conta.

## Comportamento e acessibilidade

- **Não inventar dados:** sem zero fictício antes da leitura confirmada; sem bandeira, limite, ranking ou suporte fictício. Tela vazia pode terminar cedo, sem indicador decorativo.
- **Três estados separados:** nunca misture **dado confirmado**, **dado anterior** e **rascunho**.
  - Carregando mostra status sem totais nem retentativa; gravando mostra rótulo explícito e bloqueia reenvio.
  - Falha de leitura mantém o recorte anterior, dizendo que é anterior, sem ações que dependam de dados atuais.
  - Falha de leitura após gravação confirmada informa os dois resultados e avisa que tentar de novo só atualiza a tela: falha de leitura nunca autoriza repetir escrita.
  - Toast anuncia sem mover o foco e some em 2 s; aviso de item fora do recorte fica até mudar mês ou categoria; erros e recuperação não expiram.
- **Mais de um canal:** nunca dependa só de cor, animação ou `hover` para comunicar situação ou liberar informação. Mês vazio sem filtro pode levar ilustração decorativa; filtro sem resultado, não. Use `tabular-nums` nos valores e nomeie resultado e próximo passo (mês vazio ≠ filtro sem resultado).
- **Comparação:** compara o mês em curso na mesma base de dias do anterior (ou mês inteiro se encerrado), sem cor de julgamento; mês futuro não compara e falha só omite a linha.
- **Teclado, foco e formulários:** ordem no DOM igual à visual e à do teclado; primeira parada pula a navegação. Trocar de área foca o título; limpar categoria pelo menu devolve o foco ao filtro; abrir painel foca o primeiro campo (ou título); fechar devolve o foco ao acionador (ou ao item, se ele mudou de lugar; sem ele, ao título da lista). Escape e Fechar só perguntam se houver trabalho a perder (texto digitado, linha de extrato ajustada); pergunta destrutiva começa no botão seguro. Os erros de campo aparecem juntos, ao lado de cada rótulo, e o foco vai ao primeiro. Entrada, edição, confirmação e erro pedem uma decisão por vez.
- **Alvos, largura e zoom:** alvos principais de 44 px (`min-h-11`); sem rolagem horizontal nem corte até 320 px e zoom de 200%.
- **URL:** restaura só `?area=...` (`routes.ts`, com `replaceState`); sem área válida abre Carteira. Nunca gravar filtros, rascunhos ou resultados na URL.
- **Planejamento:** total = soma dos limites menos gasto nas categorias com limite (excesso de uma reduz o total; gasto sem limite fica fora). Anel decorativo; o texto traz situação (“Perto do limite” ≥ 80%, “Limite atingido”, “Passou R$ X”) e valores. Só o mês atual edita limites e mostra valor por dia (o que resta dividido pelos dias restantes, contando hoje, para baixo); mês encerrado usa “Sobraram”; futuro mostra só limites. Se a gravação ficar sem resposta, reler o orçamento e só avisar se o salvo diferir do pedido.

## Casos para testar antes de aprovar uma tela

Teste em `1280×900`, `390×844` e `320 px`: saldo negativo, valor máximo com descrição sem espaços, mês vazio, filtro sem resultado, leitura lenta, falha depois de salvar e 20 categorias.

## Propostas futuras (fora do código atual)

Specs não implementadas ficam em `docs/propostas/`. Leia só a da tarefa atual e apague o arquivo e o link ao implementar:

- [Orçamento: limite na Carteira e média no diálogo](../propostas/planejamento-orcamento.md)
- [Planejamento: aba Previstos e conciliação](../propostas/planejamento-previstos.md)
- [Categorização por regras](../propostas/regras-de-categoria.md)
- [Conta, acesso e demonstração](../propostas/conta-acesso-demonstracao.md)
