# CI, integração e deploy

Como o código é verificado e publicado. Comandos locais e portas estão no [guia de desenvolvimento](../desenvolvimento.md).

## Regras da `main`

A `main` não aceita push direto nem force push. Toda mudança entra por PR, com o check `ci-ok` verde e mensagens no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/) (validadas pelo commitlint). O CodeQL analisa a `main` em cada push e PR e uma vez por semana.

## Gate de pull request

O workflow [Check](../../.github/workflows/check.yml) roda em `pull_request`, em `push` na `main`, numa agenda diária e por `workflow_dispatch`. Push em outras branches não dispara o Check: o PR já cobre o mesmo commit. A execução mais nova cancela a anterior do mesmo workflow e ref. O token tem só `contents: read`, e o checkout descarta as credenciais. O job `ci-ok` é o único check exigido pela proteção da `main`: exige que `changes` tenha concluído e que todos os outros jobs tenham passado ou sido pulados.

| Job | Verificações |
| --- | --- |
| `changes` | Roda `scripts/ci-changes.mjs` sobre o diff (merge-base do PR até o head, ou `before` até o commit no push da `main`) e decide quais jobs abaixo rodam. |
| `go` | `make ci-go RACE=-race`: formatação, módulos, build, testes com `-race`, cobertura por pacote, vet e golangci-lint. A tag `integration` entra no vet, na compilação dos testes e no lint. Publica JUnit e um resumo dos testes. |
| `web` | `npm ci --prefix web` e `make ci-web`: Prettier, ESLint com 0 avisos, `tsc`, Vitest com cobertura e `vite build`. |
| `repo` | `make ci-repo`: helpers PowerShell e Node, hashes do Supabase (`SHA256SUMS`), sintaxe dos módulos E2E e contrato OpenAPI (Redocly, regras em `scripts/redocly.yaml`). Também roda actionlint e PSScriptAnalyzer (erros). Em PRs, o oasdiff compara o contrato com o merge-base da branch de destino. |
| `windows` | Matriz em `windows-2025`: formatação Go e testes dos helpers. |
| `security` | `make ci-security`: govulncheck e `npm audit` da web com limiar alto. |
| `secrets` | Gitleaks no histórico do checkout, com valores sensíveis ocultos na saída. Roda sempre. |
| `commits` | Commitlint nas mensagens do PR, a partir do merge-base. Roda em todo PR. |
| `container` | `make ci-container`: constrói o `Dockerfile` e roda `scripts/smoke-container.mjs` (detalhes em [Imagem](#imagem)). Sem banco nem Auth reais. |

### O que cada mudança dispara

O mapa fica em [`scripts/ci-changes.mjs`](../../scripts/ci-changes.mjs), com testes em `scripts/ci-changes.test.mjs`. A primeira regra que casa com o arquivo decide, e o resultado é a união dos arquivos do diff. **Arquivo que nenhuma regra conhece liga todos os jobs**, então um caminho novo nunca escapa do gate em silêncio. Ao criar uma pasta ou um tipo de arquivo, inclua a regra e o teste.

| Mudou | Jobs |
| --- | --- |
| Documentação: `docs/`, Markdown fora de `web/`, `assets/readme/`, `.claude/`, template de PR, CODEOWNERS | Nenhum além de `secrets` e `commits`; também não publica |
| `Makefile`, `.gitattributes`, `check.yml`, o próprio classificador, ou caminho desconhecido | Todos |
| Go de produção (`api/cmd`, `api/internal`) | `go`, `windows`, `security`, `container` |
| Testes Go e `api/internal/integration/` | `go`, `windows` |
| `api/go.mod`/`go.sum` · `api/tools.*` · demais de `api/` | `go`, `security`, `container` · `go`, `security` · `go` |
| `web/` que entra na imagem (lista do `.dockerignore`, menos testes) | `web`, `container` |
| `web/package*.json` | `web`, `security`, `container` |
| `web/tests/e2e/`, `web/tests/runners/` | `web`, `repo` |
| Demais de `web/` (testes, configuração de lint e Vitest) | `web` |
| `scripts/` | `repo`, `windows`; mais `container` para `smoke-container.mjs` e `go` para os scripts de cobertura Go |
| `supabase/`, `contracts/`, `package*.json` da raiz, outros arquivos de `.github/` | `repo` |
| `Dockerfile`, `.dockerignore` | `container` |

A agenda diária (05h47 UTC) roda só `security`: vulnerabilidades novas aparecem sem mudança no código. `workflow_dispatch` roda todos os jobs. O CodeQL não usa o filtro, porque a proteção da `main` exige resultado de code scanning em todo PR.

**Versões.** Go vem de `api/go.mod` (toolchain 1.26.12) e Node 22.18.0 é fixado no workflow. Os jobs Go e `security` usam `api/go.sum` e `api/tools.sum` na chave do cache. O cache npm guarda downloads, e cada job instala só o que usa.

**Cobertura Go.** 90% por pacote em `finance`, `receipts` e `httpapi`; 70% nos demais pacotes aplicáveis. A cobertura de `db` é medida no job de integração, contra PostgreSQL.

**Ferramentas Go.** `api/go.mod` resolve as dependências da aplicação. `api/tools.mod` fixa `golangci-lint`, `gotestsum` e `govulncheck` num grafo separado, usado por `go tool -modfile=tools.mod`. O Dependabot não lê `tools.mod`. Para atualizá-lo, rode `go -C api get -tool -modfile=tools.mod <pacote>@<versão>`, depois `make ci-go` e `make ci-security-go`, e versione `api/tools.mod` junto com `api/tools.sum`.

**Dependabot.** Atualizações semanais. Patch e minor vêm agrupados; cada major chega em PR próprio. O CLI do Supabase é atualizado à mão, por causa da guarda de versão em `scripts/local.ps1`.

### Reproduzir o gate

`make check` executa `ci-go`, `ci-web` e `ci-repo`. Com dependências instaladas e caches populados, roda sem Docker nem serviços externos.

```sh
npm ci --prefix web
make check
# Com GCC, para o detector de corridas
CGO_ENABLED=1 make check RACE=-race
```

## Integração e E2E

O workflow [Integração local](../../.github/workflows/integration.yml) roda todo dia às 05h17 UTC e aceita disparo manual. Os jobs não fazem parte do `ci-ok`.

| Alvo | O que prova |
| --- | --- |
| `make ci-integration` | Sobe o Supabase num daemon descartável e roda os testes pgTAP, as provas Go de RLS e HTTP e o smoke HTTP. As provas Go registram a cobertura de `internal/db` por suíte. |
| `make ci-e2e` | Jornadas de navegador no Chromium (principal, Stage 2 e piloto da Carteira) e a confirmação de cadastro com GoTrue e Mailpit. Em falha, publica os diagnósticos do Playwright. |

Cada job tem seu próprio daemon Docker. O wrapper exige que não existam contêineres, volumes nem rede do projeto antes de subir `ez-finance-go`, e tenta parar só esse projeto mesmo se a subida ou os testes falharem. As guardas aceitam os named pipes do Docker Desktop no Windows e `unix:///var/run/docker.sock` no Linux. Recusam overrides de host, TLS e credenciais, e validam o ID imutável, o nome do projeto e os bindings dos contêineres.

Numa stack local já iniciada, as mesmas provas rodam com `make test-sql`, `make integration`, `make smoke` e `make test-web-stage2-pilot`, em sequência. `make test-signup` usa um projeto descartável próprio. O runner lê o status do CLI sem imprimir chaves e entrega a chave administrativa só ao provisionador de fixtures.

## Imagem

O [`Dockerfile`](../../Dockerfile) tem três estágios, com bases fixadas por digest (Node 22.18.0, Go 1.26.12 e `distroless/static-debian13:nonroot`) e atualizadas pelo Dependabot. O runtime leva só `/app/api` e `/app/web`, roda como `65532` e não tem shell. `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` entram como `--build-arg`, então cada ambiente tem sua imagem. O `.dockerignore` é uma lista de permissão: nenhum `.env` entra no contexto.

| Contrato do container | Comportamento |
| --- | --- |
| Porta | `API_ADDR` tem precedência. Sem ele, `PORT` (injetado pelo Cloud Run; a imagem usa `8080` como padrão) abre `0.0.0.0:$PORT`. Sem os dois, a API escuta em `127.0.0.1:8080`. `PORT` inválido aborta a partida. |
| Web | `WEB_DIR=/app/web` liga `server.WithWeb`. `/v1` e `/v1/*` sempre vão ao Chi. Caminhos sem extensão recebem o `index.html` (`no-cache`). Arquivo ausente, inclusive em `/assets/`, dá 404. `/assets/*` existente sai com `immutable`. Fora de `/v1`, só `GET` e `HEAD`. A web envia `X-Content-Type-Options: nosniff` e `X-Frame-Options: DENY`. |
| Cache da API | Todo `/v1` sai com `Cache-Control: no-store`, inclusive o 404/405 do Chi para rotas desconhecidas. |

O smoke do job `container` confere: imagem sem shell e não root, `/v1` sempre na API com `no-store`, fallback da SPA só para navegação, assets com hash imutáveis e `index.html` revalidável. Com `--url <https://serviço>`, o mesmo smoke roda contra um serviço publicado e exige `/v1/ready` = 200.

## Configuração por classe

**Auth publicado.** `web/src/auth/client.ts` aceita, além do Supabase local, só as URLs de `hostedAuthUrls` (projetos de staging e produção), e só no build de produção com chave `sb_publishable_`. URL fora da lista, HTTP, chave anon legada ou chave secreta são recusadas. Incluir ou trocar um projeto é um PR que edita essa lista.

| Classe | Valores e regras |
| --- | --- |
| Públicos no build web | `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` são incorporados ao bundle; mudar exige novo build. Nunca coloque credencial administrativa, senha ou token de sessão em `VITE_*`. |
| Runtime da API, não secretos | `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `API_ADDR`, `WEB_DIR`, `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME`, `TRUSTED_PROXY_HOPS`, `RATE_LIMIT_IP_PER_MIN`, `RATE_LIMIT_IP_BURST`, `RATE_LIMIT_READ_PER_MIN`, `RATE_LIMIT_READ_BURST`, `RATE_LIMIT_WRITE_PER_MIN`, `RATE_LIMIT_WRITE_BURST`. |
| Credencial da API | `DATABASE_URL`, injetada pelo Secret Manager. Login dedicado `NOINHERIT`, membro só de `authenticated`, sem superuser, `BYPASSRLS` nem grants financeiros diretos. Nunca `postgres`, a credencial de migrations ou `service_role`. |
| Credencial de migrations | `MIGRATIONS_DATABASE_URL`, segredo de cada environment, disponível só ao job de migrations. Nunca no runtime da API nem no CI de PR. |
| Identidade de deploy | OIDC/WIF com `ez-deployer`, tokens de curta duração e `id-token: write` só no job de deploy. Sem acesso ao banco nem aos segredos. |

A web usa caminhos relativos `/v1` e é servida na mesma origem da API. Em desenvolvimento, o Vite encaminha `/v1` para `EZ_API_TARGET`. O navegador fala direto com o Supabase Auth; a API verifica a sessão no mesmo projeto e acessa o PostgreSQL com RLS.

## Deploy

Staging e produção são workflows separados, e cada ambiente passa pelo [workflow reutilizável](../../.github/workflows/deploy-environment.yml).

- **[Deploy staging](../../.github/workflows/deploy-staging.yml)** roda depois de cada Check verde de push na `main`, sem aprovação, e também sob demanda (só a partir da `main`). Antes de tudo, exige `ci-ok` verde no commit. Depois compara o commit com o da última execução concluída com sucesso cujo job `Escolher o commit` passou (o SHA fica no título, `Deploy staging <sha>`) e só publica se mudou algo que vai para a imagem ou para o banco: Go e web de produção, manifests de dependências, `Dockerfile`, `.dockerignore`, `supabase/migrations/`, o CLI fixado na raiz, `scripts/smoke-container.mjs` ou os workflows `deploy-staging.yml` e `deploy-environment.yml`. Caso contrário, `staging` é pulado. Um deploy que falhou ou foi recusado não conta, então a mudança volta na próxima comparação. O disparo manual sempre publica.
- **[Deploy production](../../.github/workflows/deploy-production.yml)** só roda à mão, a partir da `main`, com o SHA completo de um commit da `main` (vazio usa o HEAD). Exige `ci-ok` verde, que o commit esteja no histórico da `main` e que `Deploy staging <sha>` tenha concluído com sucesso. Produção não fica mais esperando a cada push: publique quando staging estiver validado.

Nos dois, as migrations só rodam se `supabase/migrations/` mudou desde o último deploy concluído daquele ambiente (ou se não há deploy anterior). A entrada `force_migrations` do disparo manual força a aplicação.

| Job | Identidade | O que faz |
| --- | --- | --- |
| Migrations | Segredo `MIGRATIONS_DATABASE_URL` do environment; sem token do GCP | Confere `SHA256SUMS`, lista as migrations pendentes (`supabase db push --dry-run`) e aplica com o CLI fixado em 2.120.0. |
| Deploy | OIDC/WIF com `ez-deployer` | Constrói a imagem com as variáveis públicas do environment, roda o smoke local, publica no Artifact Registry e cria uma revisão por digest **sem tráfego** (tag `candidate`). Roda o smoke na URL da candidata, move 100% do tráfego para ela, confere a revisão e o digest ativos e repete o smoke no endereço público. |

Cada job de `production` pede aprovação no environment: sem migrations novas, o job de migrations é pulado e o deploy pede uma só; com migrations, pede duas (a das migrations e a do deploy). Se as migrations falharem ou forem recusadas, o deploy não roda. Candidata reprovada no smoke não recebe tráfego, e a revisão anterior continua servindo. A imagem de produção é construída do mesmo SHA, com as variáveis do environment `production`. O serviço roda com `--min-instances 0 --max-instances 1`, porque tanto os comprovantes de PUT/DELETE quanto os buckets do rate limiter ficam na memória do processo.

| Configuração | Onde |
| --- | --- |
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` | Variáveis do repositório |
| `GCP_REGION` | Variável de cada environment: `us-west1` em staging e `us-east4` em produção, perto do pooler do Supabase de cada um. Cada região tem seu repositório `ez-finance` no Artifact Registry. A limpeza diária mantém sempre as 5 imagens mais recentes (para rollback) e apaga as demais após 7 dias. |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Variáveis de cada environment (públicas; vão para o bundle e para a API) |
| `MIGRATIONS_DATABASE_URL` | Segredo de cada environment (usuário `postgres`, Session pooler) |
| `DATABASE_URL` da API | Secret Manager `ez-database-url-<ambiente>`, legível só por `ez-api-<ambiente>` |
| Serviços `ez-finance-staging` e `ez-finance-production` | Criados pelo dono do projeto, com acesso público (`allUsers` como `run.invoker`). O deploy só cria revisões e move tráfego. |

**Rollback:** `gcloud run services update-traffic ez-finance-<ambiente> --region <região do ambiente> --to-revisions <revisão anterior>=100`. O resumo de cada execução registra commit, migrations (aplicadas ou puladas), digest e revisão. Reverter a revisão não reverte migrations: elas precisam ser compatíveis com a versão anterior (expandir, mudar o app, contrair em outro release).

## Limites atuais

- O smoke de deploy cobre roteamento e prontidão, não fluxos financeiros com contas.
- A `DATABASE_URL` não usa `sslmode=verify-full`, e o segredo é lido pela versão `latest`.
- Não há CSP nem varredura de vulnerabilidades da imagem.
- Não há backup automatizado do banco hospedado.
