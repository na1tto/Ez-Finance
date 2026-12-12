# CI, integração e contrato de deploy

## Gate de pull request

O workflow [Check](../.github/workflows/check.yml) executa em `push`, `pull_request` e `workflow_dispatch`. A execução mais nova cancela a anterior do mesmo workflow/ref. O token tem `contents: read` e o checkout descarta as credenciais. O check `ci-ok` exige sucesso dos jobs Go, web, repositório, Windows, segurança, segredos e container.

| Job | Verificações |
| --- | --- |
| `go` | `make ci-go RACE=-race` verifica formatação, módulos, build, testes e vet. A tag `integration` entra no vet, na compilação dos testes e no golangci-lint. O job publica JUnit e um resumo dos resultados. |
| `web` | Instala o lockfile de `web/` com `npm ci --prefix web` e executa `make ci-web`. |
| `repo` | `make ci-repo` valida helpers, hashes Supabase, sintaxe dos módulos E2E e o contrato OpenAPI (Redocly, regras em `scripts/redocly.yaml`). O job também roda actionlint e PSScriptAnalyzer (erros). Em PRs, oasdiff e Commitlint usam o merge-base com a branch de destino. |
| `windows` | A matriz roda a formatação Go e os testes dos helpers no Windows. |
| `security` | `make ci-security` roda govulncheck e o audit npm da web com limiar alto. |
| `secrets` | Gitleaks verifica o histórico obtido no checkout e oculta valores sensíveis da saída. |
| `container` | `make ci-container` constrói a imagem do `Dockerfile` e roda `scripts/smoke-container.mjs`: imagem sem shell e não root, `/v1` (inclusive rotas desconhecidas) sempre na API com `no-store`, fallback da SPA só para navegação, assets com hash imutáveis e `index.html` revalidável. Sem banco nem Auth reais. |

O workflow lê a versão Go de `api/go.mod` (toolchain 1.26.12). Os jobs Go e segurança incluem `api/go.sum` e `api/tools.sum` na chave do cache. O Node 22.18.0 é fixado no workflow. O cache npm guarda downloads e cada job instala as dependências de que precisa. Go testa cobertura por pacote: 90% em `finance`, `receipts` e `httpapi`, 70% nos demais pacotes aplicáveis. `db` tem cobertura medida no job de integração com PostgreSQL.

O módulo `api/go.mod` resolve as dependências da aplicação. `api/tools.mod` fixa `golangci-lint` v2.11.4, `gotestsum` v1.13.0 e `govulncheck` v1.10.0 em um grafo separado. Os comandos `go tool -modfile=tools.mod` usam esse grafo para executar as ferramentas. Use `make ci-security-go` para verificar somente as vulnerabilidades da API.

