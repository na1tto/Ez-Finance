# Ez Finance Web

## Etapa 2 · Receitas e manutenção de lançamentos

**Etapa 2 concluída na stack local.** O [contrato](docs/specs/etapa-2-crud-web.md) acrescenta `POST /v1/incomes` e `GET`, `PUT` e `DELETE /v1/transactions/{id}`. O formulário Jade cria e edita ambos os tipos, exige confirmação para excluir e mantém o mês e a categoria selecionados. Veja a [matriz de aceite e as capturas](docs/validacoes/etapa-2-web.md).

Para executar a regressão Etapa 1 seguida da prova Etapa 2, com o Supabase local já em execução, use PowerShell em `web/`:

```powershell
$env:EZ_WEB_TEST_STAGE2 = '1'
# Opcional: use cinco portas livres se os serviços manuais já estiverem rodando.
$env:EZ_WEB_TEST_PORTS = '55173,55174,55175,58080,58082'
pwsh -NoProfile -File tests/stage1-local.ps1
```

## Etapa 1 · Entrar, lançar e conferir na Web

Em `http://127.0.0.1:5173/`, entre com uma conta fictícia confirmada do Supabase **local**. Na tela **Resumo mensal**, selecione o período e, no formulário **Nova despesa**, informe descrição, valor `35,90`, data do período (hoje ou anterior) e categoria. O resumo usa o mesmo recorte para a lista e os três totais. O diagnóstico público da Etapa 0 continua em `http://127.0.0.1:5173/diagnostico`, sem depender do Auth.

### Rodar a prova completa

