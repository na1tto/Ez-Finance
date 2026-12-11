# Plano: resolver as pendências do CI e montar uma pipeline CI/CD robusta

> Base: o diagnóstico em [CI.md](CI.md). Cada item abaixo cita o ponto fraco que resolve (`#n` da seção 3 do `CI.md`).
> Alvo de deploy: o já decidido em [docs/plano-de-deployment.md](docs/plano-de-deployment.md) (Cloud Run + Artifact Registry + Supabase).

## Princípios

1. **Gate que bloqueia.** Nada entra na `main` sem PR e sem o check `ci-ok` verde.
2. **Nada novo de ruim, enquanto a dívida antiga é paga.** Cada linter entra já bloqueando; a dívida existente é corrigida no mesmo PR ou, quando grande, isolada por baseline explícita com data para zerar.
3. **O que roda no CI roda local com o mesmo comando.** Toda verificação é um alvo `make`; o workflow só chama `make`. O agente de IA executa exatamente o que o CI vai cobrar.
4. **Ferramentas fixadas.** Versões em `go.mod` (`tool`), `package-lock.json` e SHAs de actions, sem `@latest`.
5. **Feedback no momento do erro.** Hooks locais e anotações no PR, não um log de 2.000 linhas.

## Pipeline alvo

```mermaid
flowchart LR
    pr["PR"] --> fast
    subgraph fast["ci.yml · jobs paralelos · ~5 min"]
        direction TB
        go["go<br/>gofmt · golangci-lint<br/>test -race + cobertura<br/>compila integration"]
        web["web<br/>prettier · eslint · tsc estrito<br/>vitest + cobertura · build"]
        repo["repo<br/>actionlint · PSScriptAnalyzer<br/>test-helpers · SHA256SUMS<br/>oasdiff · commitlint · gitleaks"]
        sec["security<br/>govulncheck · npm audit"]
        integ["integration<br/>Supabase no runner<br/>pgTAP · integration · smoke"]
        e2e["e2e<br/>Playwright"]
    end
    fast --> ok{"ci-ok<br/>(único check obrigatório)"}
    ok --> merge["merge na main<br/>(protegida)"]
    merge --> img["build da imagem<br/>por digest"]
    img --> stg["deploy staging<br/>+ smoke real"]
    stg --> appr{"aprovação manual<br/>(environment)"}
    appr --> prod["deploy produção<br/>+ health/ready"]
    cron["noturno"] -.-> integ & e2e
    codeql["codeql.yml · dependabot"] -.-> pr
```

O job agregador `ci-ok` (`needs:` de todos os outros, falha se qualquer um falhar ou for pulado) é o **único** check exigido na proteção da `main`. Assim, adicionar ou remover jobs não exige mexer na configuração de proteção.

| Job | Comando | Bloqueia merge | Entra na fase |
| --- | --- | --- | --- |
| `go` | `make ci-go` | sim | F1 |
| `web` | `make ci-web` | sim | F2 |
| `repo` | `make ci-repo` | sim | F0 → F6 |
| `security` | `make ci-security` | sim (high/crítica alcançável) | F4 |
| `integration` | `make ci-integration` | primeiro só noturno, depois sim | F5 |
| `e2e` | `make ci-e2e` | primeiro só noturno, depois sim | F5 |
| `codeql` | workflow próprio | não (alerta na aba Security) | F4 |
| `deploy` | workflow próprio, só na `main` | — | F7 |

---

## Fases

Tamanho: **P** = até meio dia · **M** = 1 a 2 dias · **G** = 3 dias ou mais. Cada fase é um PR, ou poucos PRs, revisável sozinho.

### F0: estancar (P), sem dependências

| Entrega | Resolve |
| --- | --- |
| Corrigir `make test-sql` (`@('test','db','--local')`) e, no `test-helpers`, testar os argumentos que **cada** tarefa do `dev.ps1` passa ao CLI, com `Invoke-LocalSupabase` mockado. | #7, #8 |
| `make check` passa a incluir `go vet -tags=integration`, `go test -tags=integration -run '^$'`, `sha256sum -c supabase/SHA256SUMS` e `node --check web/tests/e2e/*.mjs`. | #9, #11, #19 |
| Workflow ganha o job `ci-ok` agregador, ainda com o job atual. | base para #1 |
| **Proteção da `main`** (ação sua, nas configurações do GitHub): PR obrigatório, `ci-ok` obrigatório, branch atualizada, sem push direto, regra valendo para admins. | #1 |
| `AGENTS.md` enxuto **versionado**: estrutura, regras rígidas, comandos e "pronto = `make check` verde". `CLAUDE.md` vira só `@AGENTS.md`. | #4 da seção 4 |
| `.github/pull_request_template.md` com checklist e `CODEOWNERS` para `contracts/`, `supabase/` e `.github/`. | #2 |

