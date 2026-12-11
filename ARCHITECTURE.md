# Arquitetura do Ez-Finance — retrato da base

> Retrato do repositório em `na1tto/Main-Branch` (base `2872c1e`, dezembro de 2026). Para a implementação vigente da API, consulte o [índice detalhado de rotas, handlers, stores e testes](docs/arquitetura-api.md).

## 1. Visão geral

O Ez-Finance é uma aplicação web de finanças pessoais em **beta local**. A pessoa usuária registra receitas e despesas, edita ou exclui lançamentos e consulta saldo, totais e um gráfico por mês e categoria.

| Aspecto | Situação |
| --- | --- |
| Produto | Login por e-mail/senha, cadastro com confirmação por e-mail (somente local/Mailpit), CRUD de lançamentos, resumo mensal com filtro por categoria, gráfico semanal, telas "Cartões" e "Configurações" apenas ilustrativas. |
| Backend | Um binário Go 1.25 (`api/cmd/api`), Chi v5, `database/sql` + `lib/pq`, sem ORM. |
| Frontend | SPA React 19 + TypeScript 5.7 + Vite 6 + Tailwind CSS **4** (`@tailwindcss/vite`). |
| Auth e banco | Supabase local (CLI 2.120.0, projeto `ez-finance-go`): GoTrue para sessão, PostgreSQL 17 com RLS. |
| Ambiente | Somente local, Windows-first (PowerShell 7.2+, Docker Desktop via named pipe). Não há deploy; existe um [plano](docs/plano-de-deployment.md). |
| CI | GitHub Actions `Check`: `make check RACE=-race`, sem banco, sem segredos. |

Tamanho aproximado: ~1.600 linhas de Go de produção, ~2.800 de testes Go, ~1.800 de TS/TSX, ~2.300 de testes web e ~850 de PowerShell.

## 2. Mapa do repositório

```text
.
├── api/                         Módulo Go "ez-finance/api"
│   ├── cmd/api/                 main, config, wiring (+ testes de integração HTTP, tag "integration")
│   ├── internal/
│   │   ├── auth/                Verificador de sessão Bearer contra Supabase Auth
│   │   ├── db/                  Store PostgreSQL, identidade RLS, prontidão e registro de comprovantes
│   │   ├── env/                 Leitura de variáveis e fallback de DATABASE_URL em api/.env
│   │   ├── finance/             Tipos e regras de domínio (categorias, valores, datas, mês)
│   │   └── httpapi/             Rotas Chi, decodificação, sessão, respostas e mapeamento de erros
│   ├── testdata/                Runners PowerShell de integração/cadastro (não são dados de teste)
│   └── start-local.ps1          Launcher da API com login PostgreSQL efêmero
├── web/
│   ├── src/                     SPA (estrutura plana + subpasta editor/)
│   └── tests/                   Teste unitário Node, runners e jornadas Playwright
├── supabase/                    config.toml, 2 migrations, 2 testes pgTAP, template de e-mail, SHA256SUMS
├── contracts/openapi.yaml       Contrato HTTP público (mantido à mão)
├── scripts/                     dev.ps1 (dispatcher), local.ps1 (guardas), test-helpers.ps1, smoke HTTP
├── docs/                        Guias vigentes e relatórios históricos (whitelist no .gitignore)
├── Makefile                     Entrada única; quase todos os alvos delegam a scripts/dev.ps1
├── DESIGN.md                    Sistema visual "Verde editorial" (tokens, movimento, estados)
└── package.json                 Fixa apenas o Supabase CLI 2.120.0
```

## 3. Arquitetura de execução

```mermaid
flowchart LR
  B[Navegador<br/>SPA React] -- "/v1/* (Bearer)" --> V[Vite dev server<br/>127.0.0.1:5173<br/>proxy /v1]
  V --> A[API Go<br/>127.0.0.1:8080]
  B -- "login, refresh, signup, verifyOtp" --> S[Supabase Auth<br/>127.0.0.1:55321]
  A -- "GET /auth/v1/user" --> S
  A -- "login dedicado NOINHERIT<br/>SET LOCAL ROLE authenticated" --> P[(PostgreSQL 17<br/>127.0.0.1:55322<br/>RLS)]
```

