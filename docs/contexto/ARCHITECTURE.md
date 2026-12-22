# Arquitetura do Ez-Finance

Visão geral do sistema. O detalhe da API (rotas, handlers, stores e testes de cada endpoint) está em [arquitetura-api.md](../arquitetura-api.md); o gate e o deploy, em [CI.md](CI.md); o sistema visual, em [DESIGN.md](DESIGN.md).

## 1. Visão geral

O Ez-Finance é uma aplicação web de finanças pessoais. A pessoa usuária registra receitas e despesas, edita ou exclui lançamentos e consulta saldo, totais, gráfico e leitura por categoria de cada mês.

| Aspecto | Implementação |
| --- | --- |
| Produto | Login por e-mail e senha; cadastro com confirmação por e-mail (aberto no Supabase local; fechado, por convite, no hospedado); CRUD de lançamentos; importação de extrato OFX com prévia antes de gravar (seção 6); resumo mensal com filtro por categoria; gráfico por faixa de dias; telas "Cartões" e "Configurações" apenas ilustrativas. |
| Backend | Um binário Go 1.26 (`api/cmd/api`), Chi v5, `database/sql` + `lib/pq`, sem ORM. |
| Frontend | SPA React 19 + TypeScript 5.7 + Vite 8 + Tailwind CSS 4; respostas validadas com `valibot`. |
| Auth e banco | Supabase: GoTrue para sessão e PostgreSQL 17 com RLS. Local pelo CLI 2.120.0 (projeto `ez-finance-go`). |
| Execução | Local: Vite, API e Supabase em portas de `scripts/local.ps1`. Publicado: um container no Cloud Run (staging e produção) servindo a SPA e `/v1` na mesma origem, com Supabase hospedado. |

## 2. Mapa do repositório

```text
.
├── api/                         Módulo Go "ez-finance/api"
│   ├── cmd/api/                 Bootstrap: main.go e config.go
│   └── internal/
│       ├── server/              Composição: Routes, Dependencies, ReadinessProbe, WithWeb (SPA)
│       ├── httpapi/             Handlers, decodificação, sessão, respostas e erros; um arquivo por recurso
│       ├── finance/             Tipos e regras de domínio (categorias, valores, datas, mês)
│       ├── db/                  SQL, pool, transações, identidade RLS e prontidão
│       ├── auth/                Verificador de sessão Bearer contra o Supabase Auth
│       ├── receipts/            Registro em memória dos comprovantes de PUT/DELETE
│       ├── env/                 Variáveis de ambiente e leitura de api/.env
│       └── integration/         Testes HTTP + Supabase local (tag "integration")
├── web/
│   ├── src/                     SPA (ver seção 6)
│   └── tests/                   unit/ (Vitest), e2e/ (Playwright), runners/
├── supabase/                    config.toml, migrations, testes pgTAP, template de e-mail, SHA256SUMS
├── contracts/openapi.yaml       Contrato HTTP público (mantido à mão)
├── scripts/                     dev.ps1 (tarefas), local.ps1 (portas e guardas), integração, smokes, checagens
├── docs/                        Guias; contexto/ reúne arquitetura, CI e design
├── Dockerfile                   Imagem de deploy (API + bundle web, distroless, não root)
└── Makefile                     Entrada única; a maioria dos alvos delega a scripts/dev.ps1
```

## 3. Execução

```mermaid
flowchart LR
  B[Navegador<br/>SPA React] -- "/v1/* (Bearer)" --> O[Mesma origem<br/>Vite em dev · server.WithWeb no container]
  O --> A[API Go]
  B -- "login, refresh, signup, verifyOtp" --> S[Supabase Auth]
  A -- "GET /auth/v1/user" --> S
  A -- "login dedicado NOINHERIT<br/>SET LOCAL ROLE authenticated" --> P[(PostgreSQL 17<br/>RLS)]
```

