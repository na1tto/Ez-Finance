# Ez-Finance

[![Check](https://github.com/na1tto/Ez-Finance/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/check.yml)
[![Integração local](https://github.com/na1tto/Ez-Finance/actions/workflows/integration.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/integration.yml)
[![CodeQL](https://github.com/na1tto/Ez-Finance/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/codeql.yml)
![Go 1.26](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-web-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

Aplicação web de finanças pessoais. Registre receitas e despesas, edite ou exclua lançamentos, acompanhe o saldo por mês e categoria e defina quanto pode gastar em cada uma.

![Ez-Finance em uso, com dados fictícios: a Carteira com o saldo do mês, uma despesa sendo registrada, os limites no Planejamento, os gastos por categoria em Análises e a lista de Lançamentos](assets/readme/ez-finance.gif)

## Conteúdo

1. [Início rápido](#01--início-rápido)
2. [Tecnologias e arquitetura](#02--tecnologias-e-arquitetura)
3. [Configuração](#03--configuração)
4. [Uso da API](#04--uso-da-api)
5. [Diagnóstico e decisões](#05--diagnóstico-e-decisões)
6. [Limitações](#06--limitações)
7. [Desenvolvimento](#07--desenvolvimento)

## 01 · Início rápido

**Pré-requisitos:** Git, GNU Make, Go conforme [api/go.mod](api/go.mod) (1.26+), Node.js 22.18+ com npm, PowerShell 7.2+ e Docker Desktop com contêineres Linux. No Windows, use Make em Git Bash e `pwsh` disponível no PATH. Não é necessário projeto Supabase remoto, login no CLI ou credencial de produção. O CLI local está fixado em **2.120.0** pelos helpers.

**1. Preparar o clone**, na raiz:

```sh
make doctor
make setup
make check
```

`setup` instala dependências, sem iniciar serviços. `check` valida Go e web sem banco. Os exemplos [API](api/.env.example) e [web](web/.env.example) contêm somente placeholders; não copie configurações privadas de outro projeto.

**2. Criar o banco local novo** (Docker já iniciado):

```sh
make db-start
make db-status
make migrate-up
```

A configuração e o histórico SQL ficam em `supabase/`. O projeto é **`ez-finance-go`**, independente do projeto antigo `ez-finance`: API/Auth `55321`, PostgreSQL `55322`, Studio `55323`. No Studio (`http://127.0.0.1:55323`), crie e confirme uma conta **fictícia** em **Authentication → Users**. Os launchers obtêm a chave pública local automaticamente; não é necessário copiar chaves ou criar `.env`. Não publique a saída completa do CLI: ela pode conter credenciais administrativas locais.

> **Já tem uma base com dados?** Não use este fluxo como atualização automática. Siga o [roteiro de adoção](docs/contexto/CI.md#adotar-uma-base-que-já-tem-dados) antes de iniciar ou aplicar migrations. Não há reset implícito.

**3. Iniciar a API**, em outro terminal na raiz:

```sh
make api
```

O launcher usa o banco local `supabase_db_ez-finance-go`, cria um login dedicado à execução e obtém a chave pública local. A API escuta em `127.0.0.1:8080`. Não use o login administrativo na API. Ctrl+C encerra a execução e remove o login temporário.

**4. Iniciar a web**, em outro terminal na raiz:

```sh
make web
```

Abra `http://127.0.0.1:5173`, entre com a conta fictícia e crie um lançamento no mês selecionado. O Vite encaminha `/v1` à API Go. Para executar Vite sem o launcher, use `web/.env.example` como modelo de `web/.env.local` e informe somente a chave pública local. `make help` lista as provas automáticas.

## 02 · Tecnologias e arquitetura

| Diretório | Responsabilidade |
| --- | --- |
| `api/cmd/api/` | Bootstrap da API, com inicialização, configuração e encerramento. A composição das rotas e da prontidão fica em `api/internal/server/`. |
| `api/internal/httpapi/` | Contrato JSON, sessão, handlers e tradução de erros. |
| `api/internal/finance/` | Regras de valor, data, categoria e resumo, sem dependência de HTTP ou SQL. |
| `api/internal/db/` | Consultas, transações e identidade PostgreSQL para RLS. |
| `api/internal/receipts/` | Registro em memória dos comprovantes de PUT e DELETE. |
| `api/internal/integration/` | Provas HTTP contra o Supabase local, separadas do bootstrap. |
| `web/` | React 19, TypeScript, Vite 8 e Tailwind CSS 4.3. |
| `web/src/` | `auth/` (acesso e sessão), `finance/` (tela, editor, resumo, planejamento e modelo), `ui/` (classes e componentes compartilhados), `styles/` (tema e CSS global) e `diagnostics/`. |
| `web/tests/` | `unit/` sem navegador, `e2e/` com Chromium e `runners/` para orquestrar a suíte. |
| `scripts/` | Launchers PowerShell da stack local e runners de integração. |
| `contracts/` | Especificação OpenAPI. |

Para acompanhar uma requisição, comece por [`routes.go`](api/internal/httpapi/routes.go); na web, por [`FinanceScreen.tsx`](web/src/finance/FinanceScreen.tsx).

## 03 · Configuração

| Variável | Componente | Uso |
| --- | --- | --- |
| `DATABASE_URL` | API | URL do login dedicado. O ambiente tem precedência sobre o valor em `api/.env`; o launcher define sua própria URL. |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | API | URL e chave pública do Supabase para verificar sessões. |
| `API_ADDR` | API | Endereço HTTP; padrão `127.0.0.1:8080`. Sem ele, um `PORT` injetado pela plataforma (Cloud Run) abre `0.0.0.0:$PORT`. |
| `WEB_DIR` | API | Pasta do bundle web servido na mesma origem (definida na imagem Docker). Ausente, a API serve só `/v1`. |
| `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME` | API | Limites do pool; padrões `5`, `2` e `5m`. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLIC_KEY` | Web | URL e chave pública do mesmo projeto Supabase. |
| `EZ_API_TARGET` | Vite | Destino do proxy `/v1`; padrão `http://127.0.0.1:8080`. |

Para iniciar sem o launcher, configure o ambiente da API e execute `go run ./cmd/api` em `api/`. Use um login `NOINHERIT`, membro apenas de `authenticated`, sem privilégios diretos nas tabelas financeiras nem `BYPASSRLS`. Não use o login administrativo do PostgreSQL nem a chave `service_role` na aplicação.

## 04 · Uso da API

Contrato, exemplos e códigos de erro: [OpenAPI](contracts/openapi.yaml). As rotas financeiras exigem `Authorization: Bearer <token de usuário>`.

| Operação | Endpoint |
| --- | --- |
| Criar despesa ou receita | `POST /v1/expenses`, `POST /v1/incomes` |
| Consultar mês e categoria opcional | `GET /v1/monthly?month=YYYY-MM&categoryId=...` |
| Ler, substituir os campos editáveis ou excluir | `GET`, `PUT`, `DELETE /v1/transactions/{id}` |
| Consultar comprovante de PUT ou DELETE | `GET /v1/transactions/{id}` com `X-Operation-Id` da mutação |
| Consultar os limites do orçamento no mês | `GET /v1/budgets?month=YYYY-MM` |
| Definir ou trocar o limite de uma categoria | `PUT /v1/budgets/{categoryId}` |
| Remover o limite de uma categoria | `DELETE /v1/budgets/{categoryId}?month=YYYY-MM` |
| Verificar API e banco, sem sessão | `GET /v1/health`, `GET /v1/ready` |

Use centavos inteiros e datas civis de São Paulo. A criação pode ser repetida com o mesmo UUID e os mesmos dados. PUT e DELETE de lançamentos exigem `X-Operation-Id`; se a resposta se perder, consulte o comprovante em vez de reenviar a mutação. Um `404` isolado não confirma exclusão. Os limites do orçamento não usam comprovante: repetir a gravação dá o mesmo resultado.

## 05 · Diagnóstico e decisões

Abra `http://127.0.0.1:5173/diagnostico` ou consulte:

```powershell
curl.exe -i http://127.0.0.1:5173/v1/health
curl.exe -i http://127.0.0.1:5173/v1/ready
```

`health` indica se o processo responde. `ready` verifica a conexão e o papel PostgreSQL exigido pelas gravações. Se o log indicar `unsafe_database_role` ou `database_role_permission_denied`, reinicie a API com o login dedicado. Com a prontidão recuperada, repita a criação no formulário ainda aberto para preservar o UUID original.

## 06 · Limitações

- O login usa e-mail e senha. O cadastro é um piloto local com confirmação por e-mail no Mailpit. OAuth, recuperação de senha e tela de conta seguem fora do escopo. `make test-signup` prova a jornada numa stack descartável.
- A tela Análises mostra um mês por vez: total gasto, categorias e semanas. Ainda não compara vários meses.
- O limite de uma categoria só muda no mês atual e vale dele em diante; os meses anteriores não mudam.
- A consulta mensal não pagina. Lista e totais vêm do mesmo recorte autorizado.
- Rascunhos não sobrevivem a recarregamento. Comprovantes de PUT e DELETE de lançamentos ficam no processo por dez minutos, com limite de 512 operações por pessoa e 4.096 no total; reinício ou expiração podem deixar a confirmação inconclusiva.

## 07 · Desenvolvimento

A entrada única é o Makefile da raiz:

```sh
make doctor
make setup
make check
```

`make check` é o mesmo gate rápido do CI, sem Docker nem credenciais:

| Alvo | O que verifica |
| --- | --- |
| `make ci-go` | `gofmt`, `go mod verify`, `go vet`, golangci-lint (regras em [api/.golangci.yml](api/.golangci.yml), incluindo as fronteiras entre pacotes, o limite de 200 linhas por arquivo e a justificativa obrigatória no `//nolint`), `go test` com cobertura mínima por pacote e build. |
| `make ci-web` | Prettier, ESLint sem avisos (tipos estritos, hooks, acessibilidade, limite de 200 linhas, fronteiras entre pastas, cores só no tema, leitura de URL só em `routes.ts` e justificativa obrigatória no `eslint-disable`), `tsc`, Vitest com cobertura mínima e `vite build`. |
| `make ci-repo` | Testes dos helpers PowerShell, hashes de `supabase/migrations` e `supabase/tests`, sintaxe dos scripts e lint do contrato OpenAPI. |
| `make ci-security` | `govulncheck` e `npm audit` (nível alto). |
| `make test-web-csp` | Serve o build da web pela API Go e percorre acesso, Carteira, Planejamento, Análises e editor, reprovando violações da CSP. Exige Chromium; fora do `make check`. |
| `make ci-container` | Constrói a imagem do [Dockerfile](Dockerfile) e confere a origem única (SPA + `/v1`), os cabeçalhos de cache e o usuário não root. Exige Docker; fora do `make check`. |

No GitHub, cada pull request para a `main` passa por:

- **[Check](.github/workflows/check.yml)**: jobs `go`, `web`, `repo` (com actionlint, PSScriptAnalyzer e `oasdiff` contra a `main`), `commits` (commitlint nas mensagens do PR), `windows`, `security`, `secrets` (gitleaks) e `container` (smoke da imagem de deploy). O job `ci-ok` agrega todos e é o único check exigido pela proteção da `main`.
- **[CodeQL](.github/workflows/codeql.yml)**: Go, TypeScript e workflows, com a suíte `security-and-quality`. Alertas altos bloqueiam o merge.
- **[Deploy staging](.github/workflows/deploy-staging.yml)** e **[Deploy production](.github/workflows/deploy-production.yml)**: depois de cada Check verde na `main`, publica no Cloud Run em staging; produção é disparada à mão, com aprovação, para um commit já publicado em staging. As migrations só rodam quando `supabase/migrations/` mudou.
- **[Integração local](.github/workflows/integration.yml)**: sobe o Supabase no runner e roda pgTAP, integração Go, smoke e as jornadas Playwright. Roda toda noite e sob demanda; ainda não bloqueia o merge.

A `main` não aceita push direto nem force push: toda mudança entra por PR com `ci-ok` verde e mensagens no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/). O [Dependabot](.github/dependabot.yml) abre atualizações semanais; patch e minor vêm agrupados e cada major chega em PR próprio. O CLI do Supabase é atualizado à mão.

Com a stack local já iniciada, as provas explícitas são `make test-sql`, `make integration`, `make smoke` e `make test-web` (Chromium precisa ser instalado uma vez). Os runners usam contas fictícias e removem suas próprias fixtures. Não execute contra uma base com dados sem revisão. Agentes de IA seguem as regras de [AGENTS.md](AGENTS.md).

- [Deploy, rollback e adoção de base existente](docs/contexto/CI.md)
- [Identidade visual](docs/contexto/DESIGN.md)
- [Telas desenhadas e ainda não implementadas](docs/contexto/DESIGN.md#propostas-futuras-fora-do-código-atual)
- [Regras de segurança](docs/contexto/SEGURANCA.md)