- O navegador fala **direto** com o Supabase Auth (supabase-js) e envia o `access_token` à API Go.
- A API **não confia em claims do JWT**: para cada requisição financeira chama `GET /auth/v1/user` e usa o `id` retornado como sujeito.
- A API se conecta ao PostgreSQL com um login dedicado sem privilégios próprios; em cada transação assume `authenticated` e injeta `request.jwt.claims` locais, de modo que **as políticas RLS** do banco aplicam a titularidade.
- Em produção, o plano prevê servir `web/dist` e `/v1` na mesma origem (Cloud Run); hoje o proxy é o Vite.

## 4. API Go

### 4.1 Camadas e dependências entre pacotes

```mermaid
flowchart TD
  main[cmd/api<br/>main · config · wiring] --> httpapi
  main --> db
  main --> auth
  main --> env
  httpapi --> finance
  httpapi --> auth
  db --> finance
```

| Pacote | Responsabilidade | Não faz |
| --- | --- | --- |
| `cmd/api` | Lê configuração, abre o pool, cria `auth.Verifier` e `db.Store`, injeta métodos concretos em `httpapi.Dependencies`, sobe/derruba o `http.Server`. | Regra de negócio. |
| `httpapi` | Rotas, exigência de sessão, parse estrito de JSON/query/cabeçalhos, deadline por operação, mapeamento erro→status. | Não importa `db`; só recebe funções. |
| `finance` | Tipos (`Transaction`, `TransactionFields`, `Month*`, `Operation*`), normalização e validação puras, erros sentinela. | Nada de HTTP ou SQL. |
| `db` | SQL, transações `READ COMMITTED`, identidade RLS, prontidão, classificação de falhas, **e** o registro em memória de comprovantes PUT/DELETE. | — |
| `auth` | Valida o formato `Bearer <jwt>` e consulta o Supabase Auth sem seguir redirects. Um `*Verifier` nil equivale a "Auth não configurado" (503). | — |
| `env` | `GetString` com fallback e leitura literal de uma chave de um arquivo `.env`. | Não altera o ambiente do processo. |

A injeção é feita por **campos-função** em `httpapi.Dependencies` (não por interfaces). Isso permite que cada teste de handler forneça só as funções que usa.

### 4.2 Rotas

Todas sob `/v1`, montadas em [`httpapi/routes.go`](api/internal/httpapi/routes.go). Respostas sempre JSON com `Cache-Control: no-store`; cada requisição recebe `X-Request-ID` e uma linha de log estruturado.

| Método e caminho | Handler | Operação injetada | Sessão |
| --- | --- | --- | --- |
| `GET /health` | `healthCheckHandler` | — | Não |
| `GET /ready` | `readinessCheckHandler` | `ProbeDatabase` → `Store.CheckReadiness` | Não |
| `POST /expenses` | `createExpenseHandler` (`expenses.go`) | `CreateExpense` | Sim |
| `POST /incomes` | `createIncomeHandler` (`incomes.go`) | `CreateIncome` | Sim |
| `GET /transactions/{id}` | `getTransactionHandler` | `GetTransaction` ou, com `X-Operation-Id`, `GetOperationReceipt` | Sim |
| `PUT /transactions/{id}` | `replaceTransactionHandler` | `ReplaceTransaction` | Sim |
| `DELETE /transactions/{id}` | `deleteTransactionHandler` | `DeleteTransaction` | Sim |
| `GET /monthly?month=YYYY-MM[&categoryId=]` | `getMonthHandler` | `GetMonth` | Sim |

### 4.3 Fluxo de uma requisição autenticada

```mermaid
sequenceDiagram
  participant C as Cliente
  participant H as httpapi
  participant AU as auth.Verifier
  participant F as finance
  participant S as db.Store
  participant PG as PostgreSQL
  C->>H: POST /v1/expenses (Bearer, JSON)
  H->>AU: Verify(ctx, Authorization[])
  AU-->>H: sujeito (UUID) | ErrInvalidSession→401 | ErrUnavailable→503
  H->>F: decodeRequiredFields + NormalizeID + NormalizeTransactionFields
  F-->>H: Transaction normalizada | inválida→400
  H->>S: CreateExpense(ctx 5s, sujeito, tx)
  S->>PG: BEGIN#59; SET LOCAL ROLE authenticated#59; set_config(claims)
  S->>PG: checkTransactionRole (papel, NOINHERIT, RLS, grants)
  S->>PG: INSERT … ON CONFLICT (id) DO NOTHING RETURNING …
  alt conflito
    S->>PG: SELECT … WHERE id=$1 AND user_id=auth.uid()
  end
  S-->>H: (tx, created) | ErrCreateConflict→409 | erro→503
  H-->>C: 201 criado | 200 replay
```