- O navegador fala direto com o Supabase Auth (supabase-js) e envia o `access_token` à API.
- A API não confia em claims do JWT: a cada requisição financeira chama `GET /auth/v1/user` e usa o `id` retornado como sujeito.
- A API se conecta ao PostgreSQL com um login dedicado sem privilégios próprios. Em cada transação assume `authenticated` e instala claims locais com o sujeito, de modo que as políticas RLS impõem a titularidade.
- Em desenvolvimento, o Vite encaminha `/v1` à API. No container, `WEB_DIR` liga `server.WithWeb`: `/v1` sempre vai ao Chi, e as navegações recebem o `index.html`.

## 4. API Go

```mermaid
flowchart TD
  main[cmd/api] --> server
  server --> httpapi
  server --> db
  server --> auth
  main --> env
  httpapi --> finance
  db --> finance
  db --> receipts
```

| Pacote | Responsabilidade | Não faz |
| --- | --- | --- |
| `cmd/api` | Lê a configuração, abre o pool, cria `auth.Verifier` e `db.Store`, sobe e derruba o `http.Server`. | Regra de negócio. |
| `server` | Injeta os métodos concretos em `httpapi.Dependencies` e monta a SPA. | — |
| `httpapi` | Rotas, limite de requisições (token bucket em memória), exigência de sessão, parse estrito de JSON, query e cabeçalhos, prazo por operação, mapeamento de erro para status. | Não importa `db`; só recebe funções. |
| `finance` | Tipos, normalização e validação puras, erros sentinela. | HTTP ou SQL. |
| `db` | SQL em `READ COMMITTED`, identidade RLS, prontidão e classificação de falhas. | — |
| `auth` | Valida `Bearer <jwt>` e consulta o Supabase Auth, sem seguir redirects. | — |
| `receipts` | Reserva por sujeito e operação antes de PUT/DELETE; publica o comprovante só após commit. Até 4.096 entradas, 10 min, só em memória. | Persistência. |

A injeção é por campos-função em `httpapi.Dependencies`, não por interfaces: cada teste de handler fornece só as funções que usa. A ordem é sempre sessão antes de qualquer interpretação da entrada.

**Limite de requisições.** As seis operações financeiras passam por três token buckets em memória (`httpapi/ratelimit.go`), nesta ordem: por IP do cliente antes de consultar o Auth; sessão; por titular (UUID em minúsculas), num bucket de leitura (`GET`) ou de escrita (`POST`, `PUT`, `DELETE`), antes de ler corpo, query ou banco. `/v1/health`, `/v1/ready` e a SPA não são limitados. Cada limitador guarda até 4.096 chaves; com a tabela cheia, descarta só buckets já recarregados e, se nenhum puder sair, recusa a chave nova com 429 (fail-closed) e registra `capacity_exhausted` com o rótulo da camada, sem IP, titular ou token. O IP vem de `RemoteAddr`; com `TRUSTED_PROXY_HOPS=N`, da N-ésima entrada de `X-Forwarded-For` a partir da direita (as da esquerda são do cliente e podem ser forjadas), com fallback para `RemoteAddr`. Como os comprovantes, os buckets valem por processo.

**Rotas** (todas sob `/v1`, com `Cache-Control: no-store` e `X-Request-ID`): `GET /health`, `GET /ready`, `POST /expenses`, `POST /incomes`, `GET|PUT|DELETE /transactions/{id}` e `GET /monthly?month=YYYY-MM[&categoryId=]`.

**Regras de entrada.** Corpo até 1 MiB, JSON UTF-8 com exatamente os campos esperados, sem duplicatas nem conteúdo após o objeto. UUID canônico, normalizado para minúsculas. Valor em centavos inteiros de 1 a 99.999.999. Descrição aparada como o `trim` do ECMAScript (e do trigger SQL). Data `YYYY-MM-DD` entre 0001 e hoje em `America/Sao_Paulo`. Categoria compatível com o tipo. Essas regras existem de propósito na web, no Go, no SQL e no OpenAPI.

**Idempotência.** A criação usa o UUID gerado no cliente: mesmo UUID e mesmos campos retornam `200`; divergente ou de outra conta, `409`. PUT e DELETE exigem `X-Operation-Id`, e `GET /transactions/{id}` com esse cabeçalho consulta o comprovante sem tocar no banco. Ausência e titularidade alheia retornam o mesmo `404`.

