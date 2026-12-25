# Regras de segurança

Toda funcionalidade nova segue estas regras. Valem para pessoas e agentes. O funcionamento do sistema está em [ARCHITECTURE.md](ARCHITECTURE.md); os ajustes feitos nos painéis (GCP, Supabase, GitHub), em [CI.md](CI.md#configuração-de-segurança-fora-do-repositório).

Cada regra traz o ataque que evita, o exemplo a copiar e o que a cobra. "Revisão humana" quer dizer que nenhum teste percebe a falta: quem revisa precisa olhar. Os testes de banco (pgTAP e integração) e as jornadas E2E rodam toda noite e sob demanda, **não em cada PR**: rode-os na stack local quando a mudança os afetar.

## 1. Rota nova da API

- **Sessão antes de tudo.** O handler começa por `requireSession`, que aplica o limite por IP, valida a sessão no Supabase Auth e aplica o limite por pessoa, antes de ler corpo, query ou banco. *Evita:* uso anônimo e trabalho gasto com quem não entrou. *Exemplo:* [`session.go`](../../api/internal/httpapi/session.go), [`create.go`](../../api/internal/httpapi/create.go). *Cobra:* `TestTransactionRoutesRequireSessionBeforeInput` e `TestOpenAPIDeclaresRateLimit`, que listam as rotas à mão: inclua a nova.
- **O dono vem da sessão.** Use o `subject` devolvido por `requireSession`; nunca aceite usuário por corpo, query ou cabeçalho. *Evita:* agir em nome de outra pessoa. *Exemplo:* [`transactions.go`](../../api/internal/httpapi/transactions.go). *Cobra:* o JSON estrito recusa campo extra (`TestCreateExpenseErrors`); no resto, revisão humana.
- **Mesmo `404` para alheio e inexistente.** *Evita:* descobrir quais ids existem. *Exemplo:* `readTransaction` em [`db/transactions.go`](../../api/internal/db/transactions.go). *Cobra:* `TestLocalSupabaseTransactions` (integração).
- **Limite de corpo e de tempo.** Leia o corpo por `limitedBody` (16 KiB) e chame a operação com `financialOperationTimeout` (5 s). *Evita:* esgotar memória e conexões com corpo gigante ou lento. *Exemplo:* [`request.go`](../../api/internal/httpapi/request.go); limites do servidor em [`main.go`](../../api/cmd/api/main.go). *Cobra:* `TestWriteLimits` (rotas listadas à mão) e `TestHTTPServerLimits`.
- **Cabeçalhos pelo middleware.** Monte a rota dentro de `Routes`, para herdar `no-store`, CSP, `nosniff` e `Referrer-Policy`. *Evita:* dado financeiro em cache e resposta interpretada como página. *Exemplo:* [`middleware.go`](../../api/internal/httpapi/middleware.go). *Cobra:* `TestAPISecurityHeaders` e o smoke do container.
- **Nada de dado em erro ou log.** O erro sai só com um `code` fixo; o log, com rótulo fixo, rota e `request_id`. Nunca registre corpo, token, e-mail, IP, URL com query, DSN ou o valor de um panic. *Evita:* vazamento por quem lê o log. *Exemplo:* `FailureReason` em [`db/readiness.go`](../../api/internal/db/readiness.go). *Cobra:* `TestPanicBecomesUnavailable`, `TestFailureReasonUsesFixedLabels` e `TestWebLogsOnlyFailures`; em log novo, revisão humana.
- **Contrato e teste juntos.** Descreva a rota em [`openapi.yaml`](../../contracts/openapi.yaml) (só se a tarefa pedir mudança de contrato) e teste cada status. *Evita:* rota esquecida, sem revisão. *Cobra:* `TestRoutesMatchOpenAPI`, Redocly e oasdiff.

## 2. Limites de entrada e de listas

- **Todo campo tem tamanho máximo, igual em web, Go, OpenAPI e banco.** *Evita:* contornar o limite da tela chamando a API, ou encher o banco. *Exemplo:* descrição de 500 pontos de código em [`model/transaction.ts`](../../web/src/finance/model/transaction.ts), [`finance/transaction.go`](../../api/internal/finance/transaction.go), no contrato e na [migration de segurança](../../supabase/migrations/20261222024504_security_hardening.sql). *Cobra:* `TestOpenAPIMatchesFinanceRules` (Go e contrato), `transaction.property.test.ts` (web) e o teste pgTAP `005`; a igualdade entre os quatro é revisão humana.
- **Toda lista tem teto, barrado na gravação.** Um teto só na leitura deixa a pessoa gravar até a tela parar de abrir. *Evita:* consulta sem fim. *Exemplo:* 5.000 lançamentos por mês em [`month_limit.go`](../../api/internal/db/month_limit.go), conferidos na mesma transação e com lock, porque gravações simultâneas passariam por uma contagem simples. O teto mensal é cobrado só no Go: o banco não tem restrição equivalente e a web não o confere antes de enviar. *Cobra:* `TestCreateRespectsMonthLimit`, `TestReplaceRespectsMonthLimit` e `TestMonthLimitInPostgres` (integração).
- **A leitura aceita dados antigos.** Um limite novo vale na escrita; o schema de resposta não o repete, senão uma linha antiga derruba a tela inteira. *Exemplo:* `description` em [`apiSchemas.ts`](../../web/src/finance/apiSchemas.ts), `getTransaction` em [`api.ts`](../../web/src/finance/api.ts), `Expense` e `Income` no contrato, e a restrição `NOT VALID` no banco. *Cobra:* `TestOpenAPIMatchesFinanceRules`, o pgTAP `005` e, na web, `api.test.ts` e `FinanceScreen.test.tsx`; em limite novo, revisão humana.

## 3. Recursos compartilhados

- **Pool, memória, mapas e chamadas externas têm cota por pessoa ou IP, teto global e prazo.** Cheio, recuse; não descarte o registro de outra pessoa. *Evita:* uma conta derrubar o serviço para todas. *Exemplo:* [`receipts/registry.go`](../../api/internal/receipts/registry.go) (512 por pessoa, 4.096 no total, 10 min), [`ratelimit.go`](../../api/internal/httpapi/ratelimit.go) (4.096 chaves por limitador, IPv6 agrupado por /64) e [`auth/verifier.go`](../../api/internal/auth/verifier.go) (32 verificações simultâneas, prazo de 2 s). *Cobra:* `TestOneSubjectCannotFillTheRegistry`, `TestRateLimitCapacityFailsClosed`, `TestClientIP` e `TestVerifyLimitsConcurrency`; em recurso novo, revisão humana.
- **Endpoint público não vai ao banco a cada chamada.** *Evita:* esgotar o pool sem precisar de conta. *Exemplo:* `/v1/ready` guarda o resultado por 2 s e divide uma só sonda ([`readiness.go`](../../api/internal/server/readiness.go)). *Cobra:* `TestReadinessProbeCachesForTwoSeconds` e `TestReadinessProbeSharesOneCheck`.

## 4. Banco

- **Migration só acrescenta.** Nunca edite nem renomeie as existentes. Arquivo novo exige autorização do dono do projeto, entra em [`SHA256SUMS`](../../supabase/SHA256SUMS) e funciona com a versão da API que está no ar (a migration roda antes do deploy, e o rollback não a desfaz). *Evita:* SQL não revisado em produção e queda durante o deploy. *Cobra:* `scripts/check-repo.ps1`, o job de migrations e o hook do Claude Code; autorização e compatibilidade são revisão humana.
- **Tabela nova nasce fechada e com isolamento.** Na mesma migration:
  - `enable row level security` e `revoke all` de `public`, `anon` e `authenticated`;
  - uma policy por comando, com `(select auth.uid()) = user_id`: `USING` em SELECT e DELETE, `WITH CHECK` em INSERT, os dois em UPDATE;
  - uma policy `RESTRICTIVE` que bloqueia a Data API, como `transactions_block_data_api`;
  - grants explícitos por coluna em INSERT e UPDATE, sem `id`, dono ou data de criação no UPDATE;
  - `CHECK` para tamanho, faixa e valores aceitos;
  - a tabela incluída em `verifyRuntimeRole`, que confere RLS e privilégios das tabelas que lista.

  *Evita:* ler ou alterar dados de outra pessoa, inclusive por fora da API. *Exemplo:* [fundação](../../supabase/migrations/20261007000100_financial_foundation.sql) e [migration de segurança](../../supabase/migrations/20261222024504_security_hardening.sql). *Cobra:* só o teste que você escrever; o resto é revisão humana.
- **Tabela financeira nunca entra na publicação `supabase_realtime`.** O Realtime aplica a RLS sem definir `request.method`, então a policy `RESTRICTIVE` que bloqueia a Data API não o barra. *Evita:* ler lançamentos por fora da API. *Cobra:* revisão humana da migration e do painel.
- **Teste pgTAP com dois usuários.** A não lê, altera, apaga nem cria nada de B, e `anon` não acessa nada. Também exige autorização e `SHA256SUMS`. *Exemplo:* [`001`](../../supabase/tests/001_financial_foundation.test.sql) (isolamento) e [`005`](../../supabase/tests/005_security_hardening.test.sql) (Data API). *Cobra:* `make test-sql`; a existência do teste é revisão humana.
- **Função SQL sem poder extra.** `SECURITY INVOKER`, `set search_path = ''`, nomes com schema e `EXECUTE` revogado e concedido só a quem precisa. Nunca exponha `set_config` com nome ou valor vindos de quem chama. *Evita:* rodar com o poder do dono, trocar uma função por outra e forjar a identidade ou o `request.method` das policies. *Exemplo:* `validate_financial_transaction` na fundação. *Cobra:* o pgTAP `005` prova que função nova nasce sem `EXECUTE`; o resto é revisão humana.
- **Toda consulta passa por `withVerifiedIdentity`, com parâmetros e filtro.** Valores vão em `$1`, `$2`, nunca concatenados, e o SQL filtra por `user_id = auth.uid()` mesmo com RLS. *Evita:* injeção de SQL e vazamento se uma das duas barreiras falhar. *Exemplo:* [`identity_verified.go`](../../api/internal/db/identity_verified.go), [`monthly.go`](../../api/internal/db/monthly.go). *Cobra:* `gosec` e CodeQL (concatenação), `TestIdentityIsolation` (integração); o filtro e o uso do helper são revisão humana.

## 5. Web

- **Sem HTML cru.** Nada de `dangerouslySetInnerHTML` ou `innerHTML`; o React escapa o texto. *Evita:* script vindo de uma descrição ou de um extrato. *Cobra:* revisão humana, com o CodeQL e a CSP como segunda barreira.
- **CSP rígida.** Sem script ou estilo inline no HTML, sem `data:` e sem origem nova sem revisão. *Evita:* executar código injetado e enviar dados para fora. *Exemplo:* [`web_security.go`](../../api/internal/server/web_security.go) e `assetsInlineLimit: 0` em [`vite.config.ts`](../../web/vite.config.ts). *Cobra:* `TestWebSecurityHeaders`, `viteBuild.test.ts`, o smoke do container e, no navegador, `make test-web-csp` (job `web-browser` do PR), que reprova violações no acesso, na Carteira, nas Análises, no editor e no Toast. Tela fora desse percurso: inclua-a em [`journey-csp.mjs`](../../web/tests/e2e/journey-csp.mjs).
- **Resposta externa passa por schema `valibot`** antes de virar tipo. *Evita:* a tela confiar em dado malformado. *Exemplo:* [`apiSchemas.ts`](../../web/src/finance/apiSchemas.ts). *Cobra:* os testes de `api.test.ts`; em chamada nova, revisão humana.
- **Token fora da query e dos logs.** Link com token usa o fragmento (`#`), que não chega ao servidor, e é apagado da barra de endereço. Confirmar o e-mail não abre sessão. *Evita:* token em log ou histórico, e entrar sem perceber na conta de outra pessoa. *Exemplo:* [`routes.ts`](../../web/src/routes.ts) e [`sessionHelpers.ts`](../../web/src/auth/sessionHelpers.ts). *Cobra:* `supabaseConfig.test.ts` e `confirmation.test.ts`.
- **Nada financeiro em `localStorage`.** Só a sessão do Supabase fica lá. *Evita:* dados legíveis por quem usar o navegador depois. *Exemplo:* [`client.ts`](../../web/src/auth/client.ts). *Cobra:* revisão humana.
- **Arquivo importado tem limite antes e dentro do parser.** Confira o tamanho antes de ler e pare no teto, sem montar tudo na memória. *Evita:* travar o navegador com um arquivo hostil. *Exemplo:* 2 MB em [`useStatementImport.ts`](../../web/src/finance/import/useStatementImport.ts); 2.000 transações e uma conta em [`ofx.ts`](../../web/src/finance/model/ofx.ts). *Cobra:* `useStatementImport.test.ts` e `ofx.test.ts`.

## 6. Segredos

- **Nunca em `VITE_*`, no repositório, em argumento de comando ou em log.** `VITE_*` vai para o bundle público, e argumentos aparecem na lista de processos. *Exemplo:* [`publicKey.ts`](../../web/src/auth/publicKey.ts) e [`publickey.go`](../../api/internal/auth/publickey.go) recusam chave privilegiada; [`push-migrations.mjs`](../../scripts/push-migrations.mjs) passa a senha ao CLI por `PGPASSWORD`. *Cobra:* `viteBuild.test.ts`, `TestVerifierRejectsPrivilegedKeys`, o gitleaks e, na credencial de migrations, `scripts/push-migrations.test.mjs` e `scripts/repo-guards.test.mjs`; no resto, argumento e log são revisão humana.
- **Versão explícita no Secret Manager,** nunca `latest`. *Evita:* uma troca de segredo entrar no ar sem deploy nem teste. *Exemplo:* `DATABASE_URL_SECRET_VERSION` em [`deploy-environment.yml`](../../.github/workflows/deploy-environment.yml). *Cobra:* `scripts/repo-guards.test.mjs`.
- **Banco remoto só com `sslmode=verify-full`** e a CA em [`api/certs/`](../../api/certs/supabase-ca.crt). *Evita:* um servidor falso no caminho ler senha e dados. *Exemplo:* [`dsn.go`](../../api/internal/db/dsn.go). *Cobra:* `TestOpenPoolRequiresVerifiedTLSOutsideLoopback` e, na credencial de migrations, `scripts/push-migrations.test.mjs`: o script recusa a URL antes de chamar o CLI.

## 7. Dependências e CI

- **Actions por SHA completo; imagens do deploy e scanner por digest.** *Evita:* uma tag trocada rodar código de terceiros. *Exemplo:* [`check.yml`](../../.github/workflows/check.yml), [`Dockerfile`](../../Dockerfile). *Cobra:* `scripts/repo-guards.test.mjs` (bases do Dockerfile) e `scripts/scan-image.test.mjs` (scanner); nas actions, revisão humana e a opção do GitHub no passo 9 do [CI.md](CI.md#github).
- **`npm ci --ignore-scripts`** no CI e na imagem. *Evita:* pacote comprometido rodar código ao instalar. *Cobra:* `scripts/repo-guards.test.mjs` (workflows); no Dockerfile, revisão humana.
- **Permissões mínimas por job** e `persist-credentials: false` no checkout. *Evita:* um passo comprometido publicar ou alterar o repositório. *Exemplo:* só os workflows de deploy têm `id-token: write`. *Cobra:* CodeQL, em parte; no resto, revisão humana.
- **Sem `${{ }}` dentro de `run`.** Passe o valor por `env` e use `"$VAR"`. *Evita:* título de PR ou nome de branch virar comando. *Cobra:* actionlint e CodeQL para valores não confiáveis conhecidos; no resto, revisão humana.
- **Dependência nova:** confira se é necessária, mantida e sem alerta alto. *Cobra:* `make ci-security` (govulncheck e `npm audit`) e o Grype na imagem.

## 8. Antes de abrir o PR

- [ ] Rota nova: sessão, dono, `404`, limites, prazo e contrato testados.
- [ ] Campo ou lista nova: limite nas quatro camadas e barrado na gravação; dados antigos continuam legíveis.
- [ ] Tabela, função ou migration: autorizada, em `SHA256SUMS`, com pgTAP de dois usuários e `make test-sql` rodado.
- [ ] Nenhum dado pessoal, token ou segredo em log, erro, URL, bundle ou comando.
- [ ] Origem, dependência ou permissão nova citada em "Riscos e o que revisar".
- [ ] Regra não cumprida registrada na seção 9.

## 9. Decisões, riscos aceitos e exceções

Registros de 2026-12-21, da auditoria de segurança:

| Decisão ou risco | Motivo e consequência |
| --- | --- |
| Conta de deploy única para staging e produção | Decisão do dono. A aprovação de produção existe só no GitHub, não no GCP. |
| `service_role` ainda acessa a Data API | Essa chave ignora RLS, inclusive a policy `RESTRICTIVE`. Por isso a Data API deve ser desligada no painel ([CI.md](CI.md#supabase-projetos-de-staging-e-produção), passo 6). |
| Limites e comprovantes em memória | Cada processo tem os seus, então o Cloud Run roda com uma instância no máximo. Aumentar exige levar esse estado para fora do processo. |
| UUID v5 da importação sem escapar os campos | Campos com `:` poderiam gerar o mesmo id. Mudar a fórmula mudaria todos os ids e quebraria o "Já importado". O id inclui o usuário, e a API não grava por cima de um id existente. |
| `FORCE ROW LEVEL SECURITY` não usado | Só afetaria o dono das tabelas; a API entra com outro login, e `verifyRuntimeRole` recusa um login dono. |
| Token de confirmação ainda aceito na query | Transitório, até o template dos projetos hospedados usar o fragmento (passo 8 do [CI.md](CI.md#supabase-projetos-de-staging-e-produção)). Depois, remova de `routes.ts`. |

**Como registrar uma exceção:** peça a decisão ao dono no PR, em "Riscos e o que revisar". Aprovada, acrescente uma linha à tabela no mesmo PR, com a data, a regra, o motivo, a consequência, quem aprovou e quando rever. Sem aprovação, a regra vale.