Inicie a stack local do checkout Expo com as migrations existentes (passo 1 de [Iniciar no PowerShell](#iniciar-no-powershell)). Deixe livres as portas `5173–5175`, `8080` e `8082`. Com Go, Node 22.18+, Docker Desktop e PowerShell 7.2+:

```powershell
cd C:\Go\ez-finance\web
npm ci
node --test tests/finance.test.mjs
npm run typecheck
npm run build
npx playwright install chromium
pwsh -NoProfile -File tests/stage1-local.ps1
```

O runner compila a API sem modificá-la, abre o Vite e o Chromium, e cria duas contas fictícias confirmadas e um login PostgreSQL efêmero `NOINHERIT`, membro de `authenticated`, sem `BYPASSRLS`. A chave de serviço é usada apenas para preparar e remover as contas locais; o Vite e a API recebem somente a chave pública. O final confirma a remoção das contas (404), dos lançamentos e do papel. Opcional: defina `EZ_WEB_TEST_SCREENSHOTS` com um diretório fora do checkout para salvar as capturas. Se o processo for encerrado à força, anote o identificador impresso e confira a limpeza somente das contas `ez-web-{a,b}-<ID>@example.com` marcadas com `app_metadata.web_fixture = <ID>` e do papel `ez_web_<ID>` com comentário igual ao ID. Não faça reset do banco.

Para reprodução manual, veja [Iniciar no PowerShell](#iniciar-no-powershell).

### Resultado da validação local — 29/11/2026

| Cenário | Resultado observado |
| --- | --- |
| Login, criação e reload | Senha incorreta gerou feedback; conta A entrou no mês vazio, criou `Almoço de teste` por `201` e viu um lançamento, receitas **R$ 0,00**, despesas **R$ 35,90** e saldo **-R$ 35,90**. A sessão, a linha e os totais foram confirmados após recarregar. |
| Resposta de gravação perdida | Em outro mês vazio, o runner deixou o `POST` gravar (`201`) e descartou a resposta. O envio em andamento bloqueou novas submissões e o formulário reteve os dados. A repetição enviou corpo idêntico, incluindo o UUID, recebeu `200` e exibiu uma única despesa de **R$ 35,90**. |
| Logout, troca e atraso | O diálogo permitiu continuar editando ou descartar. Logout limpou a sessão persistida e chegou à outra aba. A conta B abriu sem rascunho, filtro ou lançamento de A. Uma resposta mensal real de A, entregue deliberadamente depois da entrada de B, não alterou a tela. |
| Estados do resumo | Carregamento sem totais, vazio confirmado, erro com recorte anterior identificado, nova tentativa bem-sucedida e filtro por categoria conferidos no navegador. |
| Responsividade e teclado | Chromium em **320×720** e **1280×900**, foco visível, Tab, Enter, Escape e zoom real de navegador de **200%**, sem rolagem horizontal. Capturas com dados fictícios; leitor de tela e outros navegadores não exercitados. |
| Diagnóstico local | Health/ready pelo proxy: normal `200 ok`/`200 ready`; banco indisponível `200 ok`/`503 unavailable`; destino inacessível `500`/`500`, sem corpo de status. Os três estados correspondentes foram confirmados na página. |
| Checks e limpeza | `typecheck`, `build` e três testes de domínio passaram. Fixtures removidas e verificadas; nenhuma divergência observada na API para os cenários testados. |

A primeira tela segue o tratamento Jade claro, a marca textual `EZ$` e a Manrope do checkout Expo (referências M01 e F01 para hierarquia de entrada e saldo; nenhum asset de mockup copiado). Os arquivos locais da fonte e os avisos Manrope OFL e Radix MIT acompanham a Web. Login Google, cadastro, edição/exclusão e gráficos não fazem parte desta entrega.

## Etapa 1 · Consulta mensal (`GET /v1/monthly`)

Envie o Bearer do usuário e `month=YYYY-MM` (de `0001-01` a `9999-12`). O filtro `categoryId` é opcional e aceita as categorias de receita e despesa do OpenAPI. A resposta não é paginada: a lista vem em ordem decrescente por data e UUID. Os totais em centavos são calculados a partir das mesmas linhas lidas sob `WithIdentity`; um recorte vazio retorna `items: []` e totais zerados.

Para reproduzir no PowerShell 7.2+ com a stack Supabase **local** do Expo em execução e as migrations existentes aplicadas:

```powershell
cd C:\Go\ez-finance\api
go test ./...
go vet ./...
go vet -tags=integration ./...
pwsh -NoProfile -File testdata/rls.ps1 -Monthly
pwsh -NoProfile -File testdata/rls.ps1 -Expenses
```

`-Monthly` executa `TestLocalSupabaseMonthly` com duas contas fictícias do Auth e um login PostgreSQL efêmero sem `BYPASSRLS`. A prova cobre isolamento, fronteiras do mês, filtro, ordenação e totais antes e depois de uma inserção concorrente. Se for interrompida, encerre primeiro o runner e repita o comando com `-Monthly -CleanupRun <ID-impresso>`. Execute `-Expenses` separadamente para a regressão do POST.

## Etapa 1 · Criar despesa (`POST /v1/expenses`)

Use o Bearer do usuário e configure `DATABASE_URL` com um login dedicado `NOINHERIT`, membro apenas de `authenticated`, sem privilégios diretos nas tabelas financeiras e sem `BYPASSRLS`. Não use a credencial administrativa exibida pelo Supabase CLI para o POST. O dono vem da sessão verificada e é aplicado por `WithIdentity` na transação.

`/v1/ready` verifica o papel e o contexto de RLS exigidos pela gravação. Se retornar `503` com `unsafe_database_role` ou `database_role_permission_denied` no log da API, não use `postgres`: reinicie com o login dedicado ou com o launcher local abaixo. Com `ready` em `200`, use **Tentar salvar novamente** no formulário aberto, sem recarregar a página, para manter o UUID original.

Envie um UUID estável por intenção de criação. O POST retorna `201` na criação e `200` se o UUID e os campos normalizados coincidirem com uma despesa do próprio usuário. UUID alheio ou dados divergentes retornam somente `409 {"code":"conflict"}`.

Para reproduzir no PowerShell 7.2+ com a stack **local** do Expo e as migrations existentes aplicadas:

```powershell
cd C:\Go\ez-finance\api
go test ./...
go vet ./...
go vet -tags=integration ./...
pwsh -NoProfile -File C:/Go/ez-finance/api/testdata/rls.ps1 -Expenses
```

O script executa `go test -tags=integration -count=1 -run '^TestLocalSupabaseExpenses$' -v ./cmd/api` com duas contas fictícias e um login efêmero. A prova descarta uma resposta após o commit e observa duas inserções concorrentes aguardando a mesma transação no PostgreSQL. Nos dois casos, verifica uma única linha para o dono e nenhuma visível à outra conta. O script confirma a remoção das fixtures sem exibir tokens ou senhas. Se for interrompido, encerre primeiro o runner e use o mesmo comando com `-CleanupRun <ID-impresso>`.

## Etapa 1 · Verificação da sessão Supabase

Para configurar o verificador da API, use a URL base e a chave pública (`PUBLISHABLE_KEY` ou `ANON_KEY` legada) do mesmo projeto Supabase, conforme [Iniciar no PowerShell](#iniciar-no-powershell). Não use `SERVICE_ROLE_KEY` na configuração da API.

`Verify` usa o contexto da requisição e um prazo de 2 segundos no bootstrap, não segue redirecionamentos e obtém o UUID exclusivamente de `GET /auth/v1/user`. `ErrInvalidSession` corresponde a `401 invalid_session`; `ErrUnavailable`, a `503 unavailable`. As rotas de diagnóstico não chamam o verificador. Sem as duas variáveis, a API ainda pode iniciar para diagnóstico; uma requisição ao POST com Bearer bem formado recebe `503`. Configuração parcial ou inválida é rejeitada no bootstrap.

Para reproduzir a prova de Auth real, com o Docker local e a stack do Expo já iniciada, execute os comandos abaixo no PowerShell. Eles capturam as chaves sem exibi-las. A chave administrativa é usada **somente** pelo teste para criar e remover a conta fictícia; o verificador usa a chave pública e o Bearer real. O teste confirma a remoção por `404`.

```powershell
cd C:\expo\ezfinance\ez-finance
$local = @{}
npx --yes supabase@2.120.0 status -o env | ForEach-Object {
    $entry = [regex]::Match($_, '^(API_URL|PUBLISHABLE_KEY|SERVICE_ROLE_KEY)="([^"]+)"$')
    if ($entry.Success) {
        $local[$entry.Groups[1].Value] = $entry.Groups[2].Value
    }
    $entry = $null
}
if ($LASTEXITCODE -ne 0 -or $local.API_URL -notin @('http://127.0.0.1:54321', 'http://localhost:54321')) {
    throw 'Supabase local indisponível na porta 54321'
}
cd C:\Go\ez-finance\api
try {
    $env:SUPABASE_PUBLIC_KEY = $local.PUBLISHABLE_KEY
    $env:EZ_AUTH_TEST_SERVICE_ROLE_KEY = $local.SERVICE_ROLE_KEY
    go test -tags=integration -count=1 -run '^TestLocalSupabaseSession$' -v ./internal/auth
    if ($LASTEXITCODE -ne 0) { throw 'A prova local de Auth falhou' }
} finally {
    Remove-Item Env:EZ_AUTH_TEST_SERVICE_ROLE_KEY, Env:SUPABASE_PUBLIC_KEY -ErrorAction SilentlyContinue
    $local.Clear()
}
```

## Etapa 1 · Prova de isolamento na conexão PostgreSQL

Com o Supabase **local do Expo** já em execução e as migrations da SPEC-004 aplicadas, execute no PowerShell 7.2 ou superior:

```powershell
cd C:\Go\ez-finance\api
go test ./...
go vet ./...
.\testdata\rls.ps1
```

O script prepara as duas identidades fictícias e um login temporário `ez_rls_probe`, executa `go test -tags=integration -count=1 -v ./internal/db` e limpa as fixtures. Veja no cabeçalho do script como limpar após uma interrupção. Não use `supabase db reset`. Configuração da prova: `127.0.0.1:54322/postgres`, contêiner `supabase_db_ez-finance`, senha efêmera passada em `EZ_RLS_PASSWORD`; não usa `DATABASE_URL`, credenciais humanas nem banco hospedado. O acesso administrativo serve apenas ao ciclo de vida das fixtures, não às asserções.

`WithIdentity` abre uma transação, usa `SET LOCAL ROLE authenticated` e `set_config(..., true)` com o UUID parametrizado. Todo acesso financeiro do callback passa pela mesma `sql.Tx`. A prova compara `pg_backend_pid()` dentro e fora das transações, sem filtro por dono na leitura. O teste comum **não inclui** esta prova: procure `PASS: TestIdentityIsolation` na execução com a tag. Os UUIDs desta prova vêm do próprio teste.

## Etapa 0

**Etapa 0 concluída.** Typecheck e build da web aprovados. Os três cenários de diagnóstico foram validados pelo proxy e na página: operação normal, banco indisponível e falha de comunicação com a API.

Fundação local em `C:\Go\ez-finance`. O aplicativo Expo, os scripts de raiz, a configuração do Supabase e as migrations pertencem ao checkout em `C:\expo\ezfinance\ez-finance`.

| Diretório | Responsabilidade |
| --- | --- |
| `api/` | Processo HTTP Go, rotas Chi e pool PostgreSQL |
| `web/` | Entrada, resumo mensal, formulário de despesa e diagnóstico em React, TypeScript e Vite |
| `contracts/` | Contrato OpenAPI 3.0.3, com operações implementadas e propostas identificadas por tags |

## Iniciar no PowerShell

Pré-requisitos locais: PowerShell 7.2 ou superior (`pwsh`), Go 1.25.3 ou superior, Node 22.18 ou superior com npm, Docker Desktop com engine Linux, acesso às dependências ou caches completos e a configuração de desenvolvimento do Expo. Use três terminais.

**1. Supabase.** Na raiz que contém a configuração existente, inicie a stack caso esteja parada. Portas locais: API/Auth `54321`, PostgreSQL `54322`, Studio `54323`. Consulte a URL do banco e a chave pública no terminal privado e mantenha credenciais fora do histórico e dos arquivos versionados. Para reprodução manual, crie e confirme somente contas fictícias em **Authentication → Users** no Studio local.

```powershell
cd C:\expo\ezfinance\ez-finance
npx --yes supabase@2.120.0 start
npx --yes supabase@2.120.0 status
```

**2. API.** Para desenvolvimento com Docker Desktop, pare a API antiga com Ctrl+C no terminal dela e inicie assim:

```powershell
cd C:\Go\ez-finance\api
pwsh -NoProfile -File start-local.ps1
```

O launcher pede a chave pública do Supabase local se ela não estiver no ambiente e cria um login dedicado só para aquela execução. Não lê nem sobrescreve `api/.env` para escolher a credencial e não altera contas nem lançamentos. Remove apenas o login marcado que criou ao encerrar normalmente; se o processo for morto à força, conserve o nome impresso para identificar o papel residual, sem apagar outros logins.

**Alternativa com um login dedicado já provisionado.** Em `api/.env` (ignorado pelo Git), coloque a linha abaixo e substitua `USUARIO` e `SENHA` pelos dados desse login. Codifique caracteres reservados das credenciais na URL. Não use a credencial administrativa do Supabase CLI.

```dotenv
DATABASE_URL=postgres://USUARIO:SENHA@127.0.0.1:54322/postgres?sslmode=disable&connect_timeout=2
```

A API lê somente `DATABASE_URL` do `.env` do diretório atual, como valor literal e sem aspas. Se `DATABASE_URL` já estiver definida no ambiente, ela tem precedência. Configure o Auth no ambiente para as rotas financeiras. A API escuta em `127.0.0.1:8080` por padrão; `API_ADDR` altera o bind.

```powershell
cd C:\Go\ez-finance\api
$env:SUPABASE_URL = 'http://127.0.0.1:54321'
$env:SUPABASE_PUBLIC_KEY = Read-Host 'Chave pública local (publishable ou anon)' -MaskInput
go run ./cmd/api
```

**3. Web.** O Vite abre em `http://127.0.0.1:5173/`; o proxy encaminha `/v1` para `http://127.0.0.1:8080` por padrão (`EZ_API_TARGET` permite indicar outra URL). Use a mesma URL e chave pública configuradas na API. Para diagnóstico sem Auth, abra `http://127.0.0.1:5173/diagnostico` e use **Verificar novamente**.

```powershell
cd C:\Go\ez-finance\web
$env:VITE_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:VITE_SUPABASE_PUBLIC_KEY = Read-Host 'Chave pública local (publishable ou anon)' -MaskInput
npm ci
npm run dev
```

Use a mesma origem Web: o SDK guarda a sessão no `localStorage` dessa origem, valida no Auth antes de montar a tela privada e envia o Bearer pelo proxy. O logout local não promete revogar imediatamente JWTs já emitidos. Reload mantém a sessão válida, não restaura rascunhos/intenção e abre no mês atual sem filtro. Se uma criação ficar incerta, repita com a intenção original sem recarregar; para PUT/DELETE, consulte o comprovante da operação em vez de reenviar a mutação.

## Verificar o fluxo

Em `api/`, execute `go test ./...`, `go vet ./...` e `go build ./cmd/api`. Em `web/`, execute `npm run typecheck` e `npm run build`. Com o banco disponível:

```powershell
curl.exe -i http://127.0.0.1:5173/v1/health
curl.exe -i http://127.0.0.1:5173/v1/ready
```

Espere 200 com `ok` e 200 com `ready`, respectivamente. Para exercitar a falha, abra outro terminal:

```powershell
cd C:\Go\ez-finance\api
$env:API_ADDR = '127.0.0.1:8082'
$env:DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1'
go run ./cmd/api
```

Mantenha a API normal (`8080`), a API degradada (`8082`) e o Supabase em execução. No terminal `web/`, pressione Ctrl+C **somente no Vite** e reinicie-o com o novo destino:

```powershell
$env:EZ_API_TARGET = 'http://127.0.0.1:8082'
npm run dev
```

Repita as duas consultas **pela porta 5173** em outro terminal e clique em **Verificar novamente** em `/diagnostico`. Health deve retornar `200` com `ok`; ready, `503` com `{"status":"unavailable"}`. Na tela: **API: Disponível** e **Banco de dados: Indisponível**.

Para simular falha de comunicação sem parar as APIs, reinicie apenas o Vite com `$env:EZ_API_TARGET = 'http://127.0.0.1:1'` (porta local sem serviço). Repita as consultas e a verificação na página: **API: Falha de conexão** e **Banco de dados: Estado desconhecido**. A falha do proxy não confirma falha do banco.

Para voltar ao destino padrão (`http://127.0.0.1:8080`), encerre apenas o Vite, execute `Remove-Item Env:EZ_API_TARGET` no mesmo terminal e rode `npm run dev` novamente.

## Organização e continuidade

Comece pelo [mapa de rotas Chi](api/internal/httpapi/routes.go). O [desenho da API](docs/arquitetura-api.md) detalha as fronteiras e os fluxos. Sob `api/`:

- `cmd/api`: configura o processo, abre o pool e injeta as operações no servidor.
- `internal/httpapi`: rotas, middleware, sessão nos handlers e contrato JSON.
- `internal/finance`: tipos e regras financeiras, sem dependência de HTTP ou SQL.
- `internal/db`: SQL, scans e transações com identidade e RLS.
- `internal/auth` e `internal/env`: verificação Supabase e leitura de configuração.

Exemplo: `GET /v1/monthly` → `httpapi/monthly.go` → sessão Supabase e filtro de `finance` → `db/monthly.go` sob `WithIdentity` → JSON mensal. Veja `TestGetMonthlyContract` em `api/internal/httpapi/monthly_test.go` e rode `pwsh -NoProfile -File testdata/rls.ps1 -Monthly` a partir de `api/` para testar com Supabase local.

Referência de organização: [Go-Social no commit 86481b9](https://github.com/na1tto/go-social/tree/86481b9d9e86d25186263f4ff013363d793fe107). Preservamos a composição no bootstrap e o caminho handler → store. Diferentemente do feed, o mensal não pagina e usa sessão Supabase e RLS. Uma falha na sondagem permite iniciar em estado degradado; `/v1/ready` repete a checagem de papel e RLS com prazo de dois segundos.

O repositório financeiro do Expo normaliza os campos, reconcilia pelo UUID estável e ordena por data civil e UUID decrescentes. A migration de intenção concede INSERT na coluna id ao papel authenticated. A consulta mensal inclui receitas para calcular o saldo; categorias são compatíveis com o tipo do lançamento. O contrato em `contracts/openapi.yaml` é a referência para os exemplos e limites.

**Etapa 1:** `POST /v1/expenses` e `GET /v1/monthly` estão implementados e verificados no Supabase local.