| Origem do erro | Status | Corpo |
| --- | --- | --- |
| Sessão ausente, malformada, duplicada ou recusada | 401 + `WWW-Authenticate: Bearer` | `{"code":"invalid_session"}` |
| Auth indisponível ou não configurado | 503 | `{"code":"unavailable"}` |
| Entrada inválida | 400 | `{"code":"invalid_input"}` |
| Lançamento inexistente ou de outra conta | 404 | `{"code":"not_found"}` |
| Conflito de criação ou de operação | 409 | `{"code":"conflict"}` |
| Limite por IP ou por titular excedido, ou limitador sem espaço | 429 + `Retry-After: <segundos ≥ 1>` | `{"code":"rate_limited"}` |
| Banco, timeout ou capacidade de comprovantes | 503 | `{"code":"unavailable"}` |

| Configuração | Padrão |
| --- | --- |
| `DATABASE_URL` | Sem padrão; fallback para a mesma chave em `api/.env` |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Ausentes: rotas financeiras respondem 503 |
| `API_ADDR` | `127.0.0.1:8080`; sem ele, `0.0.0.0:$PORT` se `PORT` existir |
| `WEB_DIR` | Ausente: só `/v1` |
| `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME` | `5`, `2`, `5m` |
| `TRUSTED_PROXY_HOPS` | `0` (usa `RemoteAddr`); `1` no Cloud Run |
| `RATE_LIMIT_IP_PER_MIN`, `RATE_LIMIT_IP_BURST` | `300`, `100` |
| `RATE_LIMIT_READ_PER_MIN`, `RATE_LIMIT_READ_BURST` | `120`, `30` |
| `RATE_LIMIT_WRITE_PER_MIN`, `RATE_LIMIT_WRITE_BURST` | `120`, `100` |

Tempos: verificação de sessão 2 s; operação financeira 5 s; prontidão 2 s; servidor com ReadHeader 5 s, Write 10 s, Idle 60 s e Shutdown 5 s. Erros de configuração citam o nome da variável, nunca o valor.

## 5. Banco de dados

- **Migrations** (hashes em `supabase/SHA256SUMS`; o `.gitattributes` impede conversão de fim de linha):
  - `20261007000100_financial_foundation.sql`: tabelas `categories` (catálogo fixo de 10 categorias) e `transactions`; FK composta `(category_id, kind)`; trigger `validate_financial_transaction` (data futura proibida em São Paulo, identidade imutável, trim da descrição); RLS nas duas tabelas; grants por coluna; políticas por titular.
  - `20261008000100_transaction_intent_id.sql`: `GRANT INSERT (id)`, para aceitar o UUID de intenção vindo do cliente.
- **Testes pgTAP:** `001_financial_foundation.test.sql` e `004_transaction_intent.test.sql`, com fixtures em transação revertida (`make test-sql`).
- **Configuração local:** portas 55320–55329, seed desabilitado, cadastro e confirmação por e-mail ligados (Mailpit), senha mínima de 8 com classes mistas, template em `supabase/templates/confirmation.html`.

## 6. Frontend web

| Pasta | Responsabilidade |
| --- | --- |
| `src/` (raiz) | `main.tsx` (bootstrap; carrega `App` sob demanda), `routes.ts` (toda leitura de URL) e `App.tsx` (escolhe entre callback, tela financeira, verificação de sessão e entrada). |
| `auth/` | `client.ts` (allowlist de URLs do Auth, recusa de chave secreta, clientes Supabase), `useSession`, cadastro, política de senha e as telas de acesso, confirmação e callback. |
| `diagnostics/` | Página `/diagnostico`, que não depende da API. |
| `finance/` | `api.ts` e `apiSchemas.ts` (cliente HTTP validado), `useMonthly` (mês, categoria e resultado confirmado), `useComparison` (mês anterior, só na Carteira), `useBalanceCount` e `useReportMotion` (movimento), `FinanceScreen` (orquestra a área logada). |
| `finance/model/` | Lógica pura: categorias, dinheiro, datas, transação, ranking e comparação do resumo (`summary`), leitura de OFX (`ofx`), linhas de importação (`statementImport`) e UUID v5 (`uuid`). Sem React. |
| `finance/{shell,summary,chart,cards,settings,editor,import}/` | Uma área da UI cada: navegação e layout; saldo, filtros, extrato e leitura por categoria; gráfico; cartões; configurações; diálogo de edição com rascunho, foco e mutação; importação de extrato OFX (prévia e gravação). |
| `ui/` | Peças genéricas: `Icon`, `Brand`, `ReceiptArt`, `Toast`, classes e movimento compartilhados. |
| `styles/` | `index.css` (entrada do Tailwind, globs `@source` e escala `type-*`), `theme.css` (tokens) e `fonts.css`. |

