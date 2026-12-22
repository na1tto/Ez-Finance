# AGENTS.md — Ez-Finance

Fonte única de regras para agentes de IA (o `CLAUDE.md` só importa este arquivo).
Arquitetura e fluxos: [docs/contexto/ARCHITECTURE.md](docs/contexto/ARCHITECTURE.md) e [docs/arquitetura-api.md](docs/arquitetura-api.md).
Segurança, obrigatória em toda mudança: [docs/contexto/SEGURANCA.md](docs/contexto/SEGURANCA.md).
Sistema visual: [docs/contexto/DESIGN.md](docs/contexto/DESIGN.md). Gate e deploy: [docs/contexto/CI.md](docs/contexto/CI.md). Não repita aqui o que está lá.

## Estrutura (uma responsabilidade por diretório)

- `api/cmd/api/`: só bootstrap (`main.go`, `config.go`).
- `api/internal/server/`: composição (`Routes`, `Dependencies`, `ReadinessProbe`).
- `api/internal/httpapi/`: handlers, decodificação e respostas; um arquivo por recurso.
- `api/internal/finance/`: tipos e regras de domínio; sem HTTP nem SQL.
- `api/internal/db/`: SQL, pool, transações e contexto de RLS.
- `api/internal/{auth,env,receipts}/`: sessão, ambiente/`.env`, registro de idempotência.
- `api/certs/`: CA pública do banco, copiada para a imagem; nunca chave privada.
- `api/internal/integration/`: testes `//go:build integration` (HTTP + Supabase local).
- `scripts/`: `dev.ps1` (tarefas), `local.ps1` (portas, projeto, guardas), runners de integração.
- `web/src/` (raiz): só `main.tsx`, `routes.ts` (toda leitura de URL) e `App.tsx`.
- `web/src/auth/`: cliente Supabase, `useSession`, telas de acesso/callback.
- `web/src/diagnostics/`: página `/diagnostico`, sem depender da API.
- `web/src/finance/`: `api.ts`, `apiSchemas.ts` (schemas valibot), `useMonthly.ts`, `useComparison.ts`, `useBalanceCount.ts`, `useReportMotion.ts`, `FinanceScreen.tsx`.
- `web/src/finance/model/`: lógica pura (categorias, dinheiro, datas, transação, leitura OFX,
  linhas de importação, UUID v5); sem React.
- `web/src/finance/{shell,summary,chart,cards,settings,editor,import}/`: uma área da UI cada.
- `web/src/ui/`: peças visuais genéricas (`Icon`, `Brand`, `ReceiptArt`, `Toast`, `classes.ts`, `motion.ts`).
- `web/src/styles/`: `index.css` (entrada Tailwind e escala `type-*`), `theme.css` (valores crus e papéis), `fonts.css`.
- `web/src/fonts/`: arquivos de fonte (e licenças) carregados por `styles/fonts.css`.
- `web/tests/{unit,e2e,runners}/`: Vitest, jornadas Playwright, orquestradores.
- `contracts/openapi.yaml`: contrato HTTP mantido à mão. `supabase/`: migrations e testes SQL.

## Regras rígidas

As regras que um linter cobra ficam só na configuração dele (`api/.golangci.yml`, `web/eslint.config.js`,
`scripts/check-repo.ps1`): direção das dependências, tamanho de arquivo, um componente por arquivo, `any`,
cores fora do tema, tipografia, espaço e raio fora da escala, leitura de URL fora de `routes.ts` e silenciar linter sem justificativa.

1. Não criar pacotes, camadas ou pastas fora da estrutura acima (nada de `service/`, `utils/`, `pkg/`).
2. Componentes PascalCase, hooks `useX.ts`, módulos TS camelCase, pastas web minúsculas, arquivos Go
   por recurso.
3. Não mudar o contrato HTTP (caminhos, status, corpos, `Cache-Control: no-store`, `WWW-Authenticate`,
   `X-Operation-Id`) nem `contracts/openapi.yaml` sem a tarefa pedir.
4. Nunca editar nem renomear os arquivos existentes de `supabase/migrations/` e `supabase/tests/`. Arquivo novo
   exige autorização do dono do projeto e entra em `supabase/SHA256SUMS` no mesmo commit.
5. Não renomear valores legados: `ez_expenses_probe`, `ez_rls_probe`, `EZ_EXPENSE_*`, `EZ_RLS_PASSWORD`,
   e-mails `ez-expense-*`, marcadores `ez-finance-*:<run>`.
6. Preservar os seletores das jornadas E2E: ids (`monthly-title`, `ledger-title`, `period-reading-title`,
   `transaction-dialog`, `entry-<id>`, `category-<id>`, `confirmed-scope`, `summary-category`), classes
   `.stage .ledger .totals .report .balance-surface .auth-card`, `data-balance*`, textos em português
   e o log `OK E2 PILOT: PASS`. Onde cada um é usado: `web/tests/e2e/journey-*.mjs`.
7. Não relaxar as guardas de `scripts/local.ps1` nem a allowlist de Auth (`55321`/`57321` e `hostedAuthUrls`).
   Portas só em `local.ps1`.
8. Tailwind só varre os globs de `@source` em `web/src/styles/index.css`. Eles já cobrem
   `web/src/**/*.{ts,tsx}`; classes em arquivos fora de `web/src/` exigem novo `@source`, senão o estilo
   some sem erro. Não monte nomes de classe por interpolação (ex.: `` `bg-${cor}` ``): o Tailwind não
   os encontra no código-fonte; use nomes completos.