Ordem garantida: **sessão antes de qualquer interpretação de entrada** (testado em `TestTransactionRoutesRequireSessionBeforeInput`).

### 4.4 Regras de entrada

- Corpo limitado a 1 MiB; JSON precisa ser UTF-8 válido, com **exatamente** os campos esperados, sem duplicatas, sem diferença de caixa e sem conteúdo após o objeto (`request.go`).
- `POST /expenses` **proíbe** `kind` no corpo (é implícito); `POST /incomes` **exige** `kind: "income"`. Os dois caminhos usam decodificadores diferentes (`decodeExpense` × `decodeTransactionFields`).
- UUID canônico com hífens, normalizado para minúsculas.
- Valor em centavos inteiros de 1 a 99.999.999; descrição aparada com o mesmo conjunto de espaços do `String.prototype.trim` do ECMAScript (e do trigger SQL); data civil `YYYY-MM-DD` entre 0001 e hoje em `America/Sao_Paulo`; categoria compatível com o tipo.
- `/monthly`: `month` obrigatório e único (0001-01 a 9999-12), `categoryId` opcional e único; parâmetros desconhecidos são ignorados.

### 4.5 Identidade, RLS e idempotência

| Mecanismo | Onde | Comportamento |
| --- | --- | --- |
| Identidade básica | [`db/identity.go`](api/internal/db/identity.go) `WithIdentity` | Transação `READ COMMITTED`, `SET LOCAL ROLE authenticated`, claims locais com o sujeito; commit ou rollback. Exportada (usada também pelos testes de integração). Usada por `GetMonth`. |
| Identidade estrita | `db/identity_strict.go`, `withTransactionIdentity` (hoje em [`db/identity_verified.go`](api/internal/db/identity_verified.go)) | Igual, mais uma consulta que prova: papel efetivo `authenticated`, `auth.uid()` correto, login `NOINHERIT` sem superpoderes, membro só de `authenticated`, RLS ativa e sem grants diretos. Usada por criação, leitura individual, PUT, DELETE e prontidão. |
| Replay de criação | `db/transactions.go` `insertOrResumeTransaction` | Mesmo UUID e mesmos campos normalizados → `200`; divergente ou UUID de outra conta → mesmo `409`. |
| Comprovantes PUT/DELETE | `db/receipts.go` (hoje em [`receipts/registry.go`](api/internal/receipts/registry.go)) | `X-Operation-Id` obrigatório. Reserva por (sujeito, operação) **antes** do I/O; publica comprovante só após commit confirmado. Até 4.096 entradas, TTL de 10 min, **somente em memória do processo**. `GET /transactions/{id}` com o cabeçalho consulta o comprovante sem tocar no banco. |
| Prontidão | `db/readiness.go` | Executa a identidade estrita com um sujeito sintético; `FailureReason` converte erros em rótulos fixos e seguros para log. |

Ausência e titularidade alheia retornam o **mesmo `404`**; o cliente nunca distingue os casos.

### 4.6 Mapeamento de erros

| Origem | Status | Corpo |
| --- | --- | --- |
| Sessão ausente, malformada, duplicada ou recusada | 401 + `WWW-Authenticate: Bearer` | `{"code":"invalid_session"}` |
| Auth indisponível ou não configurado | 503 | `{"code":"unavailable"}` |
| Entrada inválida | 400 | `{"code":"invalid_input"}` |
| `ErrTransactionNotFound` | 404 | `{"code":"not_found"}` |
| `ErrCreateConflict`, `ErrOperationConflict` | 409 | `{"code":"conflict"}` |
| Qualquer outro erro (banco, timeout, capacidade de comprovantes) | 503 | `{"code":"unavailable"}` |