**URLs.** `/diagnostico` abre a página de diagnóstico sem carregar o app. `/auth/callback` confirma o e-mail via `verifyOtp`. `/?acesso=cadastro` abre o cadastro; alternar com a entrada usa `history.pushState`, sem recarregar (`useAccessMode`). `/?area=cartoes|analises|lancamentos|configuracoes` escolhe a área; sem `area`, abre a Carteira. A URL guarda só a área, com `history.replaceState`.

**Estado e consistência.**

- **Sessão:** a identidade só é exposta depois de `getUser` confirmar o token. A troca de usuário aborta o `lifetime` anterior e incrementa o `epoch`, que é a `key` de `FinanceScreen` e força a remontagem.
- **Leituras:** `useMonthly` cancela leituras superadas. Em falha, mostra o último recorte confirmado, rotulado como dados anteriores. Na Carteira, `useComparison` lê o mês anterior com o mesmo filtro só depois do recorte confirmado e de uma pausa de 400 ms (um segundo `GET /v1/monthly`, que conta no limite de leituras por pessoa); uma falha apenas omite a comparação, e um 401 expira a sessão.
- **Escritas:** a criação gera o UUID no cliente e o reaproveita nas tentativas. PUT e DELETE geram `operationId`; com resultado incerto, o editor bloqueia e oferece "Verificar operação" em vez de repetir. Uma falha de leitura nunca autoriza repetir uma gravação. Um `429` numa primeira tentativa (sem operação pendente nem verificação em andamento) descarta a tentativa e orienta aguardar alguns segundos, pois a API rejeita antes de gravar; se já houver operação incerta/pendente, o `429` preserva a pendência.
- **Rascunho:** não é cache nem estado persistido, e não altera o resumo.
- **Importação de extrato OFX:** acontece só no navegador e não muda a API, o contrato nem o banco. Em Registrar → "Importar extrato", `useStatementImport` lê o arquivo (até 2 MB), `finance/model/ofx` o interpreta e `statementImport` o transforma em linhas. Cada linha recebe um UUID v5 derivado do usuário, do banco, da conta e do FITID, então reenviar o mesmo extrato gera os mesmos ids. A prévia consulta `GET /v1/monthly` dos meses cobertos (no máximo 13) e marca como "Já importado" o que já existe; um FITID que se repete no mesmo arquivo só é enviado na primeira ocorrência, e as demais aparecem como "Repetida no extrato"; datas futuras e valores ou datas inválidos ficam bloqueados. Ao confirmar, as linhas selecionadas seguem uma a uma por `createTransaction` (`POST /v1/expenses` ou `/v1/incomes`), sem concorrência. Tanto na prévia quanto na gravação, um `429` aguarda o `Retry-After` (limitado a 1–30 s, até 5 esperas seguidas por requisição e cancelável ao fechar ou descartar) e reenvia a mesma requisição idempotente automaticamente. Um 400 ou 409 marca só aquela linha; um 401 expira a sessão; qualquer outra falha (ou `429` após esgotar as esperas) interrompe, e "Tentar de novo" reenvia apenas as pendentes, de forma idempotente pelo mesmo id. Fechar o diálogo por qualquer caminho, inclusive salvando um lançamento manual, descarta a prévia; se a importação já tinha criado lançamentos, o mês é relido e o toast anuncia quantos.

