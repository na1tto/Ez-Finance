# Prova da fundação de engenharia

> Documento histórico; o estado atual está em [CI](../contexto/CI.md).

Executado em **1 de dezembro de 2026**, Windows 11, Git Bash/MSYS, PowerShell **7.6.10**, Go **1.26.0 windows/amd64**, Node **26.7.0**, npm **11.19.0**, GNU Make **4.4.1**, Docker Desktop `desktop-linux` e Supabase CLI **2.120.0** pelo lockfile. Somente dados fictícios e credenciais locais geradas.

## Ambiente da prova

Diretório separado:

```text
C:/Users/eduar.DESKTOP-Q3KLPGC/AppData/Local/hermes/cache/scratch/ez-foundation-proof-20261201/checkout
```

Preparação: `git clone --no-local C:/Go/ez-finance <diretório>`, seguido da cópia somente dos arquivos versionáveis listados por `git ls-files --cached --others --exclude-standard`, sobrepondo a proposta ainda não commitada. Isso testa o conteúdo candidato ao clone, não um commit novo publicado. Não foram copiados `.env`, `node_modules`, caches, configuração privada ou arquivos do checkout Expo. Manifesto SHA-256 no diretório pai da prova, fora do repositório.

Setup e execução não acessam o checkout Expo. O inventário SQL foi comparado separadamente com a origem para provar a adoção literal. Não foi necessário mover/renomear o checkout antigo. Antes da prova, `docker ps -a --filter name=ez-finance-go` e `docker volume ls --filter name=ez-finance-go` não encontraram recursos. Stack nova: **ez-finance-go**, API/Auth **55321**, DB **55322**, Studio **55323**; inicialmente zero usuários/lançamentos e dez categorias.

## Execuções reais na cópia separada

