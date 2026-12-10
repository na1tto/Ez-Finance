# Desenvolvimento local

## Ambiente e limites

Execute os atalhos na raiz do clone. Go segue `api/go.mod`; Node 22.18+ e npm usam `web/package-lock.json`; Supabase CLI está fixado em 2.120.0. No Windows, instale GNU Make/Git Bash e PowerShell 7.2+ no PATH, além de Docker Desktop Linux para os testes de banco. Os runners atuais verificam explicitamente o Docker Desktop local; não há promessa de integração portátil em Linux/WSL. A CI Linux executa somente o gate sem banco.

O projeto Supabase é `ez-finance-go`: Auth/API 55321, PostgreSQL 55322, Studio 55323. Não reutilize implicitamente o diretório externo antigo, contêiner `supabase_db_ez-finance` ou portas 54321–54323. Antes de adotar uma base com dados, leia [adoção](adocao-base-existente.md).

## Comandos

A interface abaixo é o contrato dos helpers; confira `make help` no clone. Os resultados e limites das provas da fundação estão no [relatório histórico](historico/prova-fundacao-engenharia.md).

| Comando | Responsabilidade / efeito |
| --- | --- |
| `make doctor` | Diagnosticar presença/versões das ferramentas; não iniciar serviços. |
| `make setup` | Instalar CLI/web pelos lockfiles, baixar módulos Go e Chromium; `BROWSER=0` pula o navegador. Não subir banco, aplicar migrations ou sobrescrever `.env`. |
| `make db-start` | Iniciar somente o Supabase local configurado no clone; requer Docker e baixa imagens. |
| `make db-status` | Conferir identidade e URLs locais; o helper não imprime chaves. O status bruto do CLI continua sensível. |
| `make migrate-up` | Aplicar migrations locais pendentes, sem reset e sem usar projeto remoto vinculado. |
| `make migration name=nome_da_mudanca` | Criar SQL versionado em `supabase/migrations/`; revisar antes de aplicar. |
| `make api` | Executar `scripts/api-local.ps1`, provisionando login local dedicado. Processo de longa duração. |
| `make web` | Executar Vite em 127.0.0.1:5173. Processo de longa duração. |
| `make check` | Helpers offline; Go: formato, verificação dos módulos, build, vet e unitários; web: testes sem navegador, typecheck e build. `RACE=-race` ativa o detector de corridas e exige compilador C. Não requer banco/segredos. |
| `make integration` | Provar operações HTTP/RLS contra Supabase local com fixtures descartáveis. Requer stack já iniciada. |
| `make test-signup` | Provar o cadastro com confirmação em uma stack Supabase descartável. |
| `make test-sql` | Validar invariantes SQL/RLS locais; não substituir por testes unitários. Requer stack já iniciada. |
| `make test-web` | Executar runner Playwright local com contas fictícias e limpeza própria. Requer stack e Chromium instalado. |
| `make test-web-stage2` | Incluir edição/exclusão, perda de resposta, comprovantes e isolamento cruzado no navegador. |
| `make test-web-stage2-pilot` | Rodar a Etapa 2 e exigir a conclusão das provas do piloto da Carteira. Requer a mesma stack e Chromium. |
| `make test-web-signup` | Validar o cadastro com Auth simulado e o layout com zoom real de 200%. Requer Chromium e roda sem Supabase. |
| `make smoke` | Login real, despesa e resumo exato por HTTP na API temporária 8084, com limpeza; sem iniciar Chromium. |

Os testes web ficam em [`web/tests/unit/`](../web/tests/unit/), as jornadas Playwright em [`web/tests/e2e/`](../web/tests/e2e/) e os orquestradores em [`web/tests/runners/`](../web/tests/runners/).

Para executar as provas de cadastro separadamente, use `npm --prefix web run test:signup-mock` ou `npm --prefix web run test:signup-zoom`.

## Cadastro local com confirmação real

`make test-signup` executa a prova completa pelo runner `scripts/integration/signup.ps1` em um projeto Supabase descartável, com portas próprias (Auth `57321`, Mailpit `57324`, Go API `58384` e Vite `58385`). O runner verifica Docker e portas antes de iniciar; não usa nem reinicia a stack `ez-finance-go`. Ele roda a integração Go em `api/internal/integration` e depois a jornada Playwright com Auth, Mailpit e API reais. A configuração temporária reduz a expiração do OTP para 30 segundos para provar expiração; não altera `supabase/config.toml` nem o comportamento da stack local normal.

O harness passa apenas a chave pública ao Vite. A chave administrativa fica no processo descartável e só apaga usuários de fixture; não entra no bundle nem nos logs. A confirmação chega somente ao Mailpit local, sem entrega externa. O runner confirma a jornada válida, replay e expiração, depois encerra apenas a stack com o ID aleatório da execução e verifica a remoção dos recursos. Se o processo for interrompido, confira o marcador `Verified no isolated resources remain` antes de repetir; não use comandos de parada global.

