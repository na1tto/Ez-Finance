---
name: Ez-Finance — Verde editorial
description: Sistema visual da área financeira Web.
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

**Fontes.** O [design system no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System) define a identidade. Os tokens de produção estão em `web/src/styles/theme.css`; este documento descreve como usá-los.

**Diferenças em relação ao Figma.** As pranchas de Carteira, Lançamentos, Análises e acesso (entrada, cadastro e verificação) seguem o código: cabeçalho em uma linha, totais comparados, extrato em colunas, “Maiores despesas” e gráfico por faixa de dias. A tabela do gráfico, a faixa de recorte filtrado, o menu móvel em diálogo e o movimento contínuo do fundo da entrada não estão nas pranchas estáticas. Em Cartões, a prévia não interativa e o painel de situação seguem a prancha, hoje na página “05 · Arquivo” do Figma, sem adicionar dados ou funcionalidades bancárias. Em Configurações, o suporte fictício não é parte da aplicação.

**Navegação proposta.** No Figma, Planejamento (`?area=planejamento`) entra depois de Carteira e Cartões sai até existir de verdade. O código ainda mostra Cartões; a troca acontece junto com a tela de Planejamento.

**Navegação e reflow no produto.** O título precede as ações no cabeçalho móvel, na mesma ordem do DOM; Configurações permanece no grupo da conta. A partir de 1024 px, cada lançamento é uma linha em colunas (data, descrição, categoria, valor); abaixo disso, duas linhas. A partir de 1280 px, os filtros cabem na linha do título e o extrato divide a tela com a coluna de apoio. O mês vazio usa o recibo decorativo; o filtro sem resultados não recebe ilustração.

Ao recarregar, a URL restaura a área selecionada (por exemplo, `?area=analises`). Sem uma área válida, abrir a Carteira. A URL guarda apenas a área: não registra filtros, rascunhos ou resultados, nem cria novas entradas no histórico do navegador.

**Leitura da Carteira.** Saldo, receitas e despesas → extrato → “Maiores despesas” → “Fluxo de caixa”, na mesma ordem no DOM, no teclado e no celular. Cartões se abre pela navegação, sem atalho repetido na tela. A explicação do saldo vem logo após os totais. Em Análises, o gráfico e a leitura focal podem ocupar colunas vizinhas no desktop, mantendo a ordem de leitura e empilhando em telas estreitas.