O mapeamento está em `writeTransactionError` (`transactions.go`), exceto em `createExpenseHandler`, que repete um `switch` próprio equivalente.

### 4.7 Configuração e tempos

| Variável | Padrão | Lida em |
| --- | --- | --- |
| `DATABASE_URL` | — (fallback: `api/.env`, somente esta chave) | `cmd/api/config.go` |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Ausentes ⇒ modo degradado (rotas financeiras 503) | `cmd/api/config.go` |
| `API_ADDR` | `127.0.0.1:8080`; sem ele, `0.0.0.0:$PORT` se `PORT` existir | `cmd/api/config.go` |
| `WEB_DIR` | Ausente ⇒ só `/v1` (a web roda no Vite) | `cmd/api/config.go`, `server/web.go` |
| `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME` | `5`, `2`, `5m` | `cmd/api/config.go` |

| Tempo | Valor | Onde |
| --- | --- | --- |
| Verificação de sessão | 2 s | `cmd/api/config.go` |
| ReadHeader / Write / Idle / Shutdown | 5 s / 10 s / 60 s / 5 s | `cmd/api/main.go` |
| Operação financeira | 5 s | `httpapi/request.go` |
| Prontidão | 2 s | `db/readiness.go` |
| Comprovante | TTL 10 min | `db/receipts.go` |

Erros de configuração citam **o nome** da variável, nunca o valor (`TestRunNamesInvalidConfigWithoutValues`).

## 5. Banco de dados (Supabase)

- **Migrations** (adotadas byte a byte de um projeto Expo anterior; hashes em `supabase/SHA256SUMS`, `.gitattributes` impede conversão de fim de linha):
  - `20261007000100_financial_foundation.sql`: tabelas `categories` (catálogo fixo de 10 categorias) e `transactions`; FK composta `(category_id, kind)`; trigger `validate_financial_transaction` (data futura proibida em São Paulo, identidade imutável, trim da descrição); RLS nas duas tabelas; grants por coluna; cinco políticas por titular.
  - `20261008000100_transaction_intent_id.sql`: `GRANT INSERT (id)` para permitir o UUID de intenção vindo do cliente.
- **Testes pgTAP**: `001_financial_foundation.test.sql` e `004_transaction_intent.test.sql`, com fixtures em transação revertida (`make test-sql`).
- **Configuração**: `config.toml` com portas 55320–55329, seed desabilitado, signup e confirmação por e-mail ligados, senha mínima de 8 com classes mistas, OAuth Google desligado, template de confirmação em `supabase/templates/confirmation.html`.

## 6. Frontend web

### 6.1 Inicialização e roteamento

Não há biblioteca de roteamento. O caminho e a query são lidos diretamente:

| URL | Quem decide | Resultado |
| --- | --- | --- |
| `/diagnostico` | `main.tsx` | Página `Diagnostics` (inline em `main.tsx`), sem carregar o app. |
| `/auth/callback` | `App.tsx` **e** `AuthScreen.tsx` | `CallbackScreen` (confirmação de e-mail via `verifyOtp`). |
| `/?acesso=cadastro` | `AuthScreen.tsx` | Formulário de cadastro. |
| `/?area=cartoes\|analises\|lancamentos\|configuracoes` | `FinanceScreen.tsx` | Área da tela financeira; sem `area` ⇒ Carteira. Usa `history.replaceState`. |

`main.tsx` importa `App` dinamicamente; `App.tsx` importa `stage.css` (tokens). A página de diagnóstico, portanto, não usa os tokens e tem cores fixas.

### 6.2 Módulos