**Pronto quando:** `make test-sql` passa local, um PR de teste com push direto é recusado, e um PR com `ci-ok` vermelho não pode ser mergeado.

### F1: Go sob lint (M), depois de F0

| Entrega | Resolve |
| --- | --- |
| `golangci-lint` como `tool` no `api/go.mod`; `.golangci.yml` versionado com o conjunto da seção 6 do `CI.md`, mais `depguard` codificando as regras de import do `AGENTS.md`. | #3, #18 |
| Corrigir os **42 achados de produção**: `errcheck` em `Close`/`Rollback`, `errchkjson`, `nilnil` (sentinela para "auth desligada"), quebrar `auth.New` e `Verifier.Verify` (complexidade), docs de exportados. Nos testes: corrigir `errcheck`; `gocognit` desligado só para `_test.go`. | #3 |
| Cobertura com mínimo por pacote (script lendo `go test -coverprofile`): `finance`, `receipts` e `httpapi` ≥ 90%, demais ≥ 70%. `db` e `env` saem da conta até F5. | #12 |
| Job `go` no workflow chamando `make ci-go`. | #23 |

**Pronto quando:** `golangci-lint run` está em 0 achados, e um PR que remove um `if err != nil` ou importa `db` em `httpapi` fica vermelho.

### F2: web sob lint e tipos estritos (M), depois de F0

