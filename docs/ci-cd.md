# CI, integração e contrato de deploy

## Gate de pull request

O workflow [Check](../.github/workflows/check.yml) usa `ubuntu-24.04` nos eventos `push`, `pull_request` e `workflow_dispatch`. A execução mais nova cancela a anterior do mesmo workflow/ref. O token tem apenas `contents: read` e o checkout não persiste credenciais. Não há etapa de publicação, uso de secrets do repositório nem provisionamento de Supabase.

A referência é o [audit.yaml do Go-Social no commit `86481b9`](https://github.com/na1tto/go-social/blob/86481b9d9e86d25186263f4ff013363d793fe107/.github/workflows/audit.yaml): verificar dependências, compilar, rodar vet e testar com `-race`. No Ez-Finance essas verificações ficam no Makefile, junto ao gate web e dos helpers. Não foram copiados actions antigos, filtro só em `main` nem instalação de `staticcheck@latest`. Staticcheck, varredura de vulnerabilidades e limite de cobertura não fazem parte deste gate.

### Ferramentas e dependências

- Go vem de `api/go.mod` (1.25.3); o cache de módulos e build usa `api/go.sum`. `make check` roda `go mod download` e `go mod verify` antes dos testes no fluxo sequencial. O cache não substitui a verificação.
- Node 22.18.0 é fixado no workflow. `npm ci --prefix web` instala a árvore de `web/package-lock.json` em toda execução; a action restaura o cache de downloads npm, não `node_modules`. O lockfile da raiz fixa o CLI Supabase 2.120.0, que o gate rápido não instala. A dependência npm do Playwright está no lock web, mas o gate não instala nem inicia Chromium.
- GNU Make, GCC e `pwsh` vêm da [imagem Ubuntu 24.04 do GitHub](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md). O job registra as versões e habilita CGO para `-race`. Os helpers exigem PowerShell 7.2+; nesse gate eles só validam formato, sintaxe e lógica com doubles, sem acionar o Docker.
- O cache vazio requer acesso aos registros npm e Go. Não é um gate offline ponta a ponta. Nenhum cache deve carregar `.env`, DSNs, tokens de usuário ou estado do banco.

Reprodução a partir da raiz, com as ferramentas no PATH (em Git Bash ou Bash no Ubuntu):

```sh
npm ci --prefix web
CGO_ENABLED=1 make check RACE=-race
```

O alvo verifica formatação Go sem reescrever arquivos, integridade dos módulos, sintaxe e comportamento dos helpers, sintaxe do runner web, testes Go sem a tag `integration`, vet/build Go, testes da lógica financeira web, typecheck e bundle Vite. Não prova migrations, RLS real, login real, navegador, proxy publicado ou prontidão em produção.

### Insumos versionados no checkout

O commit de fundação `4c52a4d` versiona os insumos do fluxo local e do gate: `Makefile`, helpers em `scripts/`, manifests/lockfile da raiz, exemplos sem segredos, configuração/migrations/testes de `supabase/` e documentação, além das alterações Go e web. O workflow já estava em `08f1488`. O job usa somente esse conteúdo do checkout e as ferramentas/dependências documentadas. `AGENTS.md` continua ignorado por decisão do projeto e não é dependência do job. Nunca inclua `.env` privados.

```sh
git ls-files -- .github Makefile README.md api/go.mod api/go.sum web/package.json web/package-lock.json scripts supabase package.json package-lock.json docs
git ls-files --others --exclude-standard -- .github Makefile scripts supabase package.json package-lock.json docs
```

### Evidência desta revisão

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

### GitHub Actions executado

Em **2 de dezembro de 2026**, o push autorizado do commit `4c52a4ddfea98902deb0e6f0a2f012113ab8445c` para `main` disparou o workflow Check. A [execução 46801755069](https://github.com/na1tto/Ez-Finance/actions/runs/46801755069) terminou com **success**, assim como o job **Go e web sem banco** e todos os seus passos. O resultado foi lido pela API do GitHub para o SHA exato, e os logs do job também foram conferidos.

Os logs confirmam Go **1.25.3 linux/amd64**, Node **22.18.0**, 26 assertions PowerShell, três testes do contrato smoke, integridade dos módulos Go, testes com `-race`, vet/build, três testes financeiros web, typecheck e bundle Vite. Os passos finais salvaram os caches Go e npm. O audit npm repetiu os três alertas preexistentes; não houve alteração automática de dependências. A prova remota cobre o gate sem banco, não SQL/RLS real, navegador ou deploy. Não promover a integração a gate antes da prova abaixo.

## Integração: job não habilitado

| Prova local | O que verifica | O que falta no Ubuntu |
| --- | --- | --- |
| `make test-sql` | `supabase test db --local`: os dois arquivos pgTAP em `supabase/tests/` exercitam regras, grants/RLS e o UUID de criação; as transações de teste fazem rollback. | CLI 2.120.0 instalado pelo lock da raiz, Docker Linux local, Postgres 17 e migrations em uma stack vazia. O wrapper atual também exige o named pipe do Docker Desktop. |
| `make integration` | RLS via login dedicado e operações HTTP reais de despesa, resumo e CRUD; usa testes Go com tag `integration` e `-count=1`. | Adaptar a guarda compartilhada de `scripts/local.ps1` para o socket Unix do runner, sem aceitar TCP/SSH remotos ou remover checagens do projeto, contêineres, portas e ID imutável. Verificar setup e remoção das fixtures do mesmo run. |
| `make test-web`, `make test-web-stage2` | Chromium com Auth local, Vite, API Go e PostgreSQL. O estágio 2 cobre edição/exclusão, resposta perdida e isolamento cruzado. | Além da guarda PowerShell, adaptar a segunda checagem de named pipe no `.mjs`, usar diretório temporário Linux em vez do fallback `LOCALAPPDATA` e tratar o nome do binário `api.exe` e o encerramento dos filhos de forma portátil. Instalar Chromium e libs com `npm --prefix web exec -- playwright install --with-deps chromium`; validar o contexto persistente com extensão de zoom. |

Antes de habilitar um job separado, demonstrar em Ubuntu limpo: instalar as dependências pelos lockfiles; usar diretório de trabalho explícito do clone e daemon próprio do runner; subir projeto `ez-finance-go` com loopback Auth `55321` e PostgreSQL `55322`, sem vínculo remoto e sem dados prévios; conferir prontidão e histórico, rodar SQL e depois as provas Go e de navegador. Reservar as portas dos serviços e dos cinco listeners do runner de navegador; a sessão web exige Auth local na porta `55321`. Capturar o status do CLI sem imprimi-lo, repassar a chave administrativa **gerada pela stack** somente ao provisionador de fixtures e nunca ao navegador, API ou logs. Usar contas fictícias e logins temporários marcados; verificar ausência das fixtures e encerrar apenas a stack descartável mesmo em caso de falha. Não resetar ou usar um projeto existente. Veja também o [guia local](desenvolvimento.md).

## Contrato do futuro deploy

Veja o [plano de deployment](plano-de-deployment.md) para a topologia proposta, os gates da primeira publicação e o roteiro de reversão.

**O bundle não substitui um servidor de borda.** A web usa caminhos relativos `/v1`. Hoje o Vite usa `EZ_API_TARGET` no proxy de desenvolvimento; em produção, o host HTTPS da web deve servir `web/dist` e encaminhar `/v1/*` à API Go antes do fallback da SPA. Preservar caminho, query, método, status e os headers `Authorization` e `X-Operation-Id`; não cachear tráfego financeiro autenticado. Uma API em outra origem exigiria contrato explícito de URL e CORS — não é o comportamento atual. O navegador acessa o Supabase Auth diretamente; o Go verifica a sessão no mesmo projeto e usa PostgreSQL com RLS.

**Bloqueio de login publicado:** `web/src/auth/client.ts` recusa Auth fora de `127.0.0.1:55321` ou `localhost:55321`. Só definir `VITE_SUPABASE_URL` remota não basta. Antes do primeiro deploy, acordar e testar a validação de uma origem HTTPS autorizada, preservando a rejeição de chaves privilegiadas e a proteção do fluxo local. Configurar o projeto Auth e confirmar o login real em staging. Este trabalho não altera a guarda.

| Classe | Valores e responsabilidade |
| --- | --- |
| Públicos no build web | `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY` (`publishable` ou `anon`) são incorporados ao bundle. Alterá-los exige novo build no modelo atual. Nunca colocar credencial administrativa, senha ou token de sessão em `VITE_*`. |
| Configuração de runtime, não secreta | Na API, `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `API_ADDR`, `DB_MAX_OPEN`, `DB_MAX_IDLE`, `DB_MAX_IDLE_TIME`. Ajustar o bind para o ambiente real e permitir alcance apenas pelo proxy/infra conforme a topologia. Domínio e upstream são config do host/proxy, não `EZ_API_TARGET` no bundle. |
| Credencial da API | `DATABASE_URL` injetada pelo gerenciador de segredos no runtime, com TLS verificado para conexão remota. Login dedicado `NOINHERIT`, membro apenas de `authenticated`, sem superuser, `BYPASSRLS` ou grants financeiros diretos. Não usar `postgres`, credencial de migrations ou `service_role`. |
| Credencial de migrations | Identidade PostgreSQL separada, com só o acesso DDL/requisitos do histórico, disponível exclusivamente ao job de migrations do ambiente aprovado. Se o provedor/CLI ainda exigir token próprio, tratar separadamente. Não colocar no runtime da API ou no CI de PR. |
| Identidade de deploy | Assume permissões mínimas somente para publicar/atualizar os artefatos. Preferir [OIDC com tokens de curta duração](https://docs.github.com/en/actions/concepts/security/openid-connect) se o provedor suportar; restringir confiança a repositório, ref/ambiente e audiência esperados. `id-token: write` só no job autorizado de deploy, nunca neste Check. Sem OIDC, usar credencial segregada, de escopo mínimo e rotacionada. |

### Pendências para CD

1. Escolher host da web, runtime Go e estratégia de empacotamento; definir domínios HTTPS, roteamento, ambiente de staging e configuração Auth. Definir artefatos identificados pelo SHA, com promoção e rollback explícitos. O build do CI não publica nem empacota um release.
2. Preparar ambientes protegidos, identidade de deploy, gerenciador de segredos e acesso de migrations em fluxos separados do CI de PR. Não conceder à identidade de deploy acesso automático ao banco.
3. Executar migrations revisadas e serializadas primeiro em staging; em base existente, seguir [adoção](adocao-base-existente.md), demonstrar backup/restauração, e planejar compatibilidade de schema com a versão anterior. Reverter o artefato não reverte dados ou migrations automaticamente.
4. Validar pelo domínio publicado: `/v1/health` (processo), `/v1/ready` (banco e papel) e login, criação/leitura e isolamento com contas fictícias de staging. O gate local só compila o bundle; o runner local prova o proxy Vite e não o proxy de produção. Documentar monitoração e critérios de rollback antes de promover.