**Estilo e acessibilidade.** Tailwind 4 com variáveis CSS (`bg-(--surface-raised)`); `web/src/styles/theme.css` é a fonte de verdade dos nomes e valores dos tokens, descritos em [DESIGN.md](DESIGN.md). O contraste é validado por `npm --prefix web run test:contrast`. Foco visível, `prefers-reduced-motion`, alvos de 44 px e ausência de rolagem horizontal até 320 px e zoom de 200% são verificados nas jornadas Playwright.

## 7. Contrato HTTP

[`contracts/openapi.yaml`](../../contracts/openapi.yaml) (OpenAPI 3.0.3) documenta as oito operações, exemplos e códigos de erro. É mantido à mão. O Redocly valida o arquivo e o oasdiff aponta quebras em PRs; a conformidade com o código vem dos testes de contrato em `httpapi/*_test.go`, que comparam corpos byte a byte.

## 8. Ferramentas de desenvolvimento

- O `Makefile` é a entrada única. A maioria dos alvos delega a `scripts/dev.ps1`; o gate (`check`, `ci-*`) roda direto.
- `scripts/local.ps1` define as portas e concentra as guardas: aceita só Docker local (named pipe no Windows, socket Unix no Linux), confere `project_id` e portas no `config.toml`, fixa o contêiner pelo ID imutável, extrai chaves do `supabase status` sem imprimi-las e gera verificadores SCRAM localmente.
- Logins PostgreSQL efêmeros (`ez_api_local_*`, `ez_rls_probe`, `ez_expenses_probe`, `ez_web_*`, `ez_signup_probe`) são criados com marcador em `COMMENT ON ROLE` e removidos só se o marcador confere. Os nomes legados `expenseProbe*` e `EZ_EXPENSE_*` são mantidos para que `-CleanupRun <id>` limpe execuções interrompidas.

## 9. Testes

| Nível | Local | Como roda | No Check |
| --- | --- | --- | --- |
| Unitários Go (domínio, auth, comprovantes, config, composição) | `api/**/*_test.go` | `make test-api` | Sim, com `-race` |
| Contrato HTTP com operações falsas | `api/internal/httpapi/*_test.go` | `make test-api` | Sim |
| Integração Go com Supabase real | `api/internal/integration`, `internal/db`, `internal/auth` (tag `integration`) | `make integration` e alvos `test-rls`, `test-expenses`, `test-monthly`, `test-transactions` | Workflow de integração |
| Cadastro com Mailpit em stack descartável | `internal/integration` + `web/tests/e2e/signup-real-browser.mjs` | `make test-signup` | Workflow de integração |
| SQL e RLS | `supabase/tests/*.sql` | `make test-sql` | Workflow de integração |
| Unitário web | `web/tests/unit/**` (Vitest) | `make test-web-unit` | Sim, com cobertura |
| Jornadas de navegador | `web/tests/e2e/journey-*.mjs` | `make test-web`, `test-web-stage2`, `test-web-stage2-pilot` | Workflow de integração |
| Smokes | `scripts/smoke-http.mjs`, `scripts/smoke-container.mjs` (com testes contra servidor falso) | `make smoke`, `make ci-container` | Testes falsos e smoke do container |
| Helpers PowerShell | `scripts/test-helpers.ps1` | `make test-helpers` | Sim |
| Contraste | `web/tests/e2e/visual-contrast.mjs` | `npm --prefix web run test:contrast` | Não |

## 10. Segurança

- Sessão validada no servidor de Auth a cada requisição, sem confiança em claims locais do JWT.
- Login de aplicação sem privilégios diretos; titularidade imposta por RLS e verificada na prontidão e nas mutações.
- Chaves `service_role` e `sb_secret_` recusadas pela API e pelo navegador; a chave administrativa só chega aos processos de fixture.
- Logs com rótulos fixos (`FailureReason`), sem corpo, token ou DSN.
- Limite de requisições por IP antes do Auth e por titular depois dele (seção 4): impede que um cliente esgote o Supabase Auth ou o banco. `X-Forwarded-For` só é lido até o número de proxies confiáveis configurado.
- Comprovantes em memória não sobrevivem a reinício nem a várias réplicas; por isso o Cloud Run roda com uma instância no máximo.
