---
version: alpha
name: Ez-Finance — Verde editorial
description: Proposta para validar a evolução visual da área financeira Web.
colors:
  primary: "#008254"
  primary-hover: "#006642"
  balance: "#00482F"
  canvas: "#F7F7F7"
  paper: "#FFFFFF"
  mint: "#E3FAF2"
  mint-light: "#EFFCF8"
  mint-strong: "#B7ECDA"
  lime: "#9AE600"
  body: "#3D4045"
  frame: "#D8D9DA"
  link: "#005FB9"
  info-paper: "#EAF4FF"
  ink: "#000000"
  muted: "#64666A"
  rule: "#EBEBEC"
  control-line: "#767B7B"
  lime-soft: "#E8FDAC"
  error-text: "#A42611"
  error-paper: "#FFF8F7"
typography:
  eyebrow:
    fontFamily: Manrope
    fontSize: 0.75rem
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: 0.04em
  section:
    fontFamily: Montserrat
    fontSize: 1.25rem
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: Manrope
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5
  ui:
    fontFamily: Manrope
    fontSize: 0.875rem
    fontWeight: 700
    lineHeight: 1.4
  title:
    fontFamily: Montserrat
    fontSize: 2.25rem
    fontWeight: 700
    lineHeight: 1.15
  amount:
    fontFamily: Montserrat
    fontSize: 3.25rem
    fontWeight: 700
    lineHeight: 1.2
rounded:
  control: 2px
  mark: 4px
  round: 9999px
  panel: 8px
spacing:
  micro: 4px
  compact: 8px
  field: 12px
  block: 16px
  section: 24px
  gutter: 32px
components:
  page:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  filter-panel:
    backgroundColor: "{colors.mint-light}"
    textColor: "{colors.body}"
    rounded: "{rounded.panel}"
  panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    rounded: "{rounded.panel}"
    padding: "{spacing.section}"
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    height: 44px
  primary-button-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.paper}"
  active-navigation:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.primary-hover}"
    typography: "{typography.ui}"
  focus-light:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.link}"
  balance-label:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.lime-soft}"
  balance-value:
    backgroundColor: "{colors.balance}"
    textColor: "{colors.paper}"
    typography: "{typography.amount}"
  control:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: 44px
  control-boundary:
    backgroundColor: "{colors.control-line}"
  secondary-button:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.primary-hover}"
    rounded: "{rounded.control}"
    height: 44px
  outline-button:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.primary-hover}"
    rounded: "{rounded.control}"
    height: 44px
  insight-stat:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  account-support:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.link}"
  ledger-rule:
    backgroundColor: "{colors.rule}"
  panel-frame:
    backgroundColor: "{colors.frame}"
  wordmark:
    backgroundColor: "{colors.balance}"
    textColor: "{colors.lime}"
    rounded: "{rounded.mark}"
  expense-bar:
    backgroundColor: "{colors.mint-strong}"
  feedback-error:
    backgroundColor: "{colors.error-paper}"
    textColor: "{colors.error-text}"
  feedback-info:
    backgroundColor: "{colors.info-paper}"
    textColor: "{colors.link}"
  feedback-success:
    backgroundColor: "{colors.lime-soft}"
    textColor: "{colors.primary-hover}"
---

## Overview

**Implementação React:** a branch editorial parte da `main` já migrada para Tailwind v4. A nota de 3.4 do briefing não provoca downgrade. O protótipo continua uma referência isolada e os tokens de produção são definidos em `web/src/styles/theme.css`.

**Referências e escopo.** O [design system no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System) define a identidade aprovada. O protótipo independente (`prototypes/ez-finance-extrato.html` e `prototypes/ez-finance-editorial.css`) usa dados fictícios e está no checkout de design local, não neste diff. Seus modos Verde editorial e Jade original não são configurações do produto.

**Divergências de composição.** As pranchas de Carteira e Análises ilustram barras horizontais e posicionam o extrato antes do gráfico a 320 px. O produto preserva o gráfico proporcional por faixa de dias, sua alternativa em tabela e a ordem saldo → gráfico → extrato do protótipo navegável. O menu móvel em diálogo, os filtros, a entrada real e o editor têm controles que não estão nas pranchas estáticas. Em Cartões, a prévia não interativa e o painel de situação seguem a separação do Figma, sem adicionar dados ou funcionalidades bancárias. Em Configurações, o suporte fictício não é parte da aplicação.

**Navegação e reflow no produto.** O título precede as ações no cabeçalho móvel, na mesma ordem do DOM; Configurações permanece no grupo da conta. O resumo da Carteira passa a duas colunas a 768 px, e descrição, tipo, data e valor refluem conforme o espaço disponível. A entrada e o mês vazio reutilizam o recibo decorativo; o filtro sem resultados não recebe ilustração.