9. Respostas da API e do Auth passam por schema (`valibot`) antes de virar tipo.
10. Mover arquivo = atualizar referências em `docs/`, `README.md`, `Makefile` e `scripts/` no mesmo commit.
11. Commits: [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/) em português,
    no infinitivo (`fix(web): …`, `test(api): …`). Uma tarefa por commit. Preserve a autoria principal.
12. Toda mudança segue [docs/contexto/SEGURANCA.md](docs/contexto/SEGURANCA.md). Regra que não puder ser cumprida
    vira exceção registrada lá, com aprovação do dono do projeto.

## Forma de trabalho

- **Escopo:** faça o que foi pedido. Outros problemas que notar vão numa lista no final, sem mexer neles.
- **Autonomia:** siga até abrir o PR, sem pedir confirmação a cada passo. O merge é sempre do usuário.
- **Verificação:** durante a tarefa, rode só os testes do que mudou, uma vez por mudança; `make check` roda
  uma vez, antes do PR (só documentação: basta `scripts/check-repo.ps1`). Não repita teste que já passou
  sem mudança no código. Exceção: migrations, RLS, autenticação, dinheiro e bug difícil de reproduzir
  pedem toda a verificação necessária.
- **Skills de processo** (superpowers: brainstorming, TDD, planos etc.) são opcionais: use quando o tamanho
  ou o risco da tarefa justificar, não por padrão. Isso prevalece sobre a instrução do plugin de sempre usá-las.
- **Respostas curtas:** comece pelo resultado; sem narrar passos nem repetir o que está no diff.
- **Explique o código:** ao entregar código, diga em linguagem simples o que mudou, por que essa abordagem
  e por qual arquivo começar a ler. Prefira a solução mais simples de entender.

## Testes e gate

- **Não remova nem afrouxe asserções ou testes para fazer o gate passar.** Se um teste estiver
  errado, corrija-o explicando o motivo na descrição do PR.
- Prefira corrigir a causa a silenciar um linter.
- Corrigir `react-hooks/exhaustive-deps` muda quando o efeito roda: entenda o efeito antes. Se o array
  é incompleto de propósito, refatore (ref, evento) em vez de silenciar.
- Uma falha de leitura nunca autoriza repetir uma gravação; escritas usam `X-Operation-Id`.
- Em `api/`, aplique as skills pertinentes de `samber/cc-skills-golang` (ex.: `golang-database`).
- Em `web/`, novo par de cores entra em `test:contrast`.
  Mês e categoria pertencem a `useMonthly`; rascunho não é cache nem estado persistido.

## Comandos (da raiz; exigem `make`, `go`, `node`, `pwsh`)

- Setup: `make setup` (`BROWSER=0` pula o Chromium) ou só a web: `npm ci --prefix web`.
- Gate completo, igual ao CI: `make check` (= `ci-go ci-web ci-repo`).
- Gate incremental (só áreas alteradas): `make check-changed` (ou `node scripts/check-changed.mjs --dry-run`).
- Só a web: `make ci-web` (prettier, ESLint com 0 avisos, `tsc`, Vitest com cobertura, `vite build`).
- Web, no dia a dia (em `web/`): `npm run lint`, `npm run format`, `npm test`, `npm run test:watch`.
- Go: `go -C api test ./...`, `go -C api vet ./...`; integração só compilando:
  `go -C api vet -tags=integration ./...`.
- Com Docker e a stack Supabase local: `make integration`, `make test-sql`, `make smoke`,
  `make test-web`, `make test-web-stage2`, `make test-web-signup` (`ci-integration`, `ci-e2e` no CI).
- CSP no navegador: `make test-web-csp` (exige Chromium; sem Docker nem Supabase).
- Contraste de tema: `npm --prefix web run test:contrast`.
- Mensagens de commit: `npm run lint:commits -- --from <base> --to <head>` (o job `commits` do PR roda esse comando).
- Lint Go e pré-PR local: `make lint-go`, `make lint-ps`, `make lint-commits`, `make pre-pr` (`check` + `lint-ps` + `lint-commits`).
- Imagem de deploy (exige Docker): `make ci-container` (build do `Dockerfile` + smoke da origem única).
- Windows: com `core.autocrlf=true`, `gofmt -l` acusa CRLF; use checkout LF para `.go`
  (já forçado pelo `.gitattributes`).

## Definição de pronto

1. `make check` verde (só documentação: `scripts/check-repo.ps1`).
2. Testes novos para o que mudou (comportamento, não só cobertura).
3. Em mudanças do fluxo financeiro ou da UI, as jornadas E2E afetadas rodadas com a stack local,
   e o que depende de revisão humana registrado no PR.
4. PR com o template preenchido: riscos no topo e, em mudança visual, prints de antes e depois.

## Hooks do Claude Code

`.claude/settings.json` bloqueia `Edit`/`Write` em `supabase/migrations/` e `supabase/tests/` (`PreToolUse`: `.claude/hooks/pre-tool-guard.mjs`) e formata/corrige o arquivo editado (`PostToolUse`: `gofmt`, `prettier`, `eslint --fix`).
O `Stop` roda o gate rápido incremental (`.claude/hooks/stop-gate.mjs`), só para o que mudou: em `web/` roda `format:check`, `lint`, `typecheck` e `test` (sem cobertura nem build); em `.go` roda `gofmt -l`, `go vet` (normal e `-tags=integration`), compilação dos testes de integração e `go test ./...`; em `contracts/`, `scripts/`, `supabase/` ou `.claude/hooks/` roda `scripts/check-repo.ps1`. Se o hook devolver falhas,
corrija antes de encerrar as que estão em arquivos que você criou ou alterou; falha em arquivo que você
não tocou (ex.: rascunho não rastreado do usuário) se relata ao usuário, sem editar o arquivo.