| Entrega | Resolve |
| --- | --- |
| ESLint flat config versionado (`typescript-eslint` strictTypeChecked, `react-hooks`, `jsx-a11y`, `react/no-multi-comp`, `max-lines: 200`, restrição de imports para `ui/` e `finance/model/`). Regras puramente de estilo, como `no-confusing-void-expression`, ficam desligadas com justificativa no próprio arquivo. | #4, #18 |
| Corrigir os achados relevantes: 2 `exhaustive-deps`, 2 de promise, 3 `deprecated`, 2 `no-multi-comp` (extrair componentes), a11y. Os `no-unsafe-*` são resolvidos em F3. | #4 |
| `tsconfig`: `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, com os 6 casos corrigidos. | #5 |
| Prettier com `--check`. A reformatação inicial vai num commit isolado, registrado em `.git-blame-ignore-revs`. | #14 da seção 4 |
| Job `web` chamando `make ci-web`. | #23 |

**Pronto quando:** `eslint` e `tsc` estão em 0 erros, e um PR com `useEffect` sem dependência ou promise solta fica vermelho.

### F3: testes de comportamento na web (G), depois de F2

| Entrega | Resolve |
| --- | --- |
| Vitest + Testing Library (migrar os 2 testes `node:test`). | #10 |
| Validação em runtime das respostas (`valibot` ou `zod`) em `finance/api.ts` e `auth/client.ts`, com schemas derivados do `contracts/openapi.yaml`. Elimina os 44 `no-unsafe-*`, que passam a erro no ESLint. | #7 da seção 4 |
| Testes para `api.ts`, `editor/mutation.ts` (idempotência, `X-Operation-Id`, perda de resposta), `useTransactionEditor`, `useSession`, `useMonthly` e `useBalanceCount`. | #10 |
| Property tests com `fast-check` em `normalizeTransaction`/`money`, e `FuzzXxx` em Go para parsing de valor e data. | #13 |
| Cobertura mínima na web (começar em 70% das linhas de `src/finance` e `src/auth`) e comentário de cobertura de diff no PR. | #12 |

**Pronto quando:** apagar uma linha de lógica de `mutation.ts` quebra um teste, e o threshold está ativo no CI.

### F4: segurança e dependências (P/M), independente

| Entrega | Resolve |
| --- | --- |
| Atualizar o Go para o último patch da 1.26 (`go 1.26` + diretiva `toolchain` no `go.mod`); CI e dev passam a usar a mesma versão. | #15 |
| `chi` ≥ v5.3.0; correção do `vite` (`npm audit fix`, validado pelo build e pelo E2E). | #14 |
| `govulncheck` e `npm audit --audit-level=high` no job `security` (`govulncheck` como `tool`). | #14 |
| `dependabot.yml` (gomod, npm raiz e web, github-actions; semanal e agrupado) e `codeql.yml` (Go + JS/TS). | #16 |
| `gitleaks` no job `repo`. | #17 |

**Pronto quando:** `govulncheck` está em 0 alcançáveis, `npm audit` em 0 altas, e o Dependabot abriu o primeiro PR.

### F5: integração e E2E no CI (G), depois de F0

| Entrega | Resolve |
| --- | --- |
| Portar as guardas para Linux (lacunas já listadas em `docs/ci-cd.md`): endpoint Docker por socket Unix sem aceitar host remoto, checagem do named pipe no `.mjs`, diretório temporário, nome do binário sem `.exe`, encerramento portátil dos processos filhos. Coberto pelo `test-helpers`. | #7, #22 |
| Job `integration`: `supabase start` no runner, `test-sql`, `integration`, `smoke`, com fixtures limpas e `supabase stop` mesmo em falha. | #7, #9 |
| Job `e2e`: Chromium do Playwright com cache, jornadas `test-web`, `stage2`, `pilot` e `signup`; traces e screenshots como artefato em caso de falha. | #7, #11 |
| Rodar **noturno** por 2 semanas, medir a taxa de flakes, e então tornar obrigatório no `ci-ok`. | — |
| Cobertura de `db` medida com `-coverpkg` nos testes de integração. | #12 |

**Pronto quando:** reintroduzir o bug do `test-sql` deixa o `ci-ok` vermelho.

### F6: completar o gate do repositório (P), depois de F0

| Entrega | Resolve |
| --- | --- |
| `actionlint`, `PSScriptAnalyzer`, `spectral lint` e `oasdiff breaking` (contra o merge-base) no job `repo`. | #6, #21 |
| `commitlint` em PRs (Conventional Commits, mensagens em português). | #20 |
| Matriz `windows-latest` só para `format`, `test-helpers` e testes unitários web (o ambiente do dev). | #22 |
| Resultados em JUnit com anotações no PR e step summary com cobertura. | #23 |

### F7: CD (G), depois de F4 e F5, e das decisões de infraestrutura

Segue o roteiro P0 de `docs/plano-de-deployment.md`:

| Entrega |
| --- |
| `Dockerfile` multi-stage (bases pinadas por digest, usuário não root, só binário e estáticos) e a rota da SPA na composição HTTP, com testes de roteamento. Smoke do container no CI. |
| Workflow `deploy.yml` disparado na `main` após `ci-ok`: build e push da imagem para o Artifact Registry por digest, autenticação por **OIDC/Workload Identity Federation** (sem chave estática), `id-token: write` só nesse job. |
| Environment `staging`: deploy por digest, depois `/v1/health`, `/v1/ready` e o smoke real com contas sintéticas. |
| Environment `production` com **aprovação manual**, imagem de produção construída do mesmo SHA e rollback por revisão do Cloud Run, documentado e ensaiado. |
| Job de migrations separado, com identidade própria e serializado, rodando antes do deploy da API. |

**Bloqueado por:** projeto GCP com faturamento e alertas, projetos Supabase de staging e produção, segredos no Secret Manager. Ou seja, decisões e acessos seus.

### F8: guardrails para agentes (P), junto com F1 e F2

| Entrega | Resolve |
| --- | --- |
| Hooks do Claude Code versionados em `.claude/settings.json`: `PostToolUse` em `Edit`/`Write` roda `gofmt`/`prettier`/`eslint --fix` no arquivo editado; `Stop` roda `make check-fast` e devolve as falhas ao agente. | #15, #16 da seção 4 |
| `AGENTS.md` com a regra explícita: "não remover nem afrouxar asserção ou teste para fazer o gate passar; se o teste estiver errado, explique no PR". `CODEOWNERS` em `**/*_test.go` e `web/tests/` para mudanças em testes pedirem atenção. | #15 da seção 4 |
| Consolidar regras duplicadas entre `ARCHITECTURE.md`, `DESIGN.md` e `AGENTS.md`: o `AGENTS.md` aponta, não repete. | #17 da seção 4 |

---

## Ordem sugerida

```
F0 ──┬── F1 ──┐
     ├── F2 ──┼── F3
     ├── F6   │
     ├── F4 ──┼── F7 (após decisões de infra)
     └── F5 ──┘
F8 acompanha F1/F2
```

F0 vem primeiro e é pequeno. F1, F2, F4 e F6 são independentes e podem andar em paralelo. F5 é o maior risco técnico (portabilidade dos scripts) e deve começar cedo.

## Status da implementação (10/12/2026)

Implementado no PR #11 (merge em `3a7f1f4`) e no PR #16. A frente de infra foi feita por GPT-6.2-Sol e a frente web e de agentes por Claude Sonnet 5.5; a integração e a revisão ficaram com o orquestrador.

| Fase | Estado | Evidência na árvore integrada |
| --- | --- | --- |
| F0 | Feita, **exceto a proteção da `main`** (ação do dono) | `test-sql` corrigido, com teste dos argumentos; reintroduzir o bug faz o `test-helpers` falhar. `ci-ok` agregador. `AGENTS.md` versionado, template de PR, `CODEOWNERS`. |
| F1 | Feita | golangci-lint com 0 achados; cobertura por pacote acima dos mínimos; ferramentas em `api/tools.mod`, sem afetar as dependências de runtime. |
| F2 | Feita | ESLint 0 erros e 0 avisos, Prettier, `tsconfig` estrito; arquivos grandes divididos por responsabilidade, com o mesmo DOM. |
| F3 | Feita | 154 testes Vitest; cobertura de linhas 91% (`auth`) e 98% (`finance`); valibot nas respostas; property tests; mutação de `mutation.ts` quebra 7 testes. |
| F4 | Feita | Go 1.26.0 + toolchain go1.26.12, chi v5.5.0, vite 6.4.6; `govulncheck` e `npm audit` zerados; Dependabot; gitleaks; CodeQL na `main`. |
| F5 | Feita | `integration.yml` (noturno e manual, fora do `ci-ok`). Windows, WSL e runner do GitHub verdes ([run 48666323599](https://github.com/na1tto/Ez-Finance/actions/runs/48666323599)): pgTAP (63), integração, smoke e jornadas. A primeira execução hospedada revelou o `go` duplicado no PATH, corrigido no PR #16. |
| F6 | Feita | actionlint, PSScriptAnalyzer, Redocly (substituiu o Spectral, que pesava 242 pacotes), oasdiff, commitlint, JUnit dos testes Go, matriz `windows-2025`. |
| F7 | No ar (11/12/2026) | Empacotamento feito: `Dockerfile` distroless não root, SPA em `server.WithWeb`, contrato `PORT`, `no-store` em todo `/v1` e job `container` no `ci-ok`. Regiões nos EUA, por ambiente (staging `us-west1` + `us-west-2`; produção `us-east4` + `us-east-1`). Infra criada (GCP `ez-finance-511001`, Supabase staging e produção, environments). `deploy.yml` com migrations, candidata sem tráfego, smoke e aprovação de produção; allowlist HTTPS do Auth. Primeiro deploy em 11/12/2026 ([run 48869974517](https://github.com/na1tto/Ez-Finance/actions/runs/48869974517)): staging e produção com `/v1/health` e `/v1/ready` = 200. Pendente: smoke com contas sintéticas, `verify-full`, CSP e backup. |
| F8 | Feita | Hooks do Claude Code em `.claude/settings.json`: formatação no `PostToolUse` e gate rápido no `Stop`, que devolve as falhas ao agente. |

Próximos passos: configurar a proteção da `main` exigindo `ci-ok`; após 2 semanas de execuções noturnas sem flakes, incluir `integration` e `e2e` no `ci-ok`; decidir a infraestrutura da F7.

## Decisões

| # | Tema | Decisão (10/12/2026) |
| --- | --- | --- |
| 1 | Instruções do agente | **Versionar um `AGENTS.md` enxuto** como fonte única; o `CLAUDE.md` local só aponta para ele (F0). |
| 2 | Proteção da `main` | **PR obrigatório + `ci-ok` obrigatório**, sem push direto e sem exigir aprovação humana (mantenedor único). |
| 3 | Dívida dos linters | **Corrigir dentro da própria fase**: cada linter só entra no gate com o código zerado. |
| 4 | CD | Região: EUA, por ambiente, com API e banco na mesma costa: staging em Oregon (Cloud Run `us-west1`, Supabase `us-west-2`), produção na Virgínia (`us-east4`, `us-east-1`). |
