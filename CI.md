# CI e Quality Gates — levantamento do estado atual

> Revisão de 10/12/2026, na branch `na1tto/CI-e-Quality-Gates`. As medições foram feitas no checkout da `main` (`109023a`).
> Objetivo: retratar o que o CI garante hoje, onde ele é fraco e por que código gerado por IA pode passar "verde" mesmo sendo ruim.
> Complementa [docs/ci-cd.md](docs/ci-cd.md), que descreve o gate e o contrato de deploy. A seção 6 mostra como reproduzir as medições.

## Resumo

- **O gate não bloqueia nada.** A `main` não tem proteção, há push direto, e os últimos 9 PRs foram mergeados sem nenhuma aprovação. O Check é só informativo.
- **Há uma regressão real que passou verde.** O `make test-sql` está quebrado desde a refatoração `7c26466` (09/12), e os testes pgTAP/RLS deixaram de rodar sem que nenhum gate acusasse (seção 2.1).
- **A API Go está sólida.** staticcheck e golangci-lint (36 linters) não acham nenhum bug grave nem violação de arquitetura. O lint em Go serviria para impedir regressão, não para corrigir problemas atuais.
- **A web é o ponto mais fraco.** São cerca de 1.950 linhas com 93 linhas de teste, nenhum lint, 44 usos inseguros de `any` nas respostas da API e do Auth, 2 efeitos React com dependências faltando e 2 violações das regras do projeto.
- **A segurança não é monitorada.** O govulncheck acusa 28 vulnerabilidades da stdlib Go alcançáveis pelo código, e o `vite` tem 2 vulnerabilidades altas. O Go do dev (1.26.0) é diferente do Go do CI (1.25.3).
- **As suítes completas são saudáveis e baratas.** pgTAP, integração, E2E e smoke passam em cerca de 2,5 min, de forma determinística e com limpeza de fixtures, mas ficam fora do CI.
- **As instruções do agente não são versionadas.** `CLAUDE.md` e `AGENTS.md` estão no `.gitignore`, e cada checkout tem uma versão diferente ou nenhuma.

---

## 1. Visão geral do estado atual

```mermaid
flowchart TD
    dev["Dev / agente de IA<br/>(local, Windows, go1.26.0)"] -->|git push| gh{{"GitHub"}}
    dev -.->|push direto| main[("main<br/>sem proteção")]
    gh -->|push / pull_request / dispatch| wf["Workflow Check<br/>1 job · ubuntu-24.04 · go1.25.3 · 15 min"]

    subgraph job["make check RACE=-race"]
        direction TB
        f["format<br/>gofmt -l"] --> h["test-helpers<br/>parse .ps1 + asserts com doubles<br/>node --check no runner web"]
        h --> m["verify-go-modules<br/>go mod download + verify"]
        m --> ta["test-api<br/>go test -race ./... + go vet"]
        ta --> tw["test-web-unit<br/>2 arquivos node:test"]
        tw --> b["build<br/>go build + tsc --noEmit + vite build"]
    end
    wf --> job

    job --> res{"verde?"}
    res -->|sim ou não| merge["merge permitido<br/>(nenhum check obrigatório,<br/>nenhuma revisão obrigatória)"]
    merge --> main

    subgraph fora["Fora do CI: só manual/local, exige Docker + Supabase (~2,5 min)"]
        direction TB
        sql["make test-sql<br/>pgTAP / RLS<br/>QUEBRADO desde 7c26466"]
        integ["make integration<br/>testes Go //go:build integration"]
        e2e["make test-web / stage2 / pilot / signup<br/>jornadas Playwright"]
        smoke["make smoke · test:contrast"]
    end
    dev -.-> fora

    subgraph ausente["Inexistente"]
        direction TB
        lint["golangci-lint / staticcheck<br/>ESLint / Prettier"]
        sec["govulncheck / npm audit<br/>Dependabot / CodeQL"]
        cov["limite de cobertura"]
        arch["regras do CLAUDE.md<br/>automatizadas"]
    end

    classDef bad fill:#fde2e1,stroke:#c0392b,color:#000
    classDef warn fill:#fff4d6,stroke:#b9770e,color:#000
    classDef ok fill:#e3f4e8,stroke:#1e8449,color:#000
    class main,merge,ausente,lint,sec,cov,arch,sql bad
    class fora,integ,e2e,smoke warn
    class f,h,m,ta,tw,b ok
```

