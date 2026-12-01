# Ez-Finance

![Go 1.25](https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-web-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

Aplicação web de finanças pessoais. Registre receitas e despesas, edite ou exclua lançamentos e acompanhe o saldo por mês e categoria.

![Resumo mensal do Ez-Finance com navegação lateral, cartões de saldo, receitas e despesas e gráfico de fluxo de caixa](assets/readme/resumo-mensal.png)

## Conteúdo

1. [Início rápido](#01--início-rápido)
2. [Tecnologias e arquitetura](#02--tecnologias-e-arquitetura)
3. [Configuração](#03--configuração)
4. [Uso da API](#04--uso-da-api)
5. [Diagnóstico e decisões](#05--diagnóstico-e-decisões)
6. [Limitações](#06--limitações)
7. [Desenvolvimento](#07--desenvolvimento)

## 01 · Início rápido

**Pré-requisitos:** Go 1.25.3+, Node.js 22.18+ com npm, PowerShell 7.2+, Docker Desktop com contêineres Linux e um projeto Supabase local com o esquema financeiro e as políticas RLS requeridas pela API. A configuração e as migrations do banco não estão neste repositório; uma instância vazia não basta.

**1. Supabase.** Na raiz do projeto Supabase configurado, inicie e verifique os serviços:

```powershell
npx --yes supabase@2.120.0 start
npx --yes supabase@2.120.0 status
```

As portas locais são `54321` (API/Auth), `54322` (PostgreSQL) e `54323` (Studio). No Studio, crie e confirme uma conta fictícia em **Authentication → Users**. Use somente a chave pública (`publishable` ou `anon`) na aplicação.

**2. API.** Em outro terminal, a partir da raiz deste repositório:

```powershell
cd api
pwsh -NoProfile -File start-local.ps1
```

O launcher pressupõe o contêiner local `supabase_db_ez-finance`, pede a chave pública se necessário e cria um login PostgreSQL dedicado à execução. A API escuta em `127.0.0.1:8080` por padrão. Para usar um login já provisionado, veja [Configuração](#03--configuração).

**3. Web.** Em outro terminal, a partir da raiz deste repositório:

```powershell
cd web
$env:VITE_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:VITE_SUPABASE_PUBLIC_KEY = Read-Host 'Chave pública do Supabase local' -MaskInput
npm ci
npm run dev
```

Abra `http://127.0.0.1:5173`, entre com a conta fictícia e crie um lançamento no mês selecionado. O Vite encaminha `/v1` à API Go.

## 02 · Tecnologias e arquitetura

| Diretório | Responsabilidade |
| --- | --- |
| `api/cmd/api/` | Configuração, pool PostgreSQL e injeção das operações nas rotas Chi. |
| `api/internal/httpapi/` | Contrato JSON, sessão, handlers e tradução de erros. |
| `api/internal/finance/` | Regras de valor, data, categoria e resumo, sem dependência de HTTP ou SQL. |
| `api/internal/db/` | Consultas, transações e identidade PostgreSQL para RLS. |
| `web/` | React 19, TypeScript, Vite e Tailwind CSS 3.4. |
| `contracts/` | Especificação OpenAPI. |

Veja o [mapa de rotas](api/internal/httpapi/routes.go) e a [composição da API](api/cmd/api/main.go) para acompanhar o fluxo de uma requisição.

## 03 · Configuração

| Variável | Componente | Uso |
| --- | --- | --- |
| `DATABASE_URL` | API | URL do login dedicado. O ambiente tem precedência sobre o valor em `api/.env`; o launcher define sua própria URL. |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | API | URL e chave pública do Supabase para verificar sessões. |
| `API_ADDR` | API | Endereço HTTP; padrão `127.0.0.1:8080`. |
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
| Verificar API e banco, sem sessão | `GET /v1/health`, `GET /v1/ready` |

Use centavos inteiros e datas civis de São Paulo. A criação pode ser repetida com o mesmo UUID e os mesmos dados. PUT e DELETE exigem `X-Operation-Id`; se a resposta se perder, consulte o comprovante em vez de reenviar a mutação. Um `404` isolado não confirma exclusão.

## 05 · Diagnóstico e decisões

Abra `http://127.0.0.1:5173/diagnostico` ou consulte:

```powershell
curl.exe -i http://127.0.0.1:5173/v1/health
curl.exe -i http://127.0.0.1:5173/v1/ready
```

`health` indica se o processo responde. `ready` verifica a conexão e o papel PostgreSQL exigido pelas gravações. Se o log indicar `unsafe_database_role` ou `database_role_permission_denied`, reinicie a API com o login dedicado. Com a prontidão recuperada, repita a criação no formulário ainda aberto para preservar o UUID original.

## 06 · Limitações

- O login usa e-mail e senha de uma conta existente. Não há cadastro, OAuth, recuperação de senha, tela de conta ou gráficos.
- A consulta mensal não pagina. Lista e totais vêm do mesmo recorte autorizado.
- Rascunhos não sobrevivem a recarregamento. Comprovantes de PUT e DELETE ficam no processo por dez minutos, com limite de 4.096 operações; reinício ou expiração podem deixar a confirmação inconclusiva.

## 07 · Desenvolvimento

Em `api/`:

```powershell
go test ./...
go vet ./...
go build ./...
```

Em `web/`, após `npm ci`:

```powershell
npm run typecheck
npm run build
node --test tests/finance.test.mjs
```

Para testar a integração com Supabase local, execute `pwsh -NoProfile -File testdata/rls.ps1 -Transactions` em `api/`, passando `-SupabaseRoot` com o caminho do projeto Supabase configurado. Para a prova no Chromium, instale-o com `npx playwright install chromium` em `web/`, defina `EZ_WEB_TEST_STAGE2=1` no ambiente e execute `pwsh -NoProfile -File tests/stage1-local.ps1` com o mesmo `-SupabaseRoot`. Os runners usam contas fictícias e removem suas próprias fixtures.