| Arquivo | Responsabilidade atual |
| --- | --- |
| `main.tsx` | Bootstrap, roteamento de `/diagnostico` e componente `Diagnostics`. |
| `App.tsx` | Escolhe entre callback, tela financeira, verificação de sessão e entrada. |
| `session.ts` | Valida configuração (allowlist de URL local, rejeita chave `sb_secret_`/não-anon), cria dois clientes Supabase (persistente e de cadastro) e o hook `useSession` (identidade com `epoch` + `AbortController`, verificação via `getUser`, `signIn`, `signUp`, `verify`, `signOut`, `expire`). |
| `AuthScreen.tsx` | `AuthFrame`, `AccessScreen` (entrada/cadastro) e `CallbackScreen`. |
| `api.ts` | Cliente HTTP da API: `getMonthly`, `createTransaction`, `getTransaction`, `mutateTransaction`, `verifyOperation`, `ApiError`; valida o formato de cada resposta. |
| `finance.ts` | Categorias, tipos de domínio, normalização de rascunho, parse/format de valores e datas, `moveMonth`. Inclui `normalizeExpense`/`ExpenseInput`, hoje usados só pelos testes. |
| `use-monthly.ts` | Hook `useMonthly`: recorte (mês, categoria, revisão), resultado atual e último confirmado, avisos pós-gravação. |
| `FinanceScreen.tsx` | Orquestra a área logada: área na URL, toast, foco após salvar, navegação Análises↔Lançamentos, **animação de contagem do saldo** e realces. |
| `FinanceShell.tsx` | Layout, navegação lateral/diálogo móvel, cabeçalho e **`FinanceIcon`** (usado por outros módulos). |
| `MonthlySummary.tsx` | Filtros, faixa de recorte, saldo, métricas, explicação, leitura por categoria, extrato e linha de lançamento (≈230 linhas longas, ~18 KB). |
| `FinanceOverview.tsx` | Na prática contém `MonthlyChart` e `CardsWorkspace` (o nome não reflete o conteúdo). |
| `finance-style.tsx` | Strings de classes Tailwind compartilhadas e os componentes `Brand` e `ReceiptArt`. |
| `editor/useTransactionEditor.ts` | Máquina de estados do editor (criar/carregar/editar/erro), operações pendentes, verificação por comprovante, confirmação e foco. |
| `editor/TransactionEditor.tsx`, `editor/ConfirmDialog.tsx` | Diálogo do formulário (máscara de valor, trap de Tab) e diálogo de confirmação. |
| `style.css` / `stage.css` | Entrada do Tailwind + `body`; tokens de cor, fontes, estados do saldo e animações sob `.stage`. |

### 6.3 Estado e consistência

- **Sessão**: uma identidade só é exposta depois de `getUser` confirmar o token. Troca de usuário aborta o `lifetime` anterior e incrementa o `epoch` (que é a `key` de `FinanceScreen`, forçando remontagem).
- **Leituras**: `useMonthly` cancela leituras superadas; em falha, mostra o último recorte confirmado rotulado como "dados anteriores".
- **Escritas**: criação gera o UUID no cliente (`crypto.randomUUID`) e o reaproveita em tentativas; PUT/DELETE geram `operationId` e, se o resultado for incerto, o editor bloqueia e oferece "Verificar operação" em vez de repetir.
- **Validação duplicada de propósito**: categorias, limites de valor, data máxima e trim existem no web, no Go e no SQL (e no OpenAPI).

### 6.4 Estilo e acessibilidade

Tailwind 4 com variáveis CSS (`bg-(--paper)`), tokens descritos em [DESIGN.md](DESIGN.md) e definidos em `stage.css`; contraste validado por `web/tests/visual-contrast.mjs` (`npm run test:contrast`). Há regras explícitas de foco, `prefers-reduced-motion`, alvos de 44 px e ausência de rolagem horizontal até 320 px / zoom 200%, verificadas nas jornadas Playwright.

## 7. Contrato HTTP

[`contracts/openapi.yaml`](contracts/openapi.yaml) (OpenAPI 3.0.3) documenta as oito operações, exemplos e códigos de erro. É mantido manualmente: não há geração de código nem teste automático que compare o arquivo às rotas. A conformidade é garantida por testes de contrato escritos à mão em `httpapi/*_test.go`, que comparam corpos byte a byte.

## 8. Ferramentas de desenvolvimento

```mermaid
flowchart LR
  M[Makefile] -->|maioria dos alvos| D[scripts/dev.ps1]
  M -->|check, test, build, setup| G[go / npm / node]
  D --> L[scripts/local.ps1<br/>guardas e primitivas]
  D --> SA[start-local.ps1 no módulo Go]
  D --> IT[integration.ps1 e http-fixtures.ps1<br/>em testdata do módulo Go]
  D --> W[web/tests/stage1-local.ps1 → .mjs]
  D --> CLI[node_modules/supabase 2.120.0]
```