| Verificação | Comando / evidência sanitizada | Resultado / código de saída |
| --- | --- | --- |
| Prérequisitos | `make doctor`, também com o pacote CLI temporariamente ausente | **PASSOU**, exit 0; CLI ausente orienta `make setup` em vez de bloquear o início rápido. |
| Instalação sem stack nem sobrescrita de arquivos privados | `make setup` | **PASSOU**, exit 0, CLI/web por lockfile, Go e Chromium. |
| Gate sem banco e sem credenciais | `make check RACE=-race`, versão final do Makefile, stack de prova já parada | **PASSOU**, exit 0; formato Go, 26 assertions PowerShell, três testes Node dos helpers, testes/vet/build Go, três testes financeiros web, typecheck e build Vite. |
| Validação estática de YAML e diferenças | PyYAML `BaseLoader`: parse + asserts de triggers/permissões/`make check`/ausência de secrets e stack; links Markdown locais existentes; `git diff --check`; `git check-ignore` dos exemplos e documentos | PASSOU no agente de documentação; não equivale a actionlint nem CI remoto |
| CI remoto após publicação autorizada | [Check 46801755069](https://github.com/na1tto/Ez-Finance/actions/runs/46801755069), SHA `4c52a4ddfea98902deb0e6f0a2f012113ab8445c` | **PASSOU**, job e todos os passos com success; API e logs confirmados em 02/12/2026. Ver detalhes em [CI](../contexto/CI.md). |
| Banco vazio com baseline | `make db-start`, `make db-status`, `make migrate-up` | **PASSOU**, exit 0, aplicou as duas migrations preservadas; credenciais da saída foram suprimidas. |
| Reaplicação sem mudanças | `make migrate-up` repetido | **PASSOU**, exit 0: `{"applied":[],"message":"Migrations applied"}`. Histórico e schema preservados. |
| Nova migration | `make migration name=engineering_probe` | **PASSOU**, criou `20261201174231_engineering_probe.sql` vazio, não aplicado; somente esse arquivo de prova foi removido. |
| Isolamento/SQL/RLS | `make test-sql` | **PASSOU**, `Files=2, Tests=63`, `Result: PASS`. |
| Contrato HTTP integrado | `make integration` | **PASSOU**, RLS, despesas, mensal, receita/CRUD e comprovantes. |
| Login + lançamento + resumo | `make smoke` | **PASSOU**, login 200, ready 200, POST 201, mês 200 com item persistido e totais exatos: receita 0, despesa 1234, saldo -1234 centavos. |
| Fluxo Chromium completo | `make test-web-stage2` | **PASSOU** após correção da URL local da sessão; inclui Etapas 1 e 2. |
| Probes e launcher API Windows | `pwsh -NoProfile -File api/start-local.ps1`; GET `/v1/health` e `/v1/ready` | **PASSOU**, ambos 200, papel efêmero sem INHERIT/superuser/BYPASSRLS. Ctrl+C encerrou; consulta posterior: zero roles `ez_api_local_%` e HTTP recusado. PTY reportou interrupção 512, não saída normal. |
| Launcher web Windows | `make web`; Chromium abre `/` | **PASSOU**, heading de login visível sem `.env`; encerrado por Ctrl+C. |
| Race e ordem aleatória | Em `api/`: `go test -race -shuffle=on ./...` | **PASSOU**, todos os pacotes. |
| Análise/compilação integration | Em `api/`: `go vet -tags=integration ./...`; `go test -tags=integration -run '^$' ./...` | **PASSOU**; o segundo comando só comprova compilação. |
| Limpeza de fixtures | HTTP 404 das contas, marcadores e consultas posteriores | **PASSOU**, zero usuários, lançamentos e roles `ez_%` na stack nova; catálogo mantido. |
| Encerramento da stack de prova | `make db-stop`; inspeção Docker | **PASSOU**, nenhum contêiner `ez-finance-go` em execução; volumes preservados. Stack Expo permaneceu em execução. |
| Lifecycle final sem exposição de credenciais | `make db-start && make db-status && make migrate-up && make smoke && make db-stop` | **PASSOU**, exit 0; retomou o backup local, nenhuma migration pendente, smoke `6735de3ac64421de` e cleanup confirmados. |
| Adoção de base existente | comparação, backup/restauração, aprovação | FORA DA EXECUÇÃO ATUAL |

## Evidências e falha corrigida

- `TestIdentityIsolation`: mesmo backend; papel/claims limpos após commit/rollback; leitura/edição alheia ausentes e INSERT cruzado rejeitado por RLS (`42501`). Run `af3428b8-d435-4dee-b794-02fc688a3296`.
- `TestLocalSupabaseExpenses`: perda de resposta, replay, UUID concorrente e conflitos próprios/alheios indistinguíveis. Run `43267d59-a811-46ab-90e3-931fd04f04b9`.
- `TestLocalSupabaseMonthly`: POST no mês do titular, replay sem duplicação, isolamento, filtros/ordenação e lista/totais coerentes em commit concorrente. Run `64bba5f7-44c2-40b1-90b6-0e254ee48cbb`.
- `TestLocalSupabaseTransactions`: receita, GET/PUT/DELETE, perda de resposta, comprovantes e 404 indistinguível de outro titular. Run `e7a92a9c-4da4-469a-8e41-8513fb5e0b1b`.
- Smoke `d780b6febd004d87`; Chromium aprovado `9ac937f85f0aa541`. Cleanup com marcadores, contas removidas confirmadas por HTTP 404 e papel ausente.

O Chromium provou login, criação/replay, reload, filtros, edição/exclusão, perda de resposta após commit, comprovantes, isolamento de duas contas, logout entre abas, resposta atrasada descartada, diagnósticos saudável/degradado/proxy indisponível, foco, 320×720/1280×900 e zoom real de 200%. INHERIT temporário na fixture causou 503 nos dois POSTs e no ready, mantendo health 200; restaurado NOINHERIT, ready 200.

A primeira execução Chromium falhou esperando o login: `web/src/session.ts` aceitava exclusivamente a porta antiga **54321**. Stack e smoke HTTP já estavam saudáveis. Alterou-se somente a allowlist para **55321**, mantendo loopback e recusa de chave privilegiada. A repetição do mesmo comando passou integralmente. A tentativa que falhou também limpou suas fixtures. Nenhum contrato HTTP ou regra financeira mudou.

Comparação binária/SHA-256 aprovada para duas migrations e dois testes; nomes/versões preservados, inventário em `supabase/SHA256SUMS`. Na stack nova: dez categorias, cinco políticas e duas tabelas com RLS. Migrations não contêm usuários/senhas/lançamentos de teste.

Schema/grants antes/depois de outra reaplicação: `pg_dump --schema=public --schema-only --no-owner`, removendo somente linhas aleatórias `\restrict`/`\unrestrict` antes de comparar; SHA-256 igual **2175e11dcbee5cc79d1666eafe612f1e65987bdacf9cde0b01674e7131be8ae8**.

O Docker estava parado inicialmente; ao iniciá-lo, a stack Expo voltou automaticamente. Nenhum start/stop/reset/migration foi dirigido a ela. Antes/depois: mesmos nove IDs de contêineres, quatro usuários, dez lançamentos e versões `20261007000100`/`20261008000100`. Leituras agregadas, não conteúdo das contas nem prova byte a byte da base inteira.

## Pendências e limites

Revisão independente somente leitura: **aprovada**, sem bloqueadores concretos de segurança ou lógica. O revisor executou os testes offline dos helpers/financeiros, formato, sintaxe, hashes e dry-run das receitas; não executou as provas dinâmicas em nome do principal. A única sugestão foi completar o relatório inicialmente pendente, atendida com os resultados reais acima. SHAs das três Actions também foram reconfirmados por `git ls-remote` na fonte oficial. A execução remota posterior tem evidência própria, separada da revisão.

- Auditoria npm preexistente: **três vulnerabilidades**, uma moderate (`postcss-selector-parser`) e duas high (`source-map-js`, `vite`). Build/testes verdes não provam ausência de vulnerabilidades. Atualização/análise fica separada, sem `npm audit fix` automático.
- Prova dinâmica com Go 1.26/Node 26 no Windows; gate sem banco também aprovado no GitHub Ubuntu com Go 1.25.3/Node 22.18. Helpers da stack ainda exigem Docker Desktop Windows; integração real não está habilitada na CI.
- Dev Container e adoção de base existente ficam documentados, não bloqueiam o caminho host Windows.
- Doubles dos testes offline dos helpers não equivalem a evidência de banco real.
- Na prova local original não houve reset, deploy, push, commit, gravação remota ou alteração de contas/bases existentes. A publicação Git posterior foi autorizada separadamente e está registrada em [CI](../contexto/CI.md); não executou deploy nem modificou bases/contas.