### 1.1 O que roda em cada execução

| Etapa (`make check`) | Ferramenta | O que realmente pega |
| --- | --- | --- |
| `format` | `gofmt -l` (via `scripts/dev.ps1`) | Formatação Go. **Nada para TS/TSX/CSS.** |
| `test-helpers` | `scripts/test-helpers.ps1` | Sintaxe dos `.ps1`, guardas de `local.ps1` com doubles, `node --check` em `run-browser-suite.mjs`. **Não confere os comandos que o `dev.ps1` monta.** |
| `verify-go-modules` | `go mod download` + `go mod verify` | Integridade de `go.sum`. |
| `test-api` | `go test -race ./...` + `go vet ./...` | Testes unitários Go (sem tag `integration`) e o conjunto padrão do vet. |
| `test-web-unit` | `node --test` em 2 arquivos | Lógica pura de `finance/model` (dinheiro, datas, transação, categorias). |
| `build` | `go build`, `tsc --noEmit` (`strict: true`), `vite build` | Erros de compilação e de tipo. |

### 1.2 Pontos fortes (manter)

- Actions fixadas por SHA, `permissions: contents: read`, `persist-credentials: false`, `timeout-minutes` e `concurrency` com cancelamento.
- `-race`, `go mod verify` e `go vet` no gate. Os testes Go são estáveis com `-shuffle=on -count=3`.
- **Testes de contrato** já existentes: `TestRoutesMatchOpenAPI`, `TestTransactionHTTPContract`, `TestOpenAPIMatchesFinanceRules` e `categories-consistency.test.mjs` (web × OpenAPI × migration SQL).
- Cobertura Go alta onde há testes unitários: `finance` 100%, `receipts` 100%, `httpapi` 97,4%, `auth` 92,3%.
- Código Go limpo em análise estática profunda (seção 2.3).
- Suítes locais de integração e E2E abrangentes, com isolamento entre contas, perda de resposta e replay, zoom e acessibilidade, todas autolimpantes.
- O mesmo comando (`make check`) roda local e no CI, embora com toolchains diferentes (seção 2.5).

---

## 2. Medições desta revisão

### 2.1 Caso real: uma regressão que o gate não viu

O `make test-sql` é o único comando que prova as regras de banco (grants, RLS, UUID de intenção). No commit `7c26466` (`refactor(OPS-01): remover chamadas recursivas ao Make`, 09/12/2026), tarefa do plano de refatoração assistida por IA, a linha

```diff
-            Invoke-LocalSupabase @('test', 'db', '--local')
+            Invoke-LocalSupabase @( 'db', '--local')
```

perdeu o token `'test'` junto com a remoção da tarefa `test` do `dev.ps1`. Desde então o alvo falha com `Unrecognized flag: --local in command supabase db`, e **nenhum teste pgTAP roda**. Rodados com o comando correto, pelas mesmas guardas do `local.ps1`, os 63 testes passam.

Por que ninguém viu:
- `make check` e o workflow Check continuaram **verdes** em todos os pushes seguintes;
- o `test-helpers` valida só a sintaxe do `dev.ps1`, não os argumentos passados ao CLI;
- o `test-sql` exige Docker, não faz parte do gate e ninguém o rodou depois da refatoração.

Esse é o padrão central deste relatório: **o que não é exercitado automaticamente quebra em silêncio**, e refatorações que "não mudam comportamento" são justamente as que menos recebem verificação manual.

### 2.2 Governança e processo