- `scripts/local.ps1` concentra as **guardas de segurança**: só aceita Docker Desktop por named pipe, sem `DOCKER_HOST`; confere `project_id` e portas no `config.toml`; fixa o contêiner pelo ID imutável; extrai chaves do `supabase status` sem imprimi-las; gera verificadores SCRAM localmente.
- Logins PostgreSQL efêmeros (`ez_api_local_*`, `ez_rls_probe`, `ez_expenses_probe`, `ez_web_*`, `ez_signup_probe`) são criados com marcador em `COMMENT ON ROLE` e removidos só se o marcador confere.
- Alguns alvos fazem ida e volta: `make check` → Make, mas `dev.ps1 check` → `make check`; `db-*` e `supabase-*` são aliases; `doctor` = `tools`.

## 9. Testes

| Nível | Local | Como roda | Na CI |
| --- | --- | --- | --- |
| Unitários Go (domínio, auth, comprovantes, config, composição) | `api/**/*_test.go` | `make test-api` (`go test` + `go vet`) | Sim, com `-race` |
| Contrato HTTP com operações falsas | `api/internal/httpapi/*_test.go` | idem | Sim |
| Integração Go com Supabase real (tag `integration`) | `api/cmd/api/*_integration_test.go`, `internal/db`, `internal/auth` | `make integration` / `test-rls` / `test-expenses` / `test-monthly` / `test-transactions` | Não |
| Cadastro com Mailpit em stack descartável | `api/cmd/api/signup_integration_test.go` + `web/tests/signup-real-browser.mjs` | `signup.ps1` em `testdata` do módulo Go (execução direta com PowerShell) | Não |
| SQL/RLS | `supabase/tests/*.sql` | `make test-sql` | Não |
| Unitário web | `web/tests/unit/**/*.test.ts(x)` (Vitest) | `make test-web-unit` | Sim |
| Jornadas de navegador | `web/tests/stage1-*.mjs`, `stage2-browser.mjs`, `piloto-browser.mjs` | `make test-web`, `test-web-stage2`, `test-web-stage2-pilot` | Não |
| Smoke HTTP | `scripts/smoke-http.mjs` (+ teste com servidor falso) | `make smoke` / `make test-helpers` | Só o teste falso |
| Helpers PowerShell | `scripts/test-helpers.ps1` | `make test-helpers` | Sim |
| Contraste | `web/tests/visual-contrast.mjs` | `npm --prefix web run test:contrast` | Não |
| Runners sem alvo | `web/tests/signup-browser.mjs`, `signup-zoom-browser.mjs` | Execução manual com `node` | Não |

Os testes de integração reutilizam nomes legados (`expenseProbe*`, `EZ_EXPENSE_*`, papel `ez_expenses_probe`) inclusive para receita, mês e CRUD; os nomes são mantidos para que `-CleanupRun <id>` ainda limpe execuções interrompidas antigas.

## 10. CI/CD e implantação