A cor tem papéis distintos e o saldo tem presença, sem tirar a neutralidade da lista. A [análise independente do NerdWallet](https://getdesign.md/nerdwallet/design-md) combina uma abertura editorial saturada com superfícies claras de comparação. Aqui, a abertura pertence ao **saldo**; a matriz de comparação vira **extrato**.

## Colors

| Papel | Decisão |
|---|---|
| Marca e ação | `#008254` para ação primária, ícone ativo e receita no gráfico. Branco sobre esse verde passa para texto; `#008254` sobre menta 100 não. Usar `#006642` no hover e no rótulo sobre menta. |
| Saldo | `#00482F` → `#006642` no único gradiente. Valor branco, rótulo lima suave `#E8FDAC` e seta decorativa que não representa tendência financeira. |
| Lima | `#9AE600` no monograma sobre floresta; `#E8FDAC` na confirmação com texto. Não usar lima como texto em branco. `#DDFA88`, `#A8EA4C` e `#8DC63F` ficam de fora por sobreposição de papéis. |
| Menta | `#EFFCF8` em filtros, vazio e carregamento; `#E3FAF2` em seleção e hover; `#B7ECDA` em detalhe gráfico com contorno e legenda. Não mapear a escada a categorias financeiras. |
| Neutros | Branco e `#F7F7F7` separam dados de estrutura; preto, `#3D4045` e `#64666A` sustentam a hierarquia. `#EBEBEC` e `#D8D9DA` são filetes decorativos; `#767B7B` delimita controles. Não usar `#B1B3B5` para informação. |
| Azul | `#005FB9` para apoio, diagnóstico e foco; sobre `#EAF4FF` em aviso. `#4B99E6` não substitui texto nem foco. |
| Vermelho | `#A42611` e `#FFF8F7` em erro e exclusão. `#DE2828` deixa pouca margem nesse fundo. Despesa é um tipo de movimentação, não falha. |

Verificar combinações de uso: 4,5:1 para texto normal e 3:1 para elementos essenciais não textuais. Os valores ficam em `web/src/styles/theme.css`; todo par novo entra em `npm --prefix web run test:contrast`.

### Valores crus e papéis

`web/src/styles/theme.css` é a **fonte de verdade** e tem duas camadas:

1. **Valores crus** (`--raw-*`): poucos, sem intenção no nome. Só os papéis os leem.
2. **Papéis** (`--surface-*`, `--border-*`, `--text-*`, `--balance-*`, `--flow-*`): dizem para que a cor serve. São o único vocabulário dos componentes.

Variedade vem de mais papéis sobre os mesmos valores, não de mais valores. Dois papéis podem apontar para o mesmo valor (`--surface-hover` e `--surface-selected`): a intenção é diferente e um pode mudar sem o outro.

| Intenção | Papéis | Valor cru |
|---|---|---|
| Fundo da página, área rebaixada, controle neutro | `--surface-page`, `--surface-sunken`, `--surface-control` | `neutral-50` |
| Painel, campo, diálogo | `--surface-raised` | `neutral-0` |
| Recorte, vazio e carregamento | `--surface-tint` | `mint-50` |
| Hover; seleção persistente | `--surface-hover`; `--surface-selected` | `mint-100` |
| Ação primária; hover dela | `--surface-accent`; `--surface-accent-hover` | `green-600`; `green-700` |
| Fundo da marca | `--surface-brand` | `green-900` |
| Informação; confirmação; erro | `--surface-info`; `--surface-success`; `--surface-danger` | `blue-50`; `lime-200`; `red-50` |
| Ação destrutiva; hover dela | `--surface-danger-strong`; `--surface-danger-strong-hover` | `red-600`; `red-700` |
| Indisponível; fundo do diálogo | `--surface-disabled`; `--surface-backdrop` | `neutral-100`; `green-900` a 53% |
| Filete entre linhas; contorno de painel; limite de controle | `--border-subtle`; `--border-panel`; `--border-control` | `neutral-100`; `neutral-200`; `neutral-500` |
| Contorno de ação; seleção; erro | `--border-accent`; `--border-selected`; `--border-danger` | `green-700`; `green-600`; `red-600` |
| Título e dado; corpo; apoio | `--text-strong`; `--text-body`; `--text-muted` | `neutral-1000`; `neutral-800`; `neutral-600` |
| Ação em texto; marca; link; erro | `--text-accent`; `--text-brand`; `--text-link`; `--text-danger` | `green-700`; `green-900`; `blue-600`; `red-600` |
| Texto sobre fundo cheio; monograma | `--text-on-fill`; `--text-logo` | `neutral-0`; `lime-500` |
| Ícone de ação; foco | `--icon-accent`; `--focus` | `green-600`; `blue-600` |
| Saldo por sinal | `--balance-{positive,negative,zero}-{start,end,label}`, `--balance-ink`, `--balance-ring` | ver `theme.css` |
| Arte da entrada: principal; profundo; destaque; suave | `--art-accent`; `--art-strong`; `--art-highlight`; `--art-soft` | `green-600`; `green-900`; `lime-500`; `mint-200` |
| Gráfico | `--flow-income`; `--flow-expense`; `--flow-expense-stroke` | `green-600`; `mint-200`; `green-700` |

As chaves de `colors` no frontmatter são apelidos só desta documentação; a aplicação e o Figma usam os papéis acima.

**Para criar um papel:** procure um existente com a mesma intenção; se não houver, declare o novo sobre um valor cru que já existe, atualize esta tabela e inclua o par em `test:contrast`. Valor cru novo só quando nenhum atual atende ao contraste ou à função.

## Typography

Replicar o contraste de peso da referência, não as fontes licenciadas Gotham, GothamDisplay e Chronicle. **Montserrat** local (SIL OFL) em títulos, marca e saldo; **Manrope** nos controles e no extrato. Corpo 400, metadados 600, títulos e valores 700. Não usar corpo 300 para números ou instruções; sem serifa.

A escala tem seis degraus, definidos em `web/src/styles/index.css`. O degrau traz família, tamanho e entrelinha juntos:

| Classe | Uso | Forma |
|---|---|---|
| `type-display` | Valor do saldo | Montserrat 700, 29 a 52 px |
| `type-title` | Título da tela | Montserrat 700, 26 a 36 px |
| `type-section` | Título de painel; totais de receitas e despesas | Montserrat 700, 20 px |
| `type-body` | Corpo, campos e linhas de dados | Manrope, 16 px |
| `type-ui` | Controles, rótulos e metadados | Manrope, 14 px |
| `type-micro` | Legenda curta e ajuda; `type-caps` é a variante em caixa alta | Manrope, 12 px |

Nos degraus Manrope só o peso varia: normal (400), `font-semibold` (600) ou `font-bold` (700), os únicos arquivos carregados. Um peso 500 seria desenhado como 400. Abaixo de 384 px, os totais da Carteira usam `type-body` para não quebrar o valor.

Números tabulares, em BRL e sem truncar valores ou descrições. Caixa alta apenas em microcontexto e cabeçalhos, não nos botões.

## Layout

Da referência: linhas compactas, respiro entre seções, passos de 4 e 8 px e conteúdo de até 1200 px. A navegação fica clara; ordem de leitura título/ação → filtros → totais → extrato → apoio (maiores despesas e fluxo). Não copiar pesquisa, categorias promocionais ou menu público.

Abaixo de 1024 px, navegação em diálogo; abaixo de 768 px, saldo na largura toda com receitas e despesas lado a lado; abaixo de 640 px, “Registrar” vira ícone com nome acessível e “Sair” vai para o menu. Alvos principais de 44 px. A primeira parada de teclado pula a navegação; mudar de área foca o título. Sem rolagem horizontal ou corte de dados.

## Elevation & Depth

Usar filetes e preenchimento, sem sombras nos indicadores ou na tabela. O saldo é a única superfície larga saturada dentro do extrato; na entrada, a onda do canto ocupa esse papel. A seta se inspira no bloco estatístico, mas não é um gráfico. Reservar sombra discreta ao diálogo flutuante; manter foco com contorno de 3 px.

## Shapes

2 px em botões e campos; 4 px no monograma; 8 px em painéis e diálogos. Círculo só no fundo dos ícones de navegação e na arte da entrada. Manter limite visível dos campos em vez de copiar literalmente inputs sem moldura. Não transformar o extrato em cartões flutuantes.

## Components

| Padrão da referência | Adaptação |
|---|---|
| `hero-band`, `stat-block-dark`, `stat-chip-light`, `spec-cell` | **Carteira e Análises:** saldo em gradiente; receitas e despesas em branco, rótulo acima do valor. Gráfico distingue séries por texto, preenchimento e contorno. |
| Escada menta e ícones circulares | **Filtros e navegação:** menta clara enquadra o recorte; menta média, faixa lateral e ícone preenchido marcam seleção. Foco é independente. |
| `comparison-row`, links verdes e azuis | **Lançamentos:** data, descrição, categoria e valor com filetes horizontais. Linha inteira abre editor. Azul para apoio, verde para ação. No celular, descrição e valor na primeira linha, categoria e data na segunda; o tipo fica no sinal do valor e no texto para leitor de tela. |
| Botões retangulares, formulário de acesso, overlay | **Entrada, registro e edição:** título Montserrat, ação em Manrope, erro ligado ao campo. Diálogo destrutivo começa no botão seguro, fecha com Escape e restaura foco. |
| `expert-tip-panel`, painéis claros e aviso de apoio | **Estados:** carregamento sem totais inventados; vazio menta com próximo passo; falha vermelha com recorte anterior explícito; aviso azul para gravação fora do recorte; confirmação lima com texto. |
| Cartão de produto, módulos editoriais e exemplos SaaS | **Cartões e Configurações:** manter estados e atalhos atuais sem inventar cartão bancário, ranking, estrelas, fitas promocionais, depoimentos, assinatura ou carrinho. |

Na Carteira e em Lançamentos, **Registrar** e o atalho do mês vazio abrem o editor em diálogo; a linha abre a edição. O diálogo é centralizado no desktop e ancorado na base no celular. O foco entra em Descrição (ou no título se o formulário não estiver disponível), e Tab permanece no diálogo. Escape e Cancelar protegem o rascunho; clicar fora não fecha. Depois de salvar ou cancelar, devolver foco ao acionador; se a linha sumir, focar o título do extrato, sem interromper uma ação posterior. Rascunhos não alteram o resumo. Repetir uma leitura nunca repete escrita.

**Importar extrato** é uma alternativa de entrada dentro desse mesmo diálogo: o grupo "Como registrar" (Manual, padrão, e Importar extrato) reaproveita o padrão segmentado do "Tipo". A prévia mostra o campo "Arquivo OFX", o resumo da conta e do período e uma lista no mesmo layout da linha do extrato, com caixa de seleção, categoria e a situação sempre em texto ("Já importado", "Repetida no extrato", "Data futura", "Valor inválido", "Data inválida", "Importado", "Não importado"). Concluir fecha o diálogo, avisa com o toast e devolve o foco a Registrar; fechar com a prévia carregada pede a confirmação de descarte, que reusa o título e os botões atuais ("Descartar alterações?"), mas diz que a prévia não importada será descartada e que o que já foi importado continua salvo; fechar depois de uma importação parcial relê o mês e anuncia os criados no toast. Não há protótipo próprio desta tela: foi composta a partir do catálogo do Figma, só com peças existentes. O realce menta das linhas recém-importadas no extrato e a animação de troca de conteúdo do diálogo não foram implementados.

Na Carteira e em Análises, o saldo confirmado usa o rótulo **Positivo**, **Negativo** ou **Zerado**. As setas representam o sinal, não uma tendência; o saldo negativo tem cores próprias, distintas de erro. Sem dados confirmados, não apresentar um zero fictício.

### Peças editoriais

| Peça | Uso e comportamento |
|---|---|
| Faixa de contexto (`award-ribbon-pill`) | Reaproveita a forma retangular sem significado de prêmio. Aparece antes dos dados quando há filtro de categoria ou dados anteriores; sem filtro, o mês do cabeçalho já diz o recorte, e a faixa fica só para leitor de tela e foco. Oferece “Limpar categoria” quando aplicável: o foco volta ao seletor. Em falha, mostra “Exibindo dados anteriores” sem ação de limpeza até uma nova leitura bem-sucedida. |
| Comparação do total | Uma linha `type-micro` sob cada total da Carteira: “R$ 188,00 a menos que de 1 a 21 de novembro”. O mês em curso se compara só com os mesmos dias do anterior; um mês encerrado, com o anterior inteiro. Sem julgamento por cor. Sem lançamentos antes, dizer isso; se a leitura falhar, a linha some sem virar erro. Mês futuro não tem comparação. |
| Maiores despesas | Até quatro categorias, com valor e barra proporcional à maior. A linha é um botão: filtra a tela, marca a seleção em menta (`aria-pressed`) e o segundo clique desfaz. O foco vai ao seletor de categoria, que permanece durante a leitura. |
| Vazio ilustrado (`media-frame-mint`) | Recibo vetorial decorativo em menta só no mês sem lançamentos e sem filtro; o texto e o acesso ao formulário funcionam sem a imagem. Em vazio de categoria, mensagem simples e ação na faixa. |
| Leitura do período (`expert-tip-panel`, `rate-card`) | Só em Análises. Cartões brancos mostram categoria e total dentro da faixa lima. “Ver lançamentos de [categoria]” abre o extrato no mesmo mês e na categoria correspondente; após a leitura, o foco vai ao título da lista. Sem atalho sobre dados anteriores. Empates e ausência de despesas recebem texto explícito. Não é aconselhamento. |
| Expansão (`accordion-row`) | “Como o saldo é calculado?” aparece depois do resumo. Começa fechada; Enter/Espaço alternam sem mover o foco. Explica receitas menos despesas e o efeito do filtro. |
| Hierarquia (`button-secondary`, `button-outline`) | Verde preenchido para registrar, salvar e entrar; cinza suave para cancelar e sair; branco com borda visível para utilidades e acesso ao extrato. Manter alvos de 44 px. |
| Entrada (`hero-band`, `media-frame-mint`, `ex-auth-form-card`) | Marca acima de um cartão branco de até 400 px, com título `type-section` centralizado. O fundo menta cobre a tela inteira, com brilhos vetoriais e a onda verde no canto inferior (`AuthBackdrop`), tudo decorativo. No celular ficam só dois brilhos no topo e uma onda menor, sem alcançar o link do rodapé. |
| Requisitos da senha | No cadastro, lista `type-micro` sob o campo: cada item troca o círculo por um visto e passa a verde enquanto a pessoa digita. O estado também vai em texto para leitor de tela, com a contagem anunciada. A lista e a validação saem da mesma regra (`passwordPolicy.ts`). |
| Cartões e suporte (`product-card`, `spec-cell`, `footer`, `link-inline`) | Cartões preserva a prévia da aplicação: monograma EZ$, ícone de cartão e anel decorativo, agora separados das informações de situação. Usa o verde profundo e o mesmo gradiente do saldo. No celular, prévia → situação → atalho para Análises. A prévia não é clicável e não mostra bandeira, número ou limite fictício. Configurações termina em uma área local de suporte com “Diagnóstico local” em azul. |

### Matriz de estados

| Estado | Especificação |
|---|---|
| Normal / hover | Ação primária verde → verde profundo; ação de apoio sobre menta no hover; destrutiva parte de vermelho suave e inverte para fundo vermelho e texto branco. |
| Pressionado / foco | Pressionado ganha filete interno sem deslocar o layout; foco de teclado conserva contorno externo de 3 px. Seleção persistente mantém rótulo e indicador próprios. |
| Carregando / indisponível | Leitura: “Carregando resumo…”, sem totais nem botão de nova tentativa ao mesmo tempo. Gravação: rótulos explícitos (“Salvando…” / “Excluindo…”) e reenvio bloqueado enquanto pendente. Controle indisponível não recebe ação. |
| Erro / recuperação | Erro de campo em texto e associado ao controle. Quando a gravação foi confirmada mas a releitura falhou, informar os dois resultados, identificar o recorte anterior e explicar que “Tentar novamente” só atualiza o resumo. Se a pessoa não tiver movido o foco ou mudado de área, a tentativa devolve o foco à faixa confirmada ou ao novo botão de retentativa, conforme o resultado. |

### Movimento em resposta a ações

| Ação | Movimento e limite |
|---|---|
| Interagir com botão, navegação ou linha | Cor de fundo e filete interno em 140 ms, sem mover o alvo. O contorno de foco é imediato. Quando uma ação destrutiva inverte texto e fundo, as cores mudam juntas, sem interpolação. |
| Abrir o menu móvel ou diálogo | Entrada única de 180 ms com `cubic-bezier(.2,.65,.3,1)`: menu avança 10 px; o editor desloca 4 px no desktop ou 8 px no celular, sem fade no formulário. O fundo escurecido entra em 180 ms com `ease-out`. Foco e Escape são imediatos. |
| Trocar entre entrar e criar conta | Sem recarregar: o conteúdo anterior some em 100 ms, o novo sobe 12 px em 200 ms e o cartão ajusta a altura em 260 ms, com a curva do menu (View Transitions). O fundo não para. O foco vai ao título, e Voltar desfaz a troca. Navegador sem suporte troca direto. |
| Expandir a explicação do saldo | O chevron gira 180° em 180 ms e o texto entra de 90% de opacidade e −3 px, só na abertura acionada pela pessoa. Usar a mesma curva do menu, sem animar altura ou repetir a entrada na remontagem do painel aberto. |
| Confirmar a leitura de mês ou categoria | O relatório inteiro vai de 92% a 100% de opacidade em 150 ms (`ease-out`), uma vez por leitura confirmada, inclusive na recuperação, exceto quando o saldo está contando. Não anima no erro, em resposta superada ou no retorno à tela sem consulta. |
| Apresentar ou atualizar o saldo | Na Carteira e em Análises, ao entrar, contar de zero até o saldo confirmado; no mesmo recorte, partir do saldo anterior, inclusive ao cruzar zero. Usar 300 ms para variações de até 10 centavos e 550 ms para as maiores. A contagem é visual, em centavos inteiros, com desaceleração cúbica. Ao alcançar o novo sinal, interpolar a cor em 140 ms; atravessar a paleta cinza na mudança direta entre negativo e positivo. O valor e o rótulo finais ficam acessíveis imediatamente. Não animar totais de receitas e despesas nem reapresentar a contagem ao trocar filtros. |
| Criar ou editar um lançamento | Se a linha estiver no recorte exibido, realçá-la em menta por 800 ms (`ease-out`), uma vez e sem deslocar a lista. Usa `#E3FAF2`, distinto da confirmação em lima suave. Fora do recorte, mostrar apenas a mensagem. |

**Exceção: fundo da entrada.** Os brilhos flutuam (4,5 s), pulsam (3 s) e giram (12 s) sem parar, por decisão de estilo: são pequenos, ficam fora do cartão e usam só `transform` e `opacity`. A onda do canto não se move. Não repetir esse movimento ambiente nas telas de dados.

Com `prefers-reduced-motion: reduce`, todas essas transições são omitidas: valores, texto, chevron, foco e confirmação mudam de imediato. A aplicação não aguarda `animationend` para abrir, salvar, navegar ou restaurar foco.

### Limites da adaptação

- **Trazer onde há tarefa:** marca e navegação, contraste tipográfico, superfícies menta, tabela e células de dados, botões, campos, diálogos, formulário de entrada, painéis, vazio, expansão e recuperação.
- **Adaptar a função, não o cenário:** hero vira saldo ou arte de entrada; a faixa de prêmio vira contexto; o cartão de taxa vira leitura de despesas com acesso ao extrato; o rodapé vira suporte local. Os exemplos de tabela e modal servem à densidade dos dados e ao foco, não à reprodução de estruturas SaaS.
- **[Confirmação breve da sessão](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/?node-id=62-269):** após confirmação de escrita, o toast anuncia o sucesso sem mover o foco e some em 2 s, sem reiniciar ao navegar. A barra superior é decorativa e fica estática com movimento reduzido. Se o lançamento confirmado estiver fora do recorte, a explicação permanece junto aos filtros até mudar mês ou categoria. Erros e ações de recuperação não expiram; falha de releitura não autoriza repetir a escrita.
- **Não importar sem necessidade:** breadcrumb em navegação rasa; mosaico e carrossel no lugar de filtros; selos, estrelas, fotos de produto, avatares, fitas promocionais, publicidade, exemplos de preços, seletor de produtos, assinatura e carrinho. A ausência dessas peças não pede novos fluxos.

## Do's and Don'ts

- Não usar só cor, animação ou `hover` para comunicar situação ou liberar informação.
- Não inventar dado: sem zero fictício antes da leitura confirmada, sem cartão bancário, ranking ou limite ilustrativo.
- Distinguir sempre dado confirmado, dado anterior e rascunho.

### Nunca

Cada regra é uma busca, não um julgamento. O ESLint (`never` em `web/eslint.config.js`) recusa as cinco primeiras; os testes `designRules.test.ts` e `themeColors.test.ts` cobram as duas últimas.

1. Nunca hex nem função de cor em componente: sempre um papel.
2. Nunca `--raw-*` nem cor da paleta do Tailwind (`text-white`, `bg-red-500`) em componente.
3. Nunca tamanho, entrelinha, espaçamento entre letras ou peso avulso (`text-sm`, `leading-*`, `tracking-*`, `font-medium`): sempre um degrau `type-*`.
4. Nunca margem, preenchimento ou `gap` fora de 1, 2, 3, 4, 6 e 8 (4, 8, 12, 16, 24 e 32 px).
5. Nunca raio fora de `xs`, `sm`, `lg` e `full`.
6. Nunca cor literal em papel, nem valor cru repetido ou sem papel que o use.
7. Nunca papel que `theme.css` não declara: a variável falharia em silêncio.

Se uma tela parecer exigir exceção, o que falta é um papel ou um degrau: proponha-o no sistema em vez de silenciar a regra.

### Planejamento: aba Orçamento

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

### Planejamento: aba Previstos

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

### Categorização por regras

Proposta ainda não implementada. Pranchas em [Categorização por regras](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=139-4418); peças na seção 17 do catálogo.

**Pergunta da prévia.** O que ainda preciso corrigir antes de importar? Linhas para revisar vêm primeiro; em cada grupo, por data.

| Peça | Base | Uso |
|---|---|---|
| Linha da prévia | `ImportPreviewRow` | Acrescenta a origem da categoria em `type-micro`: “Por regra: MERCADO SOL”, “Escolhida por você” ou “Escolha uma categoria”. Importar sem revisar continua permitido. |
| Faixa de oferta de regra | Aviso azul | Aparece abaixo da linha corrigida, sem tirar o foco dela, uma por vez. O texto da regra pode ser editado antes de criar. “Só desta vez” não pergunta de novo para o mesmo texto naquela importação. |
| Linha de regra | `EntryRow` | Em Configurações: texto procurado, categoria, tipo, “Editar” e “Excluir”. Uma linha no desktop, duas no celular. |

Se duas regras servirem, vale a de texto mais longo. Uma regra só afeta as próximas importações.

### Conta, acesso e demonstração

Proposta ainda não implementada. Pranchas em [Conta, acesso e demonstração](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=144-7115); peça na seção 19 do catálogo.

- **Recuperar a senha:** usa o cartão e o fundo atuais. A resposta é a mesma, exista a conta ou não. A nova senha reaproveita os requisitos do cadastro.
- **Entrada:** “Explorar demonstração” ocupa o lugar de “Continuar com Google”. Senha alterada e conta excluída avisam na própria entrada.
- **Faixa de demonstração:** azul (`--surface-info`), logo depois do cabeçalho em todas as telas, e não fecha. Traz “Criar conta” e “Sair da demonstração”, que substitui o “Sair” do cabeçalho. Na demonstração não há senha para alterar nem conta para excluir.
- **Configurações:** Minha conta → Regras de categoria → Seus dados → Suporte → Excluir conta, este separado dos demais.
- **Excluir conta:** o foco começa em “Cancelar”, e a pessoa confirma com a senha. Durante a exclusão, Escape não fecha.

**Pares para `test:contrast`** das peças novas: `text-accent` e `text-body` sobre `surface-info`, com mínimo de 4,5:1; `border-control`, `border-accent` e `focus` sobre `surface-info`, com mínimo de 3:1. Os demais pares já são testados.

### Referência para novas telas

O [catálogo de componentes no Figma](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=8-2) é a referência compartilhada; os tokens de produção vêm só de `theme.css`.

| Tipo de tela | Ordem de leitura e comportamento |
|---|---|
| Consulta e comparação | Título, filtros e ação principal na mesma faixa → totais com contexto → lista comparável → apoio. Manter número inteiro, data e descrição mesmo quando as colunas virarem linhas. |
| Visão analítica | Título e recorte → síntese → gráfico com tabela em “Ver valores do gráfico” → acesso aos registros. A tabela usa as mesmas faixas e totais do gráfico; manter cabeçalhos, moeda e sinal. |
| Edição focada | Identificar o registro → campos e erros junto da causa → salvar ou cancelar. Devolver foco ao acionador ou, se a linha deixar o recorte, ao título da lista. |
| Preferências | Nome da seção → grupos de informações ou controles → suporte contextual. Não usar indicadores decorativos para preencher uma tela curta. |

### Densidade: o que reaproveitar

Densidade é responder mais perguntas por tela, não encolher letras. O espaço vem de tirar repetição; texto, contraste e alvos de 44 px não diminuem. A Carteira é o exemplo de referência.

| Prática | Como aplicar | Peça pronta |
|---|---|---|
| Começar pela pergunta | Escrever as duas ou três perguntas da tela antes de escolher componentes. Bloco que não responde nenhuma sai. | — |
| Número com contexto | Todo total principal diz “comparado a quê”, em texto e com a mesma base de dias. Se exigir outra leitura, ela vem depois do número e só quando a pessoa para no recorte. | `ComparisonNote`, `compareMonths` |
| Recorte no título | Período e filtros na linha do título, sempre no mesmo lugar; não repetir o recorte em cada painel. | `toolbar` de `FinanceShell`, `ScopeFilters` |
| Linha comparável | Um registro por linha no desktop e duas no celular; colunas fixas, números tabulares à direita. | `EntryRow`, `ledgerColumns` |
| Lista larga, apoio estreito | O conteúdo principal ocupa a coluna flexível; resumos ficam numa coluna de 300 px, que desce para depois da lista em telas menores. | grade de `MonthlySummary` |
| Resumo que filtra | Um ranking ou total é também o caminho para os registros que o formam. | `TopExpenses`, `rankCategories` |
| Vazio não é preenchido | Tela curta pode terminar cedo; não criar indicador para ocupar espaço. | — |

**Onde não aplicar.** Entrada, edição, confirmação e erro pedem uma decisão por vez: mantêm o respiro. Preferências só adensa se houver uma lista longa.

**Antes de aprovar uma tela.** A 1280×900 e a 390×844, conferir se a primeira tela mostra o número principal, seu contexto e as primeiras linhas da lista; se algum texto aparece duas vezes; e se cada elemento responde a uma das perguntas. Uma peça usada por uma segunda área deixa `summary/` e vai para `ui/` se for genérica; até lá, não abstrair antes do uso.

**Ida e volta.** De Análises, abrir os lançamentos de uma categoria mantém o mês. “Voltar a Análises” restaura o recorte anterior e o cartão de origem; se a categoria deixou de aparecer, focar o título de “Leitura do período”. Com edição não salva, confirmar descarte antes de retornar. Cancelar a confirmação preserva o rascunho.

**Casos-limite de toda tela nova.** Saldo negativo, valor máximo com descrição sem espaços, mês vazio, filtro sem resultados, leitura lenta e falha de atualização após gravação confirmada. Preservar a diferença entre dado confirmado, anterior e rascunho. Se uma gravação já foi confirmada, “Tentar novamente” só recupera a leitura.

**Linguagem.** Nomear o resultado e o próximo passo: “Nenhum lançamento neste mês” não é “Nenhum lançamento para este filtro”. Usar frases em português do Brasil, uma moeda e duas casas decimais; datas em formato local com o mês por extenso na faixa. Não usar só cor, animação ou `hover` para comunicar situação ou liberar informação.

**Verificação.** `make test-web-stage2-pilot` roda as jornadas da Carteira no Chromium do Playwright (`EZ_WEB_TEST_SCREENSHOTS` salva capturas) e `npm --prefix web run test:contrast` confere o contraste dos pares de cor.