A permissão de Auth `http://127.0.0.1:57321` exige `VITE_EZ_FINANCE_TEST_MODE=1` e `import.meta.env.DEV`; a URL de produção compilada não aceita essa origem. O app normal continua restrito a `55321`/`localhost:55321`.

Este fluxo é um piloto local. Não habilite cadastro aberto em produção, não envie convites ou um segundo e-mail e não trate Mailpit como entrega externa.

O alvo do piloto também pode ser invocado com `pwsh -NoProfile -File scripts/dev.ps1 test-web-stage2-pilot`. Ele ativa `EZ_WEB_TEST_PILOT=1` para a execução e falha se o runner retornar erro ou não emitir `OK E2 PILOT: PASS` após concluir o piloto. Confira o marcador e o status final: o restante da Etapa 2 ainda pode falhar depois dele. O alvo habitual `test-web-stage2` não ativa o piloto por padrão.

Para instalar o navegador uma vez: `cd web && npx playwright install chromium`. Nenhum target deve resetar banco, produzir deploy ou usar credenciais de produção. Integrações criam contas e registros temporários; se interrompidas, use a limpeza pelo run ID do próprio runner, nunca exclusão genérica de usuários/roles.

## Configuração sem segredos versionados

- `.env.example` da raiz apenas orienta; não existe obrigação de um `.env` global nem `include .env` no Makefile.
- `api/.env.example`: URL local com placeholders; o binário só busca **DATABASE_URL** em `api/.env` como fallback. Auth e limites vêm do ambiente, não de um carregador dotenv genérico. O launcher é o caminho recomendado.
- `make web` obtém configuração pública automaticamente. Para executar Vite diretamente, copie `web/.env.example` para `web/.env.local` e preencha somente a chave pública do projeto local. `VITE_*` é incorporado ao bundle: nunca coloque `service_role`, secret key, senha de banco ou JWT de sessão.
- O login da API deve ser `NOINHERIT`, membro somente de `authenticated`, sem superuser/BYPASSRLS e sem grants diretos financeiros. Não copie a URL administrativa exibida pelo Supabase para a API.
- `make check` não autentica no Supabase e não precisa de chaves reais; não publicar logs de status/fixtures sem revisão.

## CI

[Workflow Check](../.github/workflows/check.yml): `push`, `pull_request` e disparo manual, Ubuntu 24.04, Go de `api/go.mod`, Node 22.18.0, instalação por `npm ci --prefix web`, depois `make check RACE=-race`. Permissão `contents: read`, checkout sem persistir credenciais, sem secrets, Docker, deploy ou alterações automáticas no código. Consulte [CI/CD](ci-cd.md) para reprodução, escopo da integração e pendências de publicação.

Versões consultadas em fontes oficiais em 01/12/2026, fixadas por SHA (confirmadas também por `git ls-remote`):

| Action | Release | SHA |
| --- | --- | --- |
| `actions/checkout` | `v7.0.1` (20/07/2026) | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-go` | `v7.1.0` (17/11/2026) | `d8cbb8045d7f43706b9177cceb36c1f91a6644d5` |
| `actions/setup-node` | `v7.1.0` (08/10/2026) | `949feb2413d6458794dcd2491c4babbbce0c15c1` |

Fontes: releases oficiais `https://github.com/actions/checkout/releases/tag/v7.0.1`, `https://github.com/actions/setup-go/releases/tag/v7.1.0`, `https://github.com/actions/setup-node/releases/tag/v7.1.0`; tags confirmadas nos respectivos repositórios. Revisar SHA e compatibilidade do runner ao atualizar. O gate básico não implementa ainda cobertura mínima, scanner de vulnerabilidades ou publicação de artefatos.

## Mudanças e diagnóstico

Preserve as fronteiras do [desenho da API](arquitetura-api.md): bootstrap compõe/injeta; handler interpreta/chama/responde; domínio normaliza regras; store concentra SQL, transações e identidade RLS. Para rota nova, identificar equivalentes do Go-Social no commit de referência e justificar desvios. Cobrir contrato HTTP com operações substituíveis e persistência com Supabase local. Siga os commits convencionais descritos nas instruções do projeto.

`/v1/health` prova processo; `/v1/ready` verifica banco e papel. Prontidão com papel inseguro exige login dedicado, não desabilitar RLS. Falha por porta ocupada: verificar que todos os helpers e a web apontam para **55321/55322**, sem reaproveitar ambiente antigo. Preserve o UUID original em criação cujo resultado se perdeu; PUT/DELETE usam comprovante por `X-Operation-Id`, não replay cego.

Para rastreabilidade da decisão e itens adiados (Compose paralelo, Dev Container, releases), consulte [fundação de engenharia](historico/fundacao-engenharia.md).