- Workflow [`check.yml`](.github/workflows/check.yml): Ubuntu 24.04, Actions fixadas por SHA, `contents: read`, `npm ci --prefix web` e `make check RACE=-race`. Não executa SQL, integração nem navegador (os runners exigem Docker Desktop do Windows).
- Imagem: o [`Dockerfile`](Dockerfile) gera um container distroless, não root, com a API e o bundle web; `server.WithWeb` serve a SPA na mesma origem (`/v1` sempre vai ao Chi). O job `container` do Check constrói a imagem e roda `scripts/smoke-container.mjs`.
- Deploy: workflow [`deploy.yml`](.github/workflows/deploy.yml) para Cloud Run e Supabase na mesma costa em cada ambiente (staging: `us-west1` + `us-west-2`; produção: `us-east4` + `us-east-1`), staging e produção com aprovação; ver [CI/CD](docs/ci-cd.md#deploy). A web aceita o Auth hospedado só pelas URLs de `hostedAuthUrls`. Comprovantes em memória não sobrevivem a reinício nem a múltiplas réplicas (`--max-instances 1`).

## 11. Segurança (resumo)

- Sessão validada no servidor de Auth a cada requisição; sem confiança em claims locais do JWT.
- Login de aplicação sem privilégios diretos; titularidade imposta por RLS e verificada na prontidão e nas mutações.
- Chaves `service_role`/`sb_secret_` recusadas pela API e pelo navegador; chave administrativa só nos processos de fixture.
- Logs com rótulos fixos (`FailureReason`), sem corpo, token ou DSN.
- `npm audit` registra alertas abertos em dependências web (documentado em `docs/ci-cd.md`).

## 12. Inconsistências e dívidas observadas

Observações registradas na base da refatoração.

**Documentação**
1. O README diz Tailwind 3.4 (o projeto usa 4.3) e lista "não há cadastro… ou gráficos", mas ambos existem.
2. `docs/plano-de-deployment.md` aponta para `arquitetura-api.md#onde-começar`, âncora inexistente.
3. Documentos vigentes e históricos (fundação, prova) convivem em `docs/` sem distinção.

**API Go**
4. Criação dividida de forma assimétrica: `db/expenses.go` só tem `CreateExpense`, enquanto `CreateIncome` e `createTransaction` estão em `db/transactions.go`; no `httpapi`, despesa e receita têm decodificadores e tratamento de erro diferentes.
5. O pacote `db` mistura persistência SQL com o registro de comprovantes em memória; os tipos `Operation`, `OperationReceipt` e `ErrOperationConflict` estão em `finance`, embora sejam um mecanismo de idempotência HTTP.
6. `finance.MonthItem` duplica `finance.Transaction` campo a campo; `month.go` usa literais `"income"`/`"expense"` em vez das constantes; `ValidExpenseCategory` é exportada e `validIncomeCategory` não.
7. `db.New` abre um `*sql.DB` e `db.NewStore` cria o Store: nomes pouco distintos.
8. A composição (`apiRoutes`, `readinessProbe`) está no pacote `main`, o que obriga os testes de integração HTTP a viverem em `cmd/api`.
9. Os runners PowerShell ficavam em `testdata/` no módulo Go, com `start-local.ps1` na raiz do módulo. As entradas atuais estão no [guia de desenvolvimento](docs/desenvolvimento.md#comandos).
10. Helpers de teste com prefixo `expenseProbe` são usados por todos os domínios.

**Web**
11. Convenções de nome misturadas: `use-monthly.ts` × `editor/useTransactionEditor.ts`; `finance-style.tsx` × `FinanceShell.tsx`; arquivos em português e inglês nos testes (`piloto-browser` × `signup-browser`).
12. `FinanceOverview.tsx` contém gráfico e cartões; `FinanceIcon` mora no Shell e é importado pelo resumo e pelo gráfico; `finance-style.tsx` mistura constantes e componentes.
13. `MonthlySummary.tsx` (~18 KB, cinco componentes) e `FinanceScreen.tsx` (≈250 linhas, com animação imperativa do saldo) acumulam muitas responsabilidades.
14. Detecção de rota repetida em `main.tsx`, `App.tsx` e `AuthScreen.tsx`.
15. `session.ts` mistura validação de configuração, criação de clientes e o hook.
16. `normalizeExpense`/`ExpenseInput`/`emptyDraft` sobrevivem só para testes e para derivar tipos.
17. `stage.css` (nome herdado das "etapas") é o tema; `style.css` define cores de `body` fora dos tokens; `Diagnostics` usa hex fixos.

**Testes e scripts**
18. `web/tests/` mistura teste unitário, orquestradores PowerShell/Node e jornadas; nomes `stage1`/`stage2` descrevem fases de projeto, não o que é testado.
19. `signup-browser.mjs` e `signup-zoom-browser.mjs` não são chamados por nenhum alvo.
20. `dev.ps1` chama `make` em `setup`/`check`/`test`/`build`, e se reinvoca para aliases; portas e nome de projeto aparecem fixos em vários scripts além de `local.ps1` (por exemplo, Studio 55323 em `dev.ps1` e 55322 em `integration.ps1`).
21. `scripts/test-helpers.ps1` mantém uma lista manual dos `.ps1` que valida.
22. Regras replicadas (categorias, limites, fuso) em SQL, Go, TS e OpenAPI sem um teste que detecte divergência.
