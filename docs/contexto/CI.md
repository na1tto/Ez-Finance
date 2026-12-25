# CI, integração e deploy

Como o código é verificado e publicado. As regras de segurança para código novo estão em [SEGURANCA.md](SEGURANCA.md). Comandos locais e portas estão no [guia de desenvolvimento](../desenvolvimento.md).

## Regras da `main`

A `main` não aceita push direto nem force push. Toda mudança entra por PR, com o check `ci-ok` verde e mensagens no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/) (validadas pelo commitlint). O CodeQL analisa a `main` em cada push e PR e uma vez por semana.

## Gate de pull request

O workflow [Check](../../.github/workflows/check.yml) roda em `pull_request`, em `push` na `main`, numa agenda diária e por `workflow_dispatch`. Push em outras branches não dispara o Check: o PR já cobre o mesmo commit. A execução mais nova cancela a anterior do mesmo evento e ref; a agenda e o disparo manual não cancelam o push na `main`, de que o deploy depende. O token tem só `contents: read`, e o checkout descarta as credenciais. O job `ci-ok` é o único check exigido pela proteção da `main`: exige que `changes` tenha concluído e que todos os outros jobs tenham passado ou sido pulados. Ele não roda na agenda diária, que só audita dependências.

| Job | Verificações |
| --- | --- |
| `changes` | Roda `scripts/ci-changes.mjs` sobre o diff (merge-base do PR até o head, ou `before` até o commit no push da `main`) e decide quais jobs abaixo rodam. |
| `go` | `make ci-go RACE=-race`: formatação, módulos, build, testes com `-race`, cobertura por pacote, vet e golangci-lint. A tag `integration` entra no vet, na compilação dos testes e no lint. Publica JUnit e um resumo dos testes. |
| `web` | `npm ci --ignore-scripts --prefix web` e `make ci-web`: Prettier, ESLint com 0 avisos, `tsc`, Vitest com cobertura e `vite build`. |
| `web-browser` | Chromium sem Supabase: contraste dos temas, `make test-web-signup` (cadastro com Auth simulado) e `make test-web-csp` (o build servido pela API Go, sem violações da CSP). Roda com as mesmas mudanças do job `web`. |
| `repo` | `make ci-repo`: helpers PowerShell e Node, hashes do Supabase (`SHA256SUMS`), testes dos hooks e das guardas (`scripts/repo-guards.test.mjs`), sintaxe dos módulos E2E e contrato OpenAPI (Redocly, regras em `scripts/redocly.yaml`). Também roda actionlint e PSScriptAnalyzer (erros). Em PRs, o oasdiff compara o contrato com o merge-base da branch de destino; exceções intencionais, uma mudança por linha, ficam em `scripts/oasdiff-err-ignore.txt`. |
| `windows` | Matriz em `windows-2025`: formatação Go e testes dos helpers. |
| `security` | `make ci-security`: govulncheck e `npm audit` da web com limiar alto. |
| `secrets` | Gitleaks no histórico do checkout, com valores sensíveis ocultos na saída. Roda sempre. |
| `commits` | Commitlint nas mensagens do PR, a partir do merge-base. Roda em todo PR. |
| `container` | `make ci-container`: constrói o `Dockerfile`, roda `scripts/smoke-container.mjs` e varre a imagem com o Grype (detalhes em [Imagem](#imagem)). Sem banco nem Auth reais. |

### O que cada mudança dispara

O mapa fica em [`scripts/ci-changes.mjs`](../../scripts/ci-changes.mjs), com testes em `scripts/ci-changes.test.mjs`. A primeira regra que casa com o arquivo decide, e o resultado é a união dos arquivos do diff. **Arquivo que nenhuma regra conhece liga todos os jobs**, então um caminho novo nunca escapa do gate em silêncio. Ao criar uma pasta ou um tipo de arquivo, inclua a regra e o teste.

| Mudou | Jobs |
| --- | --- |
| Documentação: `docs/`, Markdown fora de `web/`, `assets/readme/`, `.claude/`, template de PR, CODEOWNERS | Nenhum além de `secrets` e `commits`; também não publica |
| `Makefile`, `.gitattributes`, `check.yml`, o próprio classificador, ou caminho desconhecido | Todos |
| Go de produção (`api/cmd`, `api/internal`) | `go`, `windows`, `security`, `container` |
| `api/internal/server/web*.go` (serve a web e define a CSP) | Os do Go de produção, mais `web` e `web-browser` |
| Testes Go e `api/internal/integration/` | `go`, `windows` |
| Arquivo não Go em `api/cmd` ou `api/internal` (pode entrar por `go:embed`) | `go`, `container` |
| `api/certs/` (CA do banco) | `container` |
| `api/go.mod`/`go.sum` · `api/tools.*` · demais de `api/` | `go`, `security`, `container` · `go`, `security` · `go` |
| `web/` que entra na imagem (lista do `.dockerignore`, menos testes) | `web`, `container` |
| `web/package*.json` | `web`, `security`, `container` |
| `web/tests/e2e/`, `web/tests/runners/` | `web`, `repo` |
| Demais de `web/` (testes, configuração de lint e Vitest) | `web` |
| `scripts/` | `repo`, `windows`; mais `container` para `smoke-container.mjs` e `scan-image.mjs`, e `go` para os scripts de cobertura Go |
| `supabase/`, `contracts/`, `package*.json` da raiz, outros arquivos de `.github/` | `repo` |
| `Dockerfile`, `.dockerignore` | `container` |

A agenda diária (05h47 UTC) roda só `security`: vulnerabilidades novas aparecem sem mudança no código (a imagem só é varrida quando o job `container` roda). `workflow_dispatch` roda todos os jobs. O CodeQL não usa o filtro, porque a proteção da `main` exige resultado de code scanning em todo PR.

**Versões.** Go vem de `api/go.mod` (toolchain 1.26.12) e Node 22.18.0 é fixado no workflow. Os jobs Go e `security` usam `api/go.sum` e `api/tools.sum` na chave do cache. O cache npm guarda downloads, e cada job instala só o que usa, sempre com `npm ci --ignore-scripts` (nenhum pacote dos lockfiles precisa de script de instalação no Linux ou no Windows).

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

O [`Dockerfile`](../../Dockerfile) tem três estágios, com bases fixadas por digest (Node 22.18.0, Go 1.26.12 e `distroless/static-debian13:nonroot`) e atualizadas pelo Dependabot. O runtime leva só `/app/api`, `/app/web` e `/app/certs/supabase-ca.crt`, roda como `65532` e não tem shell. `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` entram como `--build-arg`, então cada ambiente tem sua imagem. O `.dockerignore` é uma lista de permissão: nenhum `.env` entra no contexto.

| Contrato do container | Comportamento |
| --- | --- |
| Porta | `API_ADDR` tem precedência. Sem ele, `PORT` (injetado pelo Cloud Run; a imagem usa `8080` como padrão) abre `0.0.0.0:$PORT`. Sem os dois, a API escuta em `127.0.0.1:8080`. `PORT` inválido aborta a partida. |
| Web | `WEB_DIR=/app/web` liga `server.WithWeb`. `/v1` e `/v1/*` sempre vão ao Chi. Caminhos sem extensão recebem o `index.html` (`no-cache`). Arquivo ausente, inclusive em `/assets/`, dá 404. `/assets/*` existente sai com `immutable`. Fora de `/v1`, só `GET` e `HEAD`. |
| Cabeçalhos da web | CSP com `default-src 'self'`, `script-src 'self'`, `object-src 'none'` e `frame-ancestors 'none'`; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`. |
| Cabeçalhos da API | CSP `default-src 'none'; frame-ancestors 'none'`, `nosniff` e `Referrer-Policy: no-referrer`. Em HTTPS, web e API enviam também `Strict-Transport-Security`. |
| Cache da API | Todo `/v1` sai com `Cache-Control: no-store`, inclusive o 404/405 do Chi para rotas desconhecidas. |

O smoke do job `container` confere: imagem sem shell e não root, CA do banco presente e igual à do repositório (o container sobe com `sslmode=verify-full`), `/v1` sempre na API com `no-store`, os cabeçalhos acima, fallback da SPA só para navegação, assets com hash imutáveis e `index.html` revalidável. Com `--url <https://serviço>`, o mesmo smoke roda contra um serviço publicado e exige `/v1/ready` = 200.

Depois do smoke, o job `container` varre a imagem com o [Grype](https://github.com/anchore/grype) (`scripts/scan-image.mjs`) e falha em vulnerabilidade HIGH ou CRITICAL que já tenha correção. O scanner é fixado por digest nesse script; o Dependabot não o atualiza, então suba a versão à mão.

### CA do banco

[`api/certs/supabase-ca.crt`](../../api/certs/supabase-ca.crt) é o certificado **público** da raiz do Supabase; não há chave privada no repositório.

| Campo | Valor |
| --- | --- |
| Nome | `CN=Supabase Root 2021 CA` (autoassinado) |
| Validade | 28/04/2021 a 26/04/2031 |
| SHA-256 do arquivo (LF) | `700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7` |
| SHA-256 do certificado | `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA` |

Origem, conferida em 21/12/2026 com arquivos idênticos: o [download oficial do Supabase](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) e `apps/cli-go/internal/gen/types/templates/prod-ca-2021.crt` na tag `v2.120.0` de [supabase/cli](https://github.com/supabase/cli). A cadeia dos poolers em `us-west-2` e `us-east-1` valida com ela, inclusive o nome do host. Ao trocar a CA (antes de 2031, ou se o Supabase mudar a raiz), atualize o arquivo, esta tabela e `scripts/repo-guards.test.mjs`, e publique antes que o banco passe a usar a nova.

## Configuração por classe

**Auth publicado.** `web/src/auth/client.ts` aceita, além do Supabase local, só as URLs de `hostedAuthUrls` (projetos de staging e produção), e só no build de produção com chave `sb_publishable_`. URL fora da lista, HTTP, chave anon legada ou chave secreta são recusadas. Incluir ou trocar um projeto é um PR que edita essa lista.

| Classe | Valores e regras |
| --- | --- |
| Públicos no build web | `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` são incorporados ao bundle; mudar exige novo build. Nunca coloque credencial administrativa, senha ou token de sessão em `VITE_*`. |
| Runtime da API, não secretos | `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `API_ADDR`, `WEB_DIR`, `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME`, `TRUSTED_PROXY_HOPS`, `RATE_LIMIT_IP_PER_MIN`, `RATE_LIMIT_IP_BURST`, `RATE_LIMIT_READ_PER_MIN`, `RATE_LIMIT_READ_BURST`, `RATE_LIMIT_WRITE_PER_MIN`, `RATE_LIMIT_WRITE_BURST`. |
| Credencial da API | `DATABASE_URL`, injetada pelo Secret Manager. Login dedicado `NOINHERIT`, membro só de `authenticated`, sem superuser, `BYPASSRLS` nem grants financeiros diretos. Nunca `postgres`, a credencial de migrations ou `service_role`. |
| Credencial de migrations | `MIGRATIONS_DATABASE_URL`, segredo de cada environment, disponível só ao job de migrations. Nunca no runtime da API nem no CI de PR. |
| Identidade de deploy | OIDC/WIF com `ez-deployer` (conta única), tokens de curta duração e `id-token: write` só no job de deploy. Sem acesso ao banco nem aos segredos. |

A web usa caminhos relativos `/v1` e é servida na mesma origem da API. Em desenvolvimento, o Vite encaminha `/v1` para `EZ_API_TARGET`. O navegador fala direto com o Supabase Auth; a API verifica a sessão no mesmo projeto e acessa o PostgreSQL com RLS.

## Deploy

Staging e produção são workflows separados, e cada ambiente passa pelo [workflow reutilizável](../../.github/workflows/deploy-environment.yml).

- **[Deploy staging](../../.github/workflows/deploy-staging.yml)** roda depois de cada Check verde de push na `main`, sem aprovação, e também sob demanda (só a partir da `main`). Antes de tudo, `scripts/require-ci-ok.mjs` exige, para o SHA exato, uma execução do `check.yml` concluída com sucesso, por push ou disparo manual na `main`, com o job `ci-ok` verde; a agenda diária não conta, e erro da API do GitHub recusa o deploy. Depois compara o commit com o da última execução concluída com sucesso cujo job `Escolher o commit` passou (o SHA fica no título, `Deploy staging <sha>`) e só publica se mudou algo que vai para a imagem ou para o banco: Go e web de produção, manifests de dependências, `Dockerfile`, `.dockerignore`, `supabase/migrations/`, o CLI fixado na raiz, `scripts/smoke-container.mjs` ou os workflows `deploy-staging.yml` e `deploy-environment.yml`. Caso contrário, `staging` é pulado. Um deploy que falhou ou foi recusado não conta, então a mudança volta na próxima comparação. O disparo manual sempre publica. Execuções puladas, como a do Check agendado, ficam fora da fila `deploy-staging` e não cancelam um deploy à espera.
- **[Deploy production](../../.github/workflows/deploy-production.yml)** só roda à mão, a partir da `main`, com o SHA completo de um commit da `main` (vazio usa o HEAD). Exige o mesmo `ci-ok`, que o commit esteja no histórico da `main` e que `Deploy staging <sha>` tenha concluído com sucesso. Produção não fica mais esperando a cada push: publique quando staging estiver validado.

Nos dois, as migrations só rodam se `supabase/migrations/` mudou desde o último deploy concluído daquele ambiente (ou se não há deploy anterior). A entrada `force_migrations` do disparo manual força a aplicação.

| Job | Identidade | O que faz |
| --- | --- | --- |
| Migrations | Segredo `MIGRATIONS_DATABASE_URL` do environment; sem token do GCP | Exige `DATABASE_URL_SECRET_VERSION`, confere `SHA256SUMS` (e recusa `.sql` fora da lista), sem cache npm nem telemetria, lista as migrations pendentes (`supabase db push --dry-run`) e aplica com o CLI fixado em 2.120.0. `scripts/push-migrations.mjs` tira a senha da URL e a passa ao CLI por `PGPASSWORD`, fora dos argumentos, com máscara própria no log. |
| Deploy | OIDC/WIF com `ez-deployer` | Exige `DATABASE_URL_SECRET_VERSION`, constrói a imagem com as variáveis públicas do environment, roda o smoke local, publica no Artifact Registry e cria uma revisão por digest **sem tráfego** (tag `candidate`). Roda o smoke na URL da candidata, move 100% do tráfego para ela, confere a revisão e o digest ativos e repete o smoke no endereço público. Ao final, com sucesso ou falha, remove a tag `candidate`; se a remoção falhar, a execução falha. |

Cada job de `production` pede aprovação no environment: sem migrations novas, o job de migrations é pulado e o deploy pede uma só; com migrations, pede duas (a das migrations e a do deploy). Se as migrations falharem ou forem recusadas, o deploy não roda. Candidata reprovada no smoke não recebe tráfego, e a revisão anterior continua servindo. A imagem de produção é construída do mesmo SHA, com as variáveis do environment `production`. O serviço roda com `--min-instances 0 --max-instances 1`, porque tanto os comprovantes de PUT/DELETE quanto os buckets do rate limiter ficam na memória do processo. Cada revisão usa `--timeout 30 --concurrency 80 --memory 512Mi --cpu 1`.

| Configuração | Onde |
| --- | --- |
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` | Variáveis do repositório |
| `GCP_REGION` | Variável de cada environment: `us-west1` em staging e `us-east4` em produção, perto do pooler do Supabase de cada um. Cada região tem seu repositório `ez-finance` no Artifact Registry. A limpeza diária mantém sempre as 5 imagens mais recentes (para rollback) e apaga as demais após 7 dias. |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Variáveis de cada environment (públicas; vão para o bundle e para a API) |
| `DATABASE_URL_SECRET_VERSION` | Variável de cada environment: número da versão de `ez-database-url-<ambiente>` |
| `MIGRATIONS_DATABASE_URL` | Segredo de cada environment (usuário `postgres`, Session pooler) |
| `DATABASE_URL` da API | Secret Manager `ez-database-url-<ambiente>`, legível só por `ez-api-<ambiente>` |
| Serviços `ez-finance-staging` e `ez-finance-production` | Criados pelo dono do projeto, com acesso público (`allUsers` como `run.invoker`). O deploy só cria revisões e move tráfego. |

**Rollback:** `gcloud run services update-traffic ez-finance-<ambiente> --region <região do ambiente> --to-revisions <revisão anterior>=100`. O resumo de cada execução registra commit, migrations (aplicadas ou puladas), digest e revisão. Reverter a revisão não reverte migrations: elas precisam ser compatíveis com a versão anterior (expandir, mudar o app, contrair em outro release).

## Configuração de segurança fora do repositório

O que o dono do projeto ajusta à mão no GCP, no Supabase e no GitHub. Os nomes de menus e opções mudam com o tempo; o que não pôde ser verificado daqui está marcado como **a confirmar**. Troque `<ambiente>` por `staging` ou `production`, e faça tudo nos dois.

**Obrigatório antes do merge que traz estas mudanças** (o merge já dispara o deploy de staging): passos 1 a 4. Sem a variável do passo 3, o deploy falha logo no começo, sem mexer em nada. Os demais passos podem vir depois, mas antes de dados reais; o passo 8 só depois do deploy.

### Banco: Secret Manager e GitHub Environments

A ordem importa. A revisão no ar lê o segredo como `latest` e não tem o arquivo da CA: uma versão nova, com `sslrootcert`, a derrubaria na próxima partida. Por isso ela é presa na versão atual primeiro.

1. **Prender a revisão no ar na versão atual.** Veja o número da versão ativa (chame de N) com `gcloud secrets versions list ez-database-url-<ambiente> --project <projeto>`. Depois:

   ```sh
   gcloud run services update ez-finance-<ambiente> --project <projeto> --region <região> \
     --update-secrets DATABASE_URL=ez-database-url-<ambiente>:N
   gcloud run services describe ez-finance-<ambiente> --project <projeto> --region <região> \
     --format 'value(status.latestCreatedRevisionName)'
   gcloud run services update-traffic ez-finance-<ambiente> --project <projeto> --region <região> \
     --to-revisions <revisão mostrada acima>=100
   ```

   *Verifique:* `/v1/ready` responde 200 e a revisão ativa mostra o segredo na versão N.

2. **Criar a versão nova do segredo.** No console do Secret Manager, em `ez-database-url-<ambiente>`, "Nova versão", com a mesma URL de hoje terminando em `?sslmode=verify-full&sslrootcert=/app/certs/supabase-ca.crt` (mantenha os outros parâmetros, se houver, com `&`). Cole no console, não no terminal, para a senha não ficar no histórico. A API nova recusa outra forma. *Verifique:* a versão N+1 está habilitada. Mantenha a N habilitada enquanto alguma revisão que sirva de rollback depender dela: depois do primeiro deploy novo, a anterior ainda usa a N. Só a desative quando houver uma segunda revisão nova com a N+1; antes disso, o rollback por tráfego não funciona.

3. **Informar a versão ao deploy.** GitHub → Settings → Environments → `<ambiente>` → variável `DATABASE_URL_SECRET_VERSION` = N+1 (só o número). *Verifique:* a variável aparece no environment, não nas variáveis do repositório. A cada troca de senha: nova versão, atualizar a variável e publicar.

4. **Migrations com `verify-full`.** No mesmo environment, troque o segredo `MIGRATIONS_DATABASE_URL` para ter `sslmode=verify-full&sslrootcert=api/certs/supabase-ca.crt` na query: depois de `?`, ou de `&` se a URL já tiver query. Se já houver um `sslmode`, substitua-o: o job exige exatamente um de cada e falha antes de conectar. O caminho é relativo à raiz do checkout, onde o job roda o CLI (testado com o CLI 2.120.0 em Linux: aceita a CA certa e recusa CA errada, nome de host errado e arquivo ausente). A senha precisa estar codificada (percent-encoding). *Verifique:* no primeiro deploy de cada ambiente depois do merge, o passo `Listar as migrations pendentes` conecta e lista `20261222024504_security_hardening.sql`, e o seguinte a aplica. Não precisa de `force_migrations`: o workflow roda as migrations sozinho quando `supabase/migrations/` mudou desde o último deploy concluído do ambiente, e um deploy que falhou não conta. Use `force_migrations` só para rodar o job sem essa mudança, por exemplo para testar uma credencial trocada depois; aí o `dry-run` deve dizer que não há nada pendente.

Depois disso, um commit **anterior** a esta mudança não pode mais ser publicado pelo workflow (não tem a CA). Para voltar, use o rollback de tráfego, e só para revisões presas numa versão do segredo que funcione nelas.

### GCP: federação de identidade (WIF)

A conta de deploy continua única, com as mesmas variáveis de repositório.

5. **Conferir quem pode assumir a conta de deploy.**

   ```sh
   gcloud iam workload-identity-pools providers describe <valor de WIF_PROVIDER> \
     --format 'yaml(attributeCondition,attributeMapping)'
   gcloud iam service-accounts get-iam-policy <valor de DEPLOY_SERVICE_ACCOUNT>
   ```

   *Verifique:* só o repositório `na1tto/Ez-Finance` entra, e só nos environments `staging` e `production`, usando o assunto imutável emitido pelo GitHub (`repo:na1tto@133920450/Ez-Finance@1480178156:environment:<ambiente>`, confirmado via API OIDC em 2026-12-25). Não pode haver `principalSet` que libere o pool inteiro ou qualquer branch.

### Supabase (projetos de staging e produção)

6. No painel de cada projeto:
   - **Data API:** desligar (a API fala direto com o PostgreSQL). *Verifique:* login continua funcionando e `https://<ref>.supabase.co/rest/v1/` não devolve dados.
   - **Authentication → cadastro:** "Allow new users to sign up" desligado. *Verifique:* tentar cadastrar um e-mail novo é recusado.
   - **Authentication → e-mail:** ligar "Secure password change" (**a confirmar** o nome) e, se o painel oferecer, exigir a senha atual para trocar de senha (**a confirmar** se existe). *Verifique:* a opção continua ligada ao recarregar a página.
   - **Senhas vazadas:** ligar a proteção contra senhas vazadas, se o plano oferecer (indisponível no plano Free atual; registrado em Limites atuais).
   - **Database → SSL:** ligar "Enforce SSL on incoming connections". *Verifique:* `/v1/ready` segue 200.

7. **Antes de dados reais**, repita o passo 6 sempre que criar um projeto novo.

8. **Template de confirmação (após publicar a web que lê o fragmento e configurar SMTP próprio).** Em Authentication → Email Templates → Confirm signup, o link deve ser `{{ .SiteURL }}/auth/callback#token_hash={{ .TokenHash }}&type=email`. Sem SMTP personalizado, o Supabase mantém o template padrão (registrado em Limites atuais). *Verifique:* o link recebido numa conta de teste tem `#` e confirma o cadastro.

### GitHub

9. Em Settings → Actions → General:
   - exigir actions fixadas por SHA completo ("Require actions to be pinned to a full-length commit SHA"). *Verifique:* o próximo Check e o próximo deploy passam.
   - "Fork pull request workflows": exigir aprovação para **todos** os contribuidores externos.

10. Em Settings → Environments → `production`, desmarcar "Allow administrators to bypass configured protection rules". *Verifique:* um deploy de produção fica esperando aprovação, sem botão para pular.

## Limites atuais

- O smoke de deploy cobre roteamento e prontidão, não fluxos financeiros com contas.
- Conta de deploy única por decisão do dono (2026-12-21); a aprovação de production existe só no GitHub, não no GCP.
- Não há backup automatizado do banco hospedado.
- Proteção contra senhas vazadas do Supabase Auth indisponível no plano Free (conferido em 2026-12-25).
- Template `Confirm signup` permanece no modo padrão do Supabase enquanto não há SMTP personalizado configurado; sem impacto com o cadastro aberto desligado, e a web aceita o token na query de forma transitória até configurar SMTP e aplicar o passo 8.
