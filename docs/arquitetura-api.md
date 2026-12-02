# Arquitetura da API Go

Desenho aprovado: um módulo Go, um binário, Chi, PostgreSQL com RLS e sessão Supabase. O contrato público continua em [`contracts/openapi.yaml`](../contracts/openapi.yaml). Não há camada de serviço que apenas repasse chamadas, contêiner de DI, nem mudança de dependências.

## Pacotes e dependências

| Caminho sob `api/` | Responsabilidade | Dependências internas |
| --- | --- | --- |
| `cmd/api` | Lê configuração, cria verificador e pool, injeta operações, monta o servidor e coordena o shutdown. | `httpapi`, `db`, `auth`, `env` |
| `internal/httpapi` | Mapa Chi, logging de requisição, probes, verificação de sessão no handler, parsing, DTOs JSON e tradução de erros. | `finance`, `auth` (erros de sessão) |
| `internal/finance` | Intenção normalizada, lançamento, filtro/resultado mensal e regras puras de categorias, datas, valores e totais. Não conhece JSON, HTTP ou SQL. | Nenhuma |
| `internal/db` | Pool, SQL, scans, transações, papel/claims locais e reconciliação idempotente. | `finance` |
| `internal/auth` | Verifica Bearer e identidade com o Supabase Auth. | Nenhuma |
| `internal/env` | Lê ambiente e o fallback literal do `.env`. | Nenhuma |
| `testdata` | Runners e fixtures descartáveis para integração local. | Não é pacote Go. |

O bootstrap compõe um único pool e injeta funções nomeadas de diagnóstico, sessão, consulta mensal e lançamentos. Os handlers não importam `db`. O probe recebe a classificação segura de falha pelo adaptador de bootstrap. Os testes HTTP podem substituir cada operação separadamente.

## POST `/v1/expenses`

`httpapi/routes.go` → `expenses.go` → `auth.Verifier` → parsing estrito e `finance` → `db.Store.CreateExpense` → `WithIdentity` → DTO HTTP.

O titular vem da sessão verificada antes de interpretar o corpo. O handler limita a entrada, aplica o contrato JSON e envia a intenção normalizada e o UUID verificado ao store. A transação configura papel e claims locais; o POST mantém a checagem adicional de papel. O store insere ou reconcilia o UUID, sem distinguir conflito próprio divergente de UUID inacessível. Após commit, responde `201` na criação ou `200` no replay; `400`, `401`, `409` e `503` preservam os códigos públicos.

## GET `/v1/monthly`

`httpapi/routes.go` → `monthly.go` → `auth.Verifier` → query e filtro `finance` → `db.Store.GetMonth` → `WithIdentity` → DTO HTTP.

O handler valida sessão antes de ler mês civil e categoria opcional. O store usa intervalo de datas semiaberto e ordena por data e UUID decrescentes. Os totais em centavos usam as mesmas linhas autorizadas retornadas pela consulta; não há paginação nem segunda consulta de totais. O handler devolve `200` com `items: []` se vazio, ou mantém `400`, `401` e `503` em caso de erro. Os probes continuam públicos.

## Onde começar

Na Etapa 2, `httpapi/transactions.go` trata `POST /v1/incomes` e `GET`, `PUT`, `DELETE /v1/transactions/{id}`. A criação reutiliza a inserção/reconciliação de despesas. `db/transactions.go` executa as operações com a identidade e a credencial dedicada; PUT só atualiza as cinco colunas editáveis e DELETE confirma a linha pelo `RETURNING`. Ausência e outro titular têm o mesmo `404 not_found`.

`db/receipts.go` guarda até 4.096 reservas/comprovantes por processo, com 10 minutos de retenção após finalizar cada operação. O UUID de operação fica reservado inclusive enquanto a transação roda; só commit confirmado rende comprovante. A leitura com `X-Operation-Id` exige a mesma identidade e o mesmo ID de lançamento, mas não exige que a linha ainda exista. Reinício, expiração ou commit de resultado desconhecido deixam a reconciliação inconclusiva, sem transformar ausência em sucesso. Não há novas migrations ou grants permanentes.

Leia `api/internal/httpapi/routes.go` e siga o handler e seu teste de contrato. Para um campo persistido, siga do OpenAPI e DTO até `finance`, SQL/scan e, se aplicável, a equivalência do replay e a projeção mensal. Para um filtro, siga do OpenAPI ao parser mensal, ao filtro tipado e ao predicado SQL; teste o efeito sobre itens e totais.

## Registro da refatoração

Skills carregadas por `skill_view` e decisões aplicadas:

| Skill | Decisão concreta |
| --- | --- |
| `golang-how-to` | Selecionar as orientações específicas de arquitetura, segurança, banco e testes para os dois fluxos. |
| `golang-refactoring` | Caracterizar os fluxos antes de mover código e verificar cada etapa separadamente, sem misturar mudanças de contrato. |
| `golang-project-layout` | Manter um binário em `cmd/api`, mover a borda HTTP para `internal/httpapi` e manter os testes de contrato junto aos handlers. |
| `golang-code-style` | Usar campos nomeados na injeção e retornos antecipados para falhas de sessão e validação. |
| `golang-dependency-injection` | Criar as dependências no bootstrap e injetar operações separadamente, sem contêiner. |
| `golang-structs-interfaces` | Manter DTOs com tags no HTTP, tipos sem tags no domínio e não impor uma interface de escrita ao teste só de leitura. |
| `golang-design-patterns` | Extrair regras puras para `finance`, sem criar um serviço que apenas repasse chamadas. |
| `golang-database` | Manter SQL parametrizado, a transação inteira no store e a lista/totais na mesma leitura. |
| `golang-context` | Preservar o deadline derivado da requisição e propagá-lo até o banco. |
| `golang-error-handling` | Reconhecer conflito com `errors.Is` e traduzir falhas em códigos públicos sem detalhes técnicos. |
| `golang-security` | Verificar identidade antes de ler a entrada e manter RLS, a checagem adicional do POST e os rótulos seguros dos probes. |
| `golang-safety` | Preservar o comportamento do verificador sem configuração, centavos em `int64` e lista mensal vazia como `[]`. |
| `golang-testing` | Usar subtestes nomeados, dependências substituíveis e integração real separada pela tag `integration`. |
| `golang-gopls` | Rastrear os consumidores dos tipos, construtor e wrappers antes de mover ou remover símbolos, incluindo referências com `integration`. |
| `golang-documentation` | Documentar no README o ponto de entrada, o fluxo mensal e seu teste correspondente. |
| `test-driven-development` | Provar o contrato e adicionar a prova cruzada POST → GET na implementação original antes do refactor. |

Linha de base: suíte Go, vet e integrações locais de despesas e mensal passaram; nenhuma falha preexistente encontrada nessas verificações. Após a refatoração, passaram `gofmt`, `go test ./...`, `go vet ./...`, `go build ./...`, vet com a tag `integration` e a suíte com `-race`. Os três runners locais (`-Expenses`, `-Monthly` e RLS) passaram; o mensal confirma criação, replay sem duplicação de totais e isolamento entre contas. Um smoke test Windows confirmou startup degradado e shutdown por Ctrl+Break antes e depois.