O atualizador Go do Dependabot lê `go.mod` e `go.sum`. Atualize `tools.mod` manualmente com `go -C api get -tool -modfile=tools.mod <pacote-do-comando>@<versão>`, rode `make ci-go` e `make ci-security-go` e versione `api/tools.mod` com `api/tools.sum`. [Implementação do atualizador Go](https://github.com/dependabot/dependabot-core/blob/main/go_modules/lib/dependabot/go_modules/file_fetcher.rb)

`make check` executa `ci-go`, `ci-web` e `ci-repo`. Com dependências já instaladas e caches populados, o gate rápido roda sem Docker ou serviços externos. Caches vazios exigem acesso aos registros de dependências.

```sh
npm ci --prefix web
make check
# Opcional, com GCC para o detector de corridas
CGO_ENABLED=1 make check RACE=-race
```


### Insumos versionados no checkout

O commit de fundação `4c52a4d` versiona os insumos do fluxo local e do gate: `Makefile`, helpers em `scripts/`, manifests/lockfile da raiz, exemplos sem segredos, configuração/migrations/testes de `supabase/` e documentação, além das alterações Go e web. O workflow já estava em `08f1488`. O job usa somente esse conteúdo do checkout e as ferramentas/dependências documentadas. `AGENTS.md` continua ignorado por decisão do projeto e não é dependência do job. Nunca inclua `.env` privados.

```sh
git ls-files -- .github Makefile README.md api/go.mod api/go.sum api/tools.mod api/tools.sum web/package.json web/package-lock.json scripts supabase package.json package-lock.json docs
git ls-files --others --exclude-standard -- .github Makefile scripts supabase package.json package-lock.json docs
```

### Evidência da fundação do CI

Os resultados da fundação também estão registrados no [relatório histórico de prova](historico/prova-fundacao-engenharia.md).

| Ambiente / comando | Resultado |
| --- | --- |
| Ubuntu 24.04 local (WSL x86-64), cópia isolada dos arquivos rastreados mais os candidatos necessários, sem `.env` ou `node_modules` | Go 1.25.3, Node 22.18.0/npm 10.9.3, PowerShell 7.6.10, Make 4.3 e GCC 13.3.0. `npm ci --prefix web` e `CGO_ENABLED=1 make check RACE=-race` passaram com caches vazios; `npm ci --prefix web --offline` reinstalou do cache local e o gate passou de novo. |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.11 .github/workflows/check.yml` | Passou: validação semântica do YAML do Actions. Os três SHAs do workflow também foram conferidos contra as tags nos repositórios oficiais. |
| Windows/Git Bash: `CGO_ENABLED=1 make check RACE=-race` | Passou com as dependências web já instaladas. |
| `go -C api vet -tags=integration ./...` e `go -C api test -tags=integration -run '^$' ./...` | Passaram no Ubuntu; só análise e compilação, sem executar testes com fixtures. |
| Ubuntu: `npm ci` na raiz, `node node_modules/supabase/dist/supabase.js --version` | Instalação passou e retornou `2.120.0`. O dry-run `npm --prefix web exec -- playwright install --dry-run --with-deps chromium` apontou 36 pacotes de sistema faltantes nessa imagem local; não instalou nem abriu Chromium. |
| Windows: `make test-sql`, `make integration`, `make test-web` | Os três pararam antes de criar fixtures: Docker Desktop não respondeu no named pipe; o socket Docker do WSL também não respondeu. |

O gate passou, mas `npm --prefix web audit` online reportou três alertas nas dependências atuais: `postcss-selector-parser` (moderado), `source-map-js` e `vite` (altos). A reinstalação offline não valida advisories. Revisar os alertas separadamente antes de publicar; esta revisão não alterou lockfiles.

### Primeira execução no GitHub Actions

Em **2 de dezembro de 2026**, o push autorizado do commit `4c52a4ddfea98902deb0e6f0a2f012113ab8445c` para `main` disparou o workflow Check. A [execução 46801755069](https://github.com/na1tto/Ez-Finance/actions/runs/46801755069) terminou com **success**, assim como o job **Go e web sem banco** e todos os seus passos. O resultado foi lido pela API do GitHub para o SHA exato, e os logs do job também foram conferidos.

Os logs confirmam Go **1.25.3 linux/amd64**, Node **22.18.0**, 26 assertions PowerShell, três testes do contrato smoke, integridade dos módulos Go, testes com `-race`, vet/build, três testes financeiros web, typecheck e bundle Vite. Os passos finais salvaram os caches Go e npm. O audit npm repetiu os três alertas preexistentes; não houve alteração automática de dependências. A prova remota cobre o gate sem banco, não SQL/RLS real, navegador ou deploy. Não promover a integração a gate antes da prova abaixo.

## Integração e E2E

O workflow [Integração local](../.github/workflows/integration.yml) roda diariamente às 05h17 UTC e aceita disparo manual. Os jobs ficam fora de `ci-ok` durante a observação das execuções.

| Alvo | Prova |
| --- | --- |
| `make ci-integration` | Sobe o Supabase no daemon descartável, roda os testes pgTAP, as provas Go de RLS e HTTP e o smoke HTTP. As provas Go registram a cobertura de `internal/db` por suíte. |
| `make ci-e2e` | Roda as jornadas principal, Stage 2 e piloto Wallet no Chromium, seguidas da confirmação de cadastro com GoTrue e Mailpit. Quando uma jornada de navegador falha, o job publica os diagnósticos gerados pelo Playwright. |

Cada job do GitHub tem seu próprio daemon local. O wrapper exige ausência de contêineres, volumes e rede do projeto antes de subir `ez-finance-go` e tenta parar apenas esse projeto mesmo se a inicialização ou os testes falharem. As guardas aceitam os named pipes do Docker Desktop no Windows e `unix:///var/run/docker.sock` no Linux. Elas rejeitam overrides de host/TLS/credenciais e continuam validando o ID imutável, o nome do projeto e os bindings dos contêineres.

Para reproduzir as provas numa stack local que já está rodando, use `make test-sql`, `make integration`, `make smoke` e `make test-web-stage2-pilot` sequencialmente. A prova `make test-signup` usa um projeto descartável independente. O runner verifica o status do CLI sem imprimir as chaves e entrega a chave administrativa só ao provisionador de fixtures. Confira as portas e veja o [guia local](desenvolvimento.md).


Na validação local, Windows e Ubuntu 24.04 no WSL passaram os 63 testes pgTAP e as quatro suítes Go. No WSL também passaram o smoke HTTP e as jornadas Chromium principal, Stage 2 e piloto Wallet, incluindo o zoom de 200%. Uma página de teste separada confirmou a geração do screenshot e do arquivo de trace. As provas limparam as fixtures e mantiveram a stack compartilhada saudável.

Ainda falta observar a primeira execução dos jobs em runners descartáveis do GitHub. Essa execução cobre a subida e a parada pelo wrapper de CI, o cadastro real em projeto separado e o upload dos artefatos em falha.

## Contrato do deploy

Veja o [plano de deployment](plano-de-deployment.md) para a topologia proposta, os gates da primeira publicação e o roteiro de reversão.

**Imagem (pronta, sem publicação).** O [`Dockerfile`](../Dockerfile) tem três estágios com bases fixadas por digest (Node 22.18.0, Go 1.26.12 e `distroless/static-debian13:nonroot`) e atualizadas pelo Dependabot. O runtime leva só `/app/api` e `/app/web`, roda como `65532` e não tem shell. As variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` entram como `--build-arg`, o que gera uma imagem por ambiente. O `.dockerignore` é uma lista de permissão, e nenhum `.env` entra no contexto.

| Contrato do container | Comportamento |
| --- | --- |
| Porta | `API_ADDR` tem precedência. Sem ele, `PORT` (injetado pelo Cloud Run; a imagem traz `8080` como padrão) abre `0.0.0.0:$PORT`. Sem os dois, a API mantém `127.0.0.1:8080`. `PORT` inválido aborta a partida. |
| Web | `WEB_DIR=/app/web` liga `server.WithWeb`: `/v1` e `/v1/*` sempre chegam ao Chi; caminhos sem extensão recebem o `index.html` (`no-cache`); arquivos ausentes e qualquer coisa em `/assets/` ausente dão 404; `/assets/*` existente sai com `immutable`. Só `GET` e `HEAD` fora de `/v1`. `X-Content-Type-Options: nosniff` e `X-Frame-Options: DENY` na web. |
| Cache da API | Todo `/v1` sai com `Cache-Control: no-store`, inclusive o 404/405 do Chi para rotas desconhecidas. |

Ainda falta: a CSP com `connect-src` restrito à origem e ao Supabase exato, e a varredura da imagem por vulnerabilidades.

**O bundle não substitui um servidor de borda.** A web usa caminhos relativos `/v1`. Hoje o Vite usa `EZ_API_TARGET` no proxy de desenvolvimento; em produção, o host HTTPS da web deve servir `web/dist` e encaminhar `/v1/*` à API Go antes do fallback da SPA. Preservar caminho, query, método, status e os headers `Authorization` e `X-Operation-Id`; não cachear tráfego financeiro autenticado. Uma API em outra origem exigiria contrato explícito de URL e CORS — não é o comportamento atual. O navegador acessa o Supabase Auth diretamente; o Go verifica a sessão no mesmo projeto e usa PostgreSQL com RLS.

**Auth publicado:** `web/src/auth/client.ts` aceita, além do Supabase local, só as URLs de `hostedAuthUrls` (projetos de staging e produção), e só no build de produção com chave `sb_publishable_`. Uma URL fora da lista, HTTP, chave anon legada ou chave secreta continuam recusadas. Incluir ou trocar um projeto é um PR que edita essa lista.

| Classe | Valores e responsabilidade |
| --- | --- |
| Públicos no build web | `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` (`publishable` ou `anon`) são incorporados ao bundle. Alterá-los exige novo build no modelo atual. Nunca colocar credencial administrativa, senha ou token de sessão em `VITE_*`. |
| Configuração de runtime, não secreta | Na API, `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `API_ADDR`, `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME`. Ajustar o bind para o ambiente real e permitir alcance apenas pelo proxy/infra conforme a topologia. Domínio e upstream são config do host/proxy, não `EZ_API_TARGET` no bundle. |
| Credencial da API | `DATABASE_URL` injetada pelo gerenciador de segredos no runtime, com TLS verificado para conexão remota. Login dedicado `NOINHERIT`, membro apenas de `authenticated`, sem superuser, `BYPASSRLS` ou grants financeiros diretos. Não usar `postgres`, credencial de migrations ou `service_role`. |
| Credencial de migrations | Identidade PostgreSQL separada, com só o acesso DDL/requisitos do histórico, disponível exclusivamente ao job de migrations do ambiente aprovado. Se o provedor/CLI ainda exigir token próprio, tratar separadamente. Não colocar no runtime da API ou no CI de PR. |
| Identidade de deploy | Assume permissões mínimas somente para publicar/atualizar os artefatos. Preferir [OIDC com tokens de curta duração](https://docs.github.com/en/actions/concepts/security/openid-connect) se o provedor suportar; restringir confiança a repositório, ref/ambiente e audiência esperados. `id-token: write` só no job autorizado de deploy, nunca neste Check. Sem OIDC, usar credencial segregada, de escopo mínimo e rotacionada. |

## Deploy

O workflow [Deploy](../.github/workflows/deploy.yml) roda depois de cada Check verde de push na `main`, e também sob demanda (só a partir da `main`). Antes de qualquer passo, ele exige que o commit tenha `ci-ok` verde. Cada ambiente passa pelo [workflow reutilizável](../.github/workflows/deploy-environment.yml), primeiro `staging` e, se tudo passar, `production`.

| Job | Identidade | O que faz |
| --- | --- | --- |
| Migrations | segredo `MIGRATIONS_DATABASE_URL` do environment; sem token do GCP | Confere `SHA256SUMS`, lista as pendentes (`supabase db push --dry-run`) e aplica com o CLI fixado em 2.120.0. |
| Deploy | OIDC/WIF com `ez-deployer` (sem acesso ao banco nem aos segredos) | Constrói a imagem com as variáveis públicas do environment, roda o smoke local, publica no Artifact Registry e cria uma revisão por digest **sem tráfego** (tag `candidate`). Roda o smoke na URL da candidata (com `/v1/ready` = 200), move 100% do tráfego para ela, confere a revisão e o digest ativos e repete o smoke no endereço público. |

Cada job de `production` pede aprovação no environment; um deploy de produção pede duas aprovações: a das migrations e depois a do deploy. Uma candidata reprovada no smoke não recebe tráfego: a revisão anterior continua servindo. A imagem de produção é construída do mesmo SHA, com as variáveis do environment `production`.

| Configuração | Onde |
| --- | --- |
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` | Variáveis do repositório |
| `GCP_REGION` | Variável de cada environment: `us-west1` em staging e `us-east4` em produção, perto do pooler do Supabase de cada um. Cada região tem seu repositório `ez-finance` no Artifact Registry, com limpeza automática: as 5 imagens mais recentes são sempre mantidas (rollback), e as demais são apagadas após 7 dias. A limpeza roda uma vez por dia. |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Variáveis de cada environment (públicas; vão para o bundle e para a API) |
| `MIGRATIONS_DATABASE_URL` | Segredo de cada environment (usuário `postgres`, Session pooler) |
| `DATABASE_URL` da API | Secret Manager `ez-database-url-<ambiente>`, legível só por `ez-api-<ambiente>` |
| Serviços `ez-finance-staging` e `ez-finance-production` | Criados uma vez pelo dono do projeto, com acesso público (`allUsers` como `run.invoker`); o deploy só cria revisões e move tráfego. |

**Rollback:** `gcloud run services update-traffic ez-finance-<ambiente> --region <região do ambiente> --to-revisions <revisão anterior>=100`. O resumo de cada execução registra commit, digest e revisão. Reverter a revisão não reverte migrations: elas precisam ser compatíveis com a versão anterior (expandir → mudar o app → contrair em outro release).

### Pendências para CD

1. Smoke real em staging com contas sintéticas (login, criar, repetir POST com `X-Operation-Id`, consultar, editar, excluir e isolamento), além do smoke de roteamento atual.
2. `sslmode=verify-full` com a CA do Supabase na `DATABASE_URL`, e versão explícita do segredo em vez de `latest`.
3. CSP e varredura da imagem.
4. Backup diário cifrado e restauração demonstrada antes de dados financeiros reais; ver [plano de deployment](plano-de-deployment.md).