Ao recarregar, a URL restaura a área selecionada (por exemplo, `?area=analises`). Sem uma área válida, abrir a Carteira. A URL guarda apenas a área: não registra filtros, rascunhos ou resultados, nem cria novas entradas no histórico do navegador.

**Atalhos e explicação na Carteira.** Os dois atalhos “Ver cartões” são intencionais: um junto aos filtros, antes do extrato na ordem de teclado, e outro no rodapé, para quem já percorreu a lista. A explicação do saldo fica dentro do painel, logo após os totais; o protótipo a apresenta em um bloco separado. Em Análises, o gráfico e a leitura focal podem ocupar colunas vizinhas no desktop, mantendo a ordem de leitura e empilhando em telas estreitas.

O Ez-Finance já tem Jade por função, Manrope local, foco contextual, controles compartilhados e um recorte mensal único. A evolução dá à cor papéis distintos e ao saldo mais presença, sem tirar a neutralidade da lista. A [análise independente do NerdWallet](https://getdesign.md/nerdwallet/design-md) combina uma abertura editorial saturada com superfícies claras de comparação. Aqui, a abertura pertence ao **saldo**; a matriz de comparação vira **extrato**.

## Colors

| Papel | Decisão |
|---|---|
| Marca e ação | Adotar `#008254` para ação primária, ícone ativo e receita no gráfico. Branco sobre esse verde passa para texto; `#008254` sobre menta 100 não. Usar `#006642` no hover e no rótulo sobre menta. |
| Saldo | Adotar `#00482F` → `#006642` no único gradiente. Valor branco, rótulo lima suave `#E8FDAC` e seta decorativa que não representa tendência financeira. |
| Lima | `#9AE600` no monograma sobre floresta; `#E8FDAC` na confirmação com texto. Não usar lima como texto em branco. `#DDFA88`, `#A8EA4C` e `#8DC63F` ficam de fora por sobreposição de papéis. |
| Menta | `#EFFCF8` em filtros, vazio e carregamento; `#E3FAF2` em seleção e hover; `#B7ECDA` em detalhe gráfico com contorno e legenda. Não mapear a escada a categorias financeiras. |
| Neutros | Branco e `#F7F7F7` separam dados de estrutura; preto, `#3D4045` e `#64666A` sustentam a hierarquia. `#EBEBEC` e `#D8D9DA` são filetes decorativos; `#767B7B` delimita controles. Não usar `#B1B3B5` para informação. |
| Azul | Adotar `#005FB9` para apoio, diagnóstico e foco; sobre `#EAF4FF` em aviso. `#4B99E6` não substitui texto nem foco. |
| Vermelho | Manter `#A42611` e `#FFF8F7` do Ez-Finance em erro e exclusão. `#DE2828` deixa pouca margem nesse fundo. Despesa é um tipo de movimentação, não falha. |

Verificar combinações de uso: 4,5:1 para texto normal e 3:1 para elementos essenciais não textuais. Em eventual adoção, definir os valores em `web/src/styles/theme.css` e cobrir novos pares em `npm --prefix web run test:contrast`.

## Typography

Replicar o contraste de peso da referência, não as fontes licenciadas Gotham, GothamDisplay e Chronicle. **Montserrat** local (SIL OFL) em títulos, marca e saldo; **Manrope** nos controles e no extrato. Corpo 400, metadados 600, títulos e valores 700. Não usar corpo 300 para números ou instruções; deixar serifa para um eventual fluxo editorial longo.

16 px no corpo e nas linhas de dados; 14 px em controles e metadados; 12 px só em microcontexto, legenda curta e cabeçalho de coluna. Título de 26 a 36 px; saldo de aproximadamente 29 a 52 px. Números tabulares, em BRL e sem truncar valores ou descrições. Caixa alta apenas em microcontexto e cabeçalhos, não nos botões.

## Layout

Da referência: linhas compactas, respiro entre seções, passos de 4 e 8 px e conteúdo de até 1200 px. A navegação fica clara; ordem de leitura título/ação → filtros → saldo → fluxo → extrato → formulário. Não copiar pesquisa, categorias promocionais ou menu público.

Abaixo de 1024 px, navegação em diálogo; perto de 688 px, resumo em uma coluna; a 480 px, descrição e valor em linhas distintas. Alvos principais de 44 px. A primeira parada de teclado pula a navegação; mudar de área foca o título. Sem rolagem horizontal ou corte de dados.

## Elevation & Depth

Usar filetes e preenchimento, sem sombras nos indicadores ou na tabela. O saldo é a única superfície larga saturada dentro do extrato; na entrada, a ilustração ocupa esse papel. A seta se inspira no bloco estatístico, mas não é um gráfico. Reservar sombra discreta ao diálogo flutuante; manter foco com contorno de 3 px.

## Shapes

2 px em botões e campos; 4 px no monograma; 8 px em painéis e diálogos. Círculo só no fundo dos ícones de navegação. Manter limite visível dos campos em vez de copiar literalmente inputs sem moldura. Não transformar o extrato em cartões flutuantes.

## Components

| Padrão da referência | Adaptação |
|---|---|
| `hero-band`, `stat-block-dark`, `stat-chip-light`, `spec-cell` | **Carteira e Análises:** saldo em gradiente; receitas e despesas em branco, rótulo acima do valor. Gráfico distingue séries por texto, preenchimento e contorno. |
| Escada menta e ícones circulares | **Filtros e navegação:** menta clara enquadra o recorte; menta média, faixa lateral e ícone preenchido marcam seleção. Foco é independente. |
| `comparison-row`, links verdes e azuis | **Lançamentos:** descrição, data e valor com filetes horizontais. Linha inteira abre editor. Azul para apoio, verde para ação. No celular, manter valor, tipo e data. |
| Botões retangulares, formulário de acesso, overlay | **Entrada, registro e edição:** título Montserrat, ação em Manrope, erro ligado ao campo. Diálogo destrutivo começa no botão seguro, fecha com Escape e restaura foco. |
| `expert-tip-panel`, painéis claros e aviso de apoio | **Estados:** carregamento sem totais inventados; vazio menta com próximo passo; falha vermelha com recorte anterior explícito; aviso azul para gravação fora do recorte; confirmação lima com texto. |
| Cartão de produto, módulos editoriais e exemplos SaaS | **Cartões e Configurações:** manter estados e atalhos atuais sem inventar cartão bancário, ranking, estrelas, fitas promocionais, depoimentos, assinatura ou carrinho. |

Na Carteira e em Lançamentos, **Registrar** e o atalho do mês vazio abrem o editor em diálogo; a linha abre a edição. O diálogo é centralizado no desktop e ancorado na base no celular. O foco entra em Descrição (ou no título se o formulário não estiver disponível), e Tab permanece no diálogo. Escape e Cancelar protegem o rascunho; clicar fora não fecha. Depois de salvar ou cancelar, devolver foco ao acionador; se a linha sumir, focar o título do extrato, sem interromper uma ação posterior. Rascunhos não alteram o resumo. Repetir uma leitura nunca repete escrita.

Na Carteira e em Análises, o saldo confirmado usa o rótulo **Positivo**, **Negativo** ou **Zerado**. As setas representam o sinal, não uma tendência; o saldo negativo tem cores próprias, distintas de erro. Sem dados confirmados, não apresentar um zero fictício.

### Peças editoriais do protótipo

| Peça | Uso e comportamento |
|---|---|
| Faixa de contexto (`award-ribbon-pill`) | Reaproveita a forma retangular sem significado de prêmio. Vem antes dos dados para identificar o mês e a categoria confirmados. Oferece “Limpar categoria” quando aplicável: o foco volta ao seletor. Em falha, mostra “Exibindo dados anteriores” sem ação de limpeza até uma nova leitura bem-sucedida. |
| Vazio ilustrado (`media-frame-mint`) | Recibo vetorial decorativo em menta só no mês sem lançamentos e sem filtro; o texto e o acesso ao formulário funcionam sem a imagem. Em vazio de categoria, mensagem simples e ação na faixa. |
| Leitura do período (`expert-tip-panel`, `rate-card`) | Só em Análises. Cartões brancos mostram categoria e total dentro da faixa lima. “Ver lançamentos de [categoria]” abre o extrato no mesmo mês e na categoria correspondente; após a leitura, o foco vai ao título da lista. Sem atalho sobre dados anteriores. Empates e ausência de despesas recebem texto explícito. Não é aconselhamento. |
| Expansão (`accordion-row`) | “Como o saldo é calculado?” aparece depois do resumo. Começa fechada; Enter/Espaço alternam sem mover o foco. Explica receitas menos despesas e o efeito do filtro. |
| Hierarquia (`button-secondary`, `button-outline`) | Verde preenchido para registrar, salvar e entrar; cinza suave para cancelar e sair; branco com borda visível para utilidades e acesso ao extrato. Manter alvos de 44 px. |
| Entrada (`hero-band`, `media-frame-mint`, `ex-auth-form-card`) | Na variante editorial, um painel branco de formulário e uma ilustração original de recibo em fundo verde. No celular o formulário vem primeiro. Não mostrar dados reais nem exigir credenciais na demonstração. |
| Cartões e suporte (`product-card`, `spec-cell`, `footer`, `link-inline`) | Cartões preserva a prévia da aplicação: monograma EZ$, ícone de cartão e anel decorativo, agora separados das informações de situação. A variante editorial usa o verde profundo e o mesmo gradiente do saldo. No celular, prévia → situação → atalho para Análises. A prévia não é clicável e não mostra bandeira, número ou limite fictício. Configurações termina em uma área local de suporte com “Diagnóstico local” em azul. |

### Matriz de estados

| Estado | Especificação |
|---|---|
| Normal / hover | Ação primária verde → verde profundo; ação de apoio sobre menta no hover; destrutiva parte de vermelho suave e inverte para fundo vermelho e texto branco. |
| Pressionado / foco | Pressionado ganha filete interno sem deslocar o layout; foco de teclado conserva contorno externo de 3 px. Seleção persistente mantém rótulo e indicador próprios. |
| Carregando / indisponível | O protótipo só simula espera na leitura: “Carregando resumo…” sem totais ou botão de nova tentativa simultâneo. Em futura gravação assíncrona, manter os rótulos explícitos (“Salvando…” / “Excluindo…”) e impedir reenvio enquanto pendente. Controle indisponível não recebe ação. |
| Erro / recuperação | Erro de campo em texto e associado ao controle. Quando a gravação foi confirmada mas a releitura falhou, informar os dois resultados, identificar o recorte anterior e explicar que “Tentar novamente” só atualiza o resumo. Se a pessoa não tiver movido o foco ou mudado de área, a tentativa devolve o foco à faixa confirmada ou ao novo botão de retentativa, conforme o resultado. |

### Movimento em resposta a ações

| Ação | Movimento e limite |
|---|---|
| Interagir com botão, navegação ou linha | Cor de fundo e filete interno em 140 ms, sem mover o alvo. O contorno de foco é imediato. Quando uma ação destrutiva inverte texto e fundo, as cores mudam juntas, sem interpolação. |
| Abrir o menu móvel ou diálogo | Entrada única de 180 ms com `cubic-bezier(.2,.65,.3,1)`: menu avança 10 px; o editor desloca 4 px no desktop ou 8 px no celular, sem fade no formulário. O fundo escurecido entra em 180 ms com `ease-out`. Foco e Escape são imediatos. |
| Expandir a explicação do saldo | O chevron gira 180° em 180 ms e o texto entra de 90% de opacidade e −3 px, só na abertura acionada pela pessoa. Usar a mesma curva do menu, sem animar altura ou repetir a entrada na remontagem do painel aberto. |
| Confirmar a leitura de mês ou categoria | O relatório inteiro vai de 92% a 100% de opacidade em 150 ms (`ease-out`), uma vez por leitura confirmada, inclusive na recuperação, exceto quando o saldo está contando. Não anima no erro, em resposta superada ou no retorno à tela sem consulta. |
| Apresentar ou atualizar o saldo | Na Carteira e em Análises, ao entrar, contar de zero até o saldo confirmado; no mesmo recorte, partir do saldo anterior, inclusive ao cruzar zero. Usar 300 ms para variações de até 10 centavos e 550 ms para as maiores. A contagem é visual, em centavos inteiros, com desaceleração cúbica. Ao alcançar o novo sinal, interpolar a cor em 140 ms; atravessar a paleta cinza na mudança direta entre negativo e positivo. O valor e o rótulo finais ficam acessíveis imediatamente. Não animar totais de receitas e despesas nem reapresentar a contagem ao trocar filtros. |
| Criar ou editar um lançamento | Se a linha estiver no recorte exibido, realçá-la em menta por 800 ms (`ease-out`), uma vez e sem deslocar a lista. Usa `#E3FAF2`, distinto da confirmação em lima suave. Fora do recorte, mostrar apenas a mensagem. |

Com `prefers-reduced-motion: reduce`, todas essas transições são omitidas: valores, texto, chevron, foco e confirmação mudam de imediato. A aplicação não aguarda `animationend` para abrir, salvar, navegar ou restaurar foco.

### Limites da adaptação

- **Trazer onde há tarefa:** marca e navegação, contraste tipográfico, superfícies menta, tabela e células de dados, botões, campos, diálogos, formulário de entrada, painéis, vazio, expansão e recuperação.
- **Adaptar a função, não o cenário:** hero vira saldo ou arte de entrada; a faixa de prêmio vira contexto; o cartão de taxa vira leitura de despesas com acesso ao extrato; o rodapé vira suporte local. Os exemplos de tabela e modal servem à densidade dos dados e ao foco, não à reprodução de estruturas SaaS.
- **[Confirmação breve da sessão](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/?node-id=62-269):** após confirmação de escrita, o toast anuncia o sucesso sem mover o foco e some em 2 s, sem reiniciar ao navegar. A barra superior é decorativa e fica estática com movimento reduzido. Se o lançamento confirmado estiver fora do recorte, a explicação permanece junto aos filtros até mudar mês ou categoria. Erros e ações de recuperação não expiram; falha de releitura não autoriza repetir a escrita.
- **Não importar sem necessidade:** breadcrumb em navegação rasa; mosaico e carrossel no lugar de filtros; selos, estrelas, fotos de produto, avatares, fitas promocionais, publicidade, exemplos de preços, seletor de produtos, assinatura e carrinho. A ausência dessas peças não pede novos fluxos.

## Do's and Don'ts

- Comparar as variantes com o mesmo recorte. Separar preferência estética de legibilidade e conclusão de tarefa.
- Pedir a tarefa primeiro, sem sugerir o clique; depois perguntar qual versão parece mais legível, reconhecível e confiável, e qual componente motivou a percepção.
- Aprovar paleta, tipografia, geometria e intensidade do destaque separadamente. Não adotar tudo só porque um elemento funcionou.

### Referência para novas telas

O guia navegável (modo `?view=library` do protótipo local) fica fora da navegação do produto. Para referência compartilhada, use o [catálogo de componentes no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=8-2). O guia local não é fonte de tokens de produção.

| Tipo de tela | Ordem de leitura e comportamento |
|---|---|
| Consulta e comparação | Título e ação principal → filtros e recorte → lista comparável. Manter número inteiro, data e descrição mesmo quando as colunas virarem linhas. |
| Visão analítica | Título e recorte → síntese → gráfico com tabela em “Ver valores do gráfico” → acesso aos registros. A tabela usa as mesmas faixas e totais do gráfico; manter cabeçalhos, moeda e sinal. |
| Edição focada | Identificar o registro → campos e erros junto da causa → salvar ou cancelar. Devolver foco ao acionador ou, se a linha deixar o recorte, ao título da lista. |
| Preferências | Nome da seção → grupos de informações ou controles → suporte contextual. Não usar indicadores decorativos para preencher uma tela curta. |

**Ida e volta.** De Análises, abrir os lançamentos de uma categoria mantém o mês. “Voltar a Análises” restaura o recorte anterior e o cartão de origem; se a categoria deixou de aparecer, focar o título de “Leitura do período”. Com edição não salva, confirmar descarte antes de retornar. Cancelar a confirmação preserva o rascunho.

**Cenários para revisar antes de adicionar telas.** Em “Cenários de validação”, usar saldo negativo, valor máximo com descrição sem espaços, mês vazio, filtro sem resultados, leitura lenta e falha de atualização após gravação confirmada. O seletor reinicia apenas dados fictícios; não pertence ao produto. Preservar a diferença entre dado confirmado, anterior e rascunho. Se uma gravação já foi confirmada, “Tentar novamente” só recupera a leitura.

**Linguagem.** Nomear o resultado e o próximo passo: “Nenhum lançamento neste mês” não é “Nenhum lançamento para este filtro”. Usar frases em português do Brasil, uma moeda e duas casas decimais; datas em formato local com o mês por extenso na faixa. Não usar só cor, animação ou `hover` para comunicar situação ou liberar informação.

| Hipótese | Tarefa | Critério inicial |
|---|---|---|
| Saldo domina sem esconder contexto. | Informar saldo e mês. | 4 de 5 acertam em até 10 s. |
| O visual editorial não reduz prioridade da lista. | Editar “Mercado da semana” e localizar o novo valor. | 4 de 5 começam na linha certa e concluem sem ajuda; alternar a ordem das variantes. |
| Erro e aviso são distintos. | Recuperar uma falha de leitura; depois cadastrar fora do recorte. | Identificar quando agir e quando a gravação já terminou, sem repeti-la. |

Validação do produto: `make test-web-stage2-pilot` com Chromium do Playwright; `EZ_WEB_TEST_SCREENSHOTS` salva capturas. O checkout local de design, quando disponível com os dois arquivos de protótipo, também contém `web/tests/prototype-design-browser.mjs`. Esse runner isolado não faz parte de um clone limpo e não substitui a Etapa 2, leitor de tela ou participantes.