| Medição | Resultado |
| --- | --- |
| Proteção da `main` (`gh api .../branches/main/protection`) | **`Branch not protected`** (404). Também não há rulesets. |
| Revisões nos últimos 9 PRs mergeados | **0 aprovações.** A única revisão (Copilot, #6) falhou por falta de quota, e o PR foi mergeado mesmo assim. |
| Pushes diretos na `main` | Sim. Ex.: `fix(web): manter a área ao recarregar…` e `docs(deploy): registrar plano…` rodaram o Check como `push` na `main`, sem PR. |
| Instruções do agente por checkout | **Divergentes**: `C:/go/ez-finance` (main) tem só `AGENTS.md`, o worktree `Main-Branch` tem só `CLAUDE.md`, e o worktree `CI-e-Quality-Gates` não tem nenhum dos dois. Todos estão no `.gitignore`. |
| Regras rígidas do `CLAUDE.md` | Limite de 200 linhas e direção de imports (Go via `depguard`, web via grep): **respeitados**. Regra 4, "um componente React por arquivo": **violada em 2 arquivos** (`finance/cards/CardsWorkspace.tsx:18`, `finance/summary/Ledger.tsx:40`). Migrations intactas (`sha256sum -c supabase/SHA256SUMS`: OK nos 4 arquivos). **Nenhuma dessas regras é verificada no gate.** |

### 2.3 API Go

| Medição | Resultado |
| --- | --- |
| Cobertura (`go test -cover ./...`) | `finance` 100% · `receipts` 100% · `httpapi` 97,4% · `auth` 92,3% · `server` 83,3% · `cmd/api` 78,1% · **`db` 0%** · **`env` 0%**. O `db` só é exercitado pelos testes de integração, que estão fora do CI. |
| Testes de integração (`go vet -tags=integration`, `go test -tags=integration -run '^$'`) | **Compilam** hoje, mas fora do gate: nada impede a regressão. |
| Ordem e repetição (`go test -shuffle=on -count=3`) | **Estável.** |
| staticcheck 2025.1.1 (padrão, `-checks all`, `-tags integration`) | **Quase limpo**: 1 achado de estilo (`ST1013`, literal `302` em `auth/verifier_test.go:127`) e, com `-checks all`, 2 avisos `ST1000` (pacote `internal/env` sem comentário). Nenhum bug. |
| golangci-lint v2.5.0 (36 linters, `-tags integration`) | **116 achados: 42 em produção e 74 em testes.** Nenhum bug grave, e `depguard`, `sqlclosecheck`, `rowserrcheck` e `bodyclose` estão limpos. Em produção: 5 `errcheck` (`defer pool.Close()`, `response.Body.Close()`, `rows.Close()`, `tx.Rollback()`, `file.Close()`), 1 `errchkjson` (`json.Encoder.Encode` sem checagem em `httpapi/response.go:20`), 1 `errorlint` (`err == io.EOF` em `httpapi/request.go:38`, seguro nesse uso), 1 `gosec` G304 (leitura de arquivo por variável em `env/file.go:11`, o `.env`), 1 `nilnil` (`loadSessionVerifier` retorna `nil, nil` para "auth desligada"), 2 `gocyclo` (`auth.New` 18 e `Verifier.Verify` 16), 1 `staticcheck` (De Morgan), 17 `revive` (exportados sem doc) e 13 `wrapcheck`. Nos testes: principalmente 16 `errcheck` e 16 `gocognit` (testes longos). |

### 2.4 Web

| Medição | Resultado |
| --- | --- |
| Código × testes | ~1.956 linhas em `web/src` × **93 linhas** de teste unitário, cobrindo só `finance/model`. Hooks (`useSession`, `useTransactionEditor`, `useMonthly`, `useBalanceCount`), `api.ts`, `editor/mutation.ts` e componentes: **0 testes no CI**. |
| `tsc` com flags extras (`noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals/Parameters`) | **6 erros** que o gate atual aceita: acesso possivelmente `undefined` em `money.ts:4`, `CategoryReading.tsx:10`, `DiagnosticsPage.tsx:41` e `TransactionEditor.tsx:79`, mais 2 caminhos sem retorno (TS7030). |
| ESLint 9 (`typescript-eslint` strictTypeChecked, `react-hooks`, `jsx-a11y`, `react/no-multi-comp`, `max-lines`, `complexity`) | **136 achados (125 erros e 11 avisos) em 24 dos 39 arquivos.** Os relevantes estão abaixo. O resto (40 `no-confusing-void-expression`, 14 `no-unnecessary-condition`, 12 de template/`toString` etc.) é estilo ou rigor. |
| ↳ Respostas sem validação | **44 `no-unsafe-*`** em `finance/api.ts` (22), `auth/client.ts` (19) e `DiagnosticsPage.tsx` (3): JSON da API e do Auth usado como `any`, sem validação em runtime. |
| ↳ Efeitos React | **2 `react-hooks/exhaustive-deps`**: `FinanceScreen.tsx:59` (falta `countedResult`) e `useBalanceCount.ts:83` (falta `visualRef`). Há 28 `useEffect` no código, sem nenhum lint de hooks. |
| ↳ Promises | 1 `no-floating-promises` (`DiagnosticsPage.tsx:29`) e 1 `no-misused-promises` (`AccessScreen.tsx:74`, async em handler de evento). |
| ↳ Outros | 3 `no-deprecated` (`FormEvent`, `BeforeUnloadEvent.returnValue`), 9 funções com complexidade > 15 (`useSession.ts`, `TransactionEditor.tsx`, `useTransactionEditor.ts`…), 2 `react/no-multi-comp`, 3 `jsx-a11y/no-redundant-roles`, 1 `jsx-a11y/no-autofocus`. |

### 2.5 Segurança, dependências e toolchain

| Medição | Resultado |
| --- | --- |
| govulncheck v1.1.4 (toolchain local go1.26.0) | **28 vulnerabilidades da biblioteca padrão com chamada alcançável** (exit 3), em `net/http`, `crypto/tls`, `crypto/x509` e `net/url`, com traces partindo de `auth.Verifier.Verify`, `auth.New` e `http.Server.ListenAndServe`. Correções vão de go1.26.1 a **go1.26.11**. Também encontrou 11 em pacotes importados sem chamada alcançável, entre elas 4 do `chi v5.2.3` (IP spoofing em `RealIP` e open redirect em `RedirectSlashes`, corrigidas em v5.2.4/v5.3.0; o código só usa `middleware.NewWrapResponseWriter`), e mais 13 só no nível de módulo. |
| Toolchain Go | **Divergente**: dev local em **go1.26.0**, `go.mod` com `go 1.25.3` sem diretiva `toolchain` e CI fixado em **1.25.3** via `go-version-file`. O govulncheck com a 1.25.3 não foi medido (exigiria baixar o toolchain), mas um quadro semelhante é provável, já que a versão nunca é atualizada. |
| `npm audit` (web) | **2 vulnerabilidades altas** (`vite`), registradas em `docs/ci-cd.md` desde 02/12 e ainda abertas, porque nada no CI falha por isso. |

### 2.6 Suítes locais com Docker (stack `ez-finance-go`)

| Suíte | Resultado | Tempo |
| --- | --- | --- |
| pgTAP (`supabase test db --local`, comando correto) | 63 testes em 2 arquivos, PASS | < 5 s |
| `make test-sql` (como está no repositório) | **Falha antes de rodar** (seção 2.1) | — |
| `make integration` (RLS, despesas, resumo mensal, transações) | PASS, fixtures removidas | ~28 s |
| `make test-web` | PASS | ~20 s |
| `make test-web-stage2` | PASS | ~32 s |
| `make test-web-stage2-pilot` | PASS | ~35 s |
| `make test-web-signup` (Auth simulado, zoom) | PASS | ~11 s |
| `make smoke` | PASS | ~6 s |
| `npm --prefix web run test:contrast` | PASS | ~1 s |
| `make test-signup` (stack descartável) | Não executado | — |

**Total ≈ 2,5 min**, determinístico e autolimpante. O custo de levar essas suítes ao CI é a portabilidade para Linux, já mapeada em `docs/ci-cd.md`, e não o tempo de execução.

---

## 3. Pontos fracos do CI

### 3.1 O gate não bloqueia nada
1. **`main` sem proteção**: o Check é só informativo. PR vermelho pode ser mergeado, e push direto na `main` nem passa por PR.
2. **Nenhuma revisão obrigatória**, sem `CODEOWNERS` e sem template de PR com checklist. Na prática, o único "revisor" é o próprio autor (ou o agente).

### 3.2 Linters fracos
3. **Go: só `gofmt` + `go vet`.** O código atual está limpo em análise profunda (seção 2.3), mas nada impede que código novo de banco e HTTP introduza `rows.Err()` esquecido, erros ignorados ou imports proibidos. O valor do golangci-lint aqui é **preventivo**.
4. **Web: não há ESLint nem Prettier**, só o `tsc`. São 136 achados, dos quais os relevantes são 44 usos inseguros de `any`, 2 efeitos com dependências faltando, 2 erros de promise, 3 APIs depreciadas e 2 violações de regra do projeto. **É o ponto mais fraco em qualidade estática.**
5. **`tsconfig` só com `strict`**: sem `noUncheckedIndexedAccess`, `noImplicitReturns` e `noUnusedLocals/Parameters`. Ligar essas flags revela 6 erros.
6. **Sem lint para os outros artefatos**: `actionlint` (rodado uma vez, à mão), `PSScriptAnalyzer` para os `.ps1`, `spectral`/`redocly` para `contracts/openapi.yaml`, `squawk` para migrations, `markdownlint` para a documentação. O commit `7f6c11d` corrigiu um Mermaid quebrado que nenhum gate pegou.

### 3.3 Testes incompletos
7. **Integração e E2E fora do CI**: pgTAP/RLS, testes Go `//go:build integration`, smoke e jornadas Playwright só rodam localmente, com Docker. O CI não prova SQL, RLS, login nem navegador, e uma dessas suítes já está quebrada sem que ninguém tenha visto (seção 2.1).
8. **Os scripts de prova não são testados**: o `test-helpers` faz parse do `dev.ps1`/`local.ps1` e testa as guardas, mas não confere os comandos montados para o CLI. Um argumento perdido numa refatoração passa.
9. **Os testes de integração nem são compilados no CI**: `go vet -tags=integration` não está no `make check`. Uma refatoração pode quebrar `api/internal/integration/*` sem sinal vermelho, e o `db` fica com 0% de cobertura no CI.
10. **Web praticamente sem testes de comportamento**: só a camada `model` é testada. Hooks, chamadas à API, tratamento de erro, idempotência (`X-Operation-Id`) e estados de UI só são validados pelo `tsc` e pelo build.
11. **Jornadas E2E sem verificação estática**: só o runner passa por `node --check`, os arquivos `tests/e2e/*.mjs` não. Os seletores que o `CLAUDE.md` manda preservar não têm proteção automática.
12. **Sem limite de cobertura**, nem global nem por diff.
13. **Sem testes de propriedade, fuzz ou mutação** para a lógica financeira (centavos, parsing pt-BR, limites), onde um erro custa caro. O Go tem `testing.F` nativo e ele não é usado.

### 3.4 Segurança e dependências
14. **Sem varredura de vulnerabilidades** (nem `govulncheck`, nem `npm audit`, nem CodeQL/Semgrep). Há 28 vulnerabilidades alcançáveis da stdlib e 2 altas no `vite`, abertas desde 02/12.
15. **Versão do Go congelada e divergente**: o CI fixa o patch `1.25.3` e ninguém o atualiza; o dev roda go1.26.0. Sem diretiva `toolchain` nem bot de atualização, o Go nunca recebe patches de segurança, e o que passa local não é o que roda no CI.
16. **Sem Dependabot/Renovate.** `web/package.json` usa faixas `^`; o lockfile segura as versões, mas atualizar é manual e não gera nenhum sinal.
17. **Sem scan de segredos** (gitleaks/trufflehog), num projeto que lida com chaves Supabase e `.env`.

### 3.5 Regras que existem só em texto
18. **As regras rígidas do `CLAUDE.md` não têm enforcement**: limite de 200 linhas, direção de dependências, proibição de pastas novas, um componente por arquivo (já violada) e convenção de nomes.
19. **Migrations imutáveis sem verificação no gate**: `supabase/SHA256SUMS` existe, mas nenhum alvo roda `sha256sum -c`.
20. **Commits convencionais sem verificação** (sem commitlint), embora a regra 13 exija.
21. **Contrato OpenAPI sem diff de breaking change** (ex.: `oasdiff`) entre a `main` e o PR. Os testes de contrato cobrem rotas e regras, mas não mudanças incompatíveis no próprio YAML.

### 3.6 Ambiente e feedback
22. **Dev em Windows e CI só em Ubuntu**, num único job sem matriz. Problemas de CRLF, caminhos e toolchain aparecem tarde.
23. **Um único job serial**: uma falha no `format` esconde as seguintes, e não há relatório JUnit ou de cobertura nem anotações no PR.

---

## 4. Por que a IA pode estar gerando código ruim

O ciclo de um agente é **gerar → rodar o gate → ver verde → parar**. Se o gate é raso, "verde" vira o critério de pronto, e tudo o que o gate não mede fica a cargo da sorte.

Coluna **Base**: **M** indica um motivo comprovado por medição desta revisão; **I** indica uma inferência razoável ainda sem evidência direta.

| # | Motivo | Efeito no código gerado | Base |
| --- | --- | --- | --- |
| 1 | **Refatoração "sem mudar comportamento" sem rede de proteção** | Só o gate rápido roda a cada tarefa. A OPS-01 quebrou o `make test-sql` e tudo continuou verde (seção 2.1). Edições mecânicas em scripts e caminhos são onde a IA erra um token sem que nada acuse. | M |
| 2 | **Integração e E2E fora do CI** | O agente não sobe Docker + Supabase no seu ciclo, então SQL, RLS e jornadas nunca são exercitados por ele. Regressões nessas áreas só aparecem com alguém testando à mão. | M |
| 3 | **Sem barreira de merge nem revisão** | O código da IA chega à `main` sem segundo par de olhos. A revisão automática falhou por quota e o PR foi mergeado mesmo assim. | M |
| 4 | **Instruções do agente fora do versionamento** | Cada checkout tem uma versão diferente de `CLAUDE.md`/`AGENTS.md`, ou nenhuma. O comportamento do agente depende de onde ele foi aberto, e agentes em worktrees novos, na nuvem ou em outra máquina trabalham **sem as regras do projeto**. | M |
| 5 | **Regras só em prosa** | As 13 regras rígidas competem com o resto do contexto e nenhum gate as cobra. A regra 4 já está violada em 2 arquivos, e só o ESLint mostrou isso. | M |
| 6 | **Web sem lint** | Efeitos com dependências faltando, promises soltas e async em handlers de evento já existem. Sem lint, a IA reproduz o padrão do código vizinho, fonte clássica de bugs intermitentes de estado. | M |
| 7 | **Fronteiras sem validação em runtime** | Respostas da API e do Auth entram como `any` (44 achados). O `tsc` não reclama, então a IA pode assumir formatos e renomear campos sem nenhum contrato verificado no cliente. | M |
| 8 | **Testes web quase inexistentes** | Mudanças em hooks e componentes só precisam compilar. A IA refatora lógica de estado e quebra comportamento sem que nenhum teste falhe. | M |
| 9 | **`tsconfig` permissivo** | Indexação e `.find()` sem checagem de `undefined` compilam. É o atalho típico de modelo, e 6 casos já existem. | M |
| 10 | **Testes de integração nem compilam no CI** | Ao mover ou renomear código Go, a IA pode quebrar `api/internal/integration` sem saber. Hoje compilam, mas nada garante isso. | M |
| 11 | **Ambiente local ≠ CI** | O agente roda no Windows com go1.26.0 e o CI no Ubuntu com go1.25.3. Passar localmente não garante passar no CI, e vice-versa. | M |
| 12 | **Sem segurança automatizada** | Dependências e toolchain vulneráveis permanecem (28 + 2), e nada alerta quando a IA introduz algo novo nessa linha. | M |
| 13 | **Sem limite de cobertura nem cobertura por diff** | A IA pode adicionar código sem teste e o número cai em silêncio. Nada pede "teste para o que você mudou". | I |
| 14 | **Sem formatter web** | Cada sessão formata TS/TSX/CSS de um jeito, o que gera diffs barulhentos e torna a revisão humana, já rara, mais difícil. | I |
| 15 | **Feedback lento e opaco** | Um job serial sem anotações: o agente lê um log longo e tende a "consertar o sintoma" (ajustar o teste, relaxar a asserção) em vez da causa. Não há guarda contra afrouxar testes. | I |
| 16 | **Sem hooks locais** (lefthook, hooks do Claude Code) | O feedback só chega depois do push, e o agente não é corrigido no momento em que erra. | I |
| 17 | **Documentação extensa e duplicada** | `ARCHITECTURE.md` (25 KB), `DESIGN.md` (23 KB), `docs/*` e `CLAUDE.md` repetem regras em níveis diferentes. Em sessões longas o contexto se dilui e a regra errada pode prevalecer. | I |

---

## 5. Recomendações (por prioridade)

### P0: fazer o gate valer
- **Corrigir `make test-sql`** (`scripts/dev.ps1`: voltar a `Invoke-LocalSupabase @('test', 'db', '--local')`) e adicionar ao `test-helpers` uma asserção sobre os argumentos montados por cada tarefa, com o CLI mockado como já é feito com o Docker.
- **Proteger a `main`**: exigir o check **Check / Go e web sem banco**, PR obrigatório, branch atualizada e bloqueio de push direto (inclusive para admin).
- **Versionar as instruções do agente**: tirar `CLAUDE.md`/`AGENTS.md` do `.gitignore`, ou criar um `AGENTS.md` enxuto versionado com as regras rígidas e os comandos, e unificar o conteúdo entre os checkouts.
- **Ampliar o `make check`** com verificações baratas: `go vet -tags=integration ./...`, `go test -tags=integration -run '^$' ./...`, `sha256sum -c supabase/SHA256SUMS` e `node --check` em `web/tests/e2e/*.mjs`.

### P1: linters de verdade
- **Web (maior retorno)**: ESLint flat config com `typescript-eslint` (type-checked), `react-hooks`, `jsx-a11y`, `react/no-multi-comp`, `max-lines: 200` e `import/no-restricted-paths` (ou `dependency-cruiser`) para `ui/` e `finance/model/`. Prettier com `--check`. Começar com as regras relevantes da seção 2.4 como erro e o resto como aviso.
- **`tsconfig`**: ligar `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals` e `noUnusedParameters`, e corrigir os 6 casos.
- **Go**: `golangci-lint` com versão fixada (via `go tool` no `go.mod`) e `.golangci.yml` com `errcheck`, `staticcheck`, `gosec`, `bodyclose`, `sqlclosecheck`, `rowserrcheck`, `errorlint`, `errchkjson`, `gocritic` e `depguard`, este último codificando `httpapi` ↛ `db` e `finance` ↛ `net/http`/`database/sql` (a config da seção 6 já funciona). Corrigir os 42 achados de produção ou suprimi-los com justificativa.
- `actionlint`, `PSScriptAnalyzer` e `spectral lint contracts/openapi.yaml` no gate.

### P2: testes que pegam regressão
- **Job de integração** (Supabase CLI + Docker do runner) rodando `test-sql`, `integration` e depois as jornadas Playwright: ~2,5 min medidos. Começar como `workflow_dispatch`/noturno e promover a obrigatório quando estiver estável (o roteiro de portabilidade Linux está em `docs/ci-cd.md`).
- **Testes de hooks e componentes** com Vitest + Testing Library (`useTransactionEditor`, `mutation.ts`, `api.ts`, `useSession`).
- **Validação em runtime** das respostas na web (ex.: `zod`/`valibot` em `finance/api.ts` e `auth/client.ts`), eliminando os `any` implícitos.
- Cobertura com limite mínimo por pacote e cobertura de diff no PR.
- `FuzzXxx` em Go para o parsing de valores e datas, e `fast-check` na web para `normalizeTransaction`/`money`.
- `oasdiff breaking` entre a `main` e o PR para o OpenAPI.

### P3: segurança e manutenção
- `govulncheck` e `npm audit --audit-level=high` no gate; corrigir o `vite`.
- Atualizar o Go para o último patch suportado, alinhar dev e CI (diretiva `toolchain` no `go.mod`) e subir o `chi` para ≥ v5.3.0.
- Dependabot (gomod, npm, github-actions) com agrupamento.
- CodeQL (Go + JS/TS) e gitleaks.
- commitlint para Conventional Commits.

### P4: ergonomia para humanos e agentes
- Separar o workflow em jobs paralelos (`lint-go`, `lint-web`, `test-go`, `test-web`, `build`, `security`) com anotações no PR e relatório JUnit e de cobertura.
- Matriz `ubuntu` + `windows` ao menos para `format`, `test-helpers` e `test-web-unit`.
- Hooks locais (lefthook, ou hooks do Claude Code em `PostToolUse`/`Stop`) rodando `gofmt`, `eslint --fix` e um `make check` rápido, para o agente receber o erro na hora.
- Template de PR com checklist (testes adicionados? contrato alterado? migrations intocadas?) e `CODEOWNERS` para `contracts/`, `supabase/` e `.github/`.
- Revisão automatizada com quota garantida como etapa obrigatória para PRs de agentes.

---

## 6. Como reproduzir as medições

Ferramentas fixadas (instaladas fora do repositório):

```sh
go install honnef.co/go/tools/cmd/staticcheck@2025.1.1
go install golang.org/x/vuln/cmd/govulncheck@v1.1.4
go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.5.0
# ESLint numa pasta temporária, fora do repositório:
npm install eslint@9 typescript-eslint@8 eslint-plugin-react-hooks@5 eslint-plugin-jsx-a11y@6 eslint-plugin-react@7 typescript@5.7
```

Comandos (da raiz do clone):

```sh
go -C api test -cover ./...
go -C api test -shuffle=on -count=3 ./...
go -C api vet -tags=integration ./... && go -C api test -tags=integration -run '^$' ./...
(cd supabase && sha256sum -c SHA256SUMS)
(cd api && staticcheck -checks all -tags integration ./...)
(cd api && govulncheck ./...)
(cd api && golangci-lint run -c <golangci.yml> ./...)
(cd web && node <pasta-eslint>/node_modules/eslint/bin/eslint.js -c <eslint.config.mjs> src)
(cd web && npx tsc --noEmit --noUncheckedIndexedAccess --noImplicitReturns --noUnusedLocals --noUnusedParameters)
npm --prefix web audit
gh api repos/<owner>/<repo>/branches/main/protection
# Com Docker e a stack local:
make integration test-web test-web-stage2 test-web-stage2-pilot test-web-signup smoke
pwsh -NoProfile -Command '. ./scripts/local.ps1; $null = Get-LocalStack; Invoke-LocalSupabase @("test","db","--local")'
```

Configurações usadas:
- **golangci-lint** (`version: "2"`, `build-tags: [integration]`, `default: none`): errcheck, govet, staticcheck, ineffassign, unused, bodyclose, sqlclosecheck, rowserrcheck, errorlint, nilerr, nilnil, noctx, contextcheck, durationcheck, makezero, wastedassign, forcetypeassert, exhaustive, musttag, errchkjson, gosec, revive, gocritic, unparam, unconvert, usestdlibvars, perfsprint, prealloc, misspell, goconst, wrapcheck, gocyclo (15), gocognit (20), funlen (80/50), nestif e depguard (`httpapi` ↛ `internal/db`; `finance` ↛ `net/http`, `database/sql`, `lib/pq`).
- **ESLint** (flat config, executado de `web/` com `-c`): `typescript-eslint` `strictTypeChecked` com `parserOptions.project` em `web/tsconfig.json`, `jsx-a11y` recommended, `react-hooks` recommended, `react/no-multi-comp`, `react/jsx-key`, `max-lines: 200`, `complexity: 15`, `no-console`, `eqeqeq`.
