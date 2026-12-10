# Fundação de engenharia

> Documento histórico; o estado atual está em [Desenvolvimento](../desenvolvimento.md).

## Proposta anterior à implementação

Escopo: tornar um clone suficiente para desenvolver e verificar o Ez-Finance, sem alterar produto, contratos HTTP ou a separação bootstrap → handlers → operações → store/RLS. Executar somente a nova stack descartável isolada; não executar reset, deploy ou migração de bases existentes.

### Comparação com Go-Social

Referência estrutural: Go-Social `86481b9d9e86d25186263f4ff013363d793fe107`. A cópia local em `C:/Go/go-social` está em `69302311e117d86590dca0aae9aa920e9dcd8720` e não contém aquele objeto; o Makefile do commit de referência foi conferido na fonte oficial. A inspeção dos demais arquivos abaixo corresponde à cópia local, não a uma alegação de equivalência entre revisões.

| Engenharia inspecionada no Go-Social | Situação inicial no Ez-Finance | Adoção / desvio justificado |
| --- | --- | --- |
| `Makefile`: ferramentas, setup, migration, migrate-up e testes | Comandos dispersos no README e scripts PowerShell | Entrada única `make`; setup sem subir infraestrutura, sem ler `.env` como código Make e sem reset implícito. |
| `cmd/migrate/migrations/`: pares SQL sequenciais up/down, inclusive papéis e backfill | Banco financeiro externo, sem configuração/migrations reproduzíveis no clone | Usar migrations nativas do Supabase em `supabase/migrations/`; não manter dois históricos nem copiar tabelas sociais. |
| `docker-compose.yml`: PostgreSQL, Redis, Commander, Prometheus | Auth e RLS dependem de Supabase | Usar CLI Supabase 2.120.0 com projeto `ez-finance-go`; não adicionar PostgreSQL/Redis/observabilidade paralelos. Portas 55321/55322/55323 evitam colisão com projeto anterior. |
| `.devcontainer/`: Go/ferramentas fixadas, caches e usuário não-root | Fluxo host Windows/PowerShell | Documentar host primeiro; Dev Container fica adiado até haver prova de Docker/Supabase, caminhos e PowerShell. Não copiar configuração voltada a Redis e rede Compose. |
| `.github/workflows/audit.yaml`: build, vet, staticcheck e race | Sem gate versionado | CI básico chama `make check`, sem banco e sem credenciais; não copiar Actions v2 nem instalação `@latest`. |
| Workflows release-please/update-api-version | Não necessários para verificar PR | Não adotar PAT, commits automáticos, push ou deploy. |
| `README.md` e `DEVCONTAINER.md`: quickstart, arquitetura, diagnóstico | README exige banco fora do clone; `docs/` e exemplos ignorados | Quickstart local, guia de desenvolvimento, adoção de bases existentes e relatório de prova separado. Liberar apenas documentos de engenharia necessários no ignore. |

### Entregas propostas

1. Versionar configuração e baseline Supabase revisada, separando banco novo de adoção de base existente. Sem dados pessoais, tokens ou exportação de `.env`.
2. Helpers: `doctor`, `setup`, `db-start`, `db-status`, `migrate-up`, `migration name=...`, `api`, `web`, `check`, `integration`, `test-sql`, `test-web`.
3. README orientado a clone e guias curtos em `docs/`, preservando arquitetura existente.
4. CI mínimo com Go de `api/go.mod`, Node 22 e `make check`; build/vet/unit/format Go e testes/typecheck/build web. Integração e Chromium ficam explícitos, fora do gate sem banco.
5. Exemplos com endereços locais e placeholders apenas; `.env` reais continuam ignorados.

### Critérios de aceitação e prova

- `make check` deve funcionar sem `.env`, Docker, Supabase remoto ou segredos.
- `setup` não inicia serviços nem sobrescreve configuração privada; migrations nunca resetam uma base por padrão.
- Login da API dedicado, `NOINHERIT`, sem superuser/BYPASSRLS e sem grants diretos financeiros; identidade transacional continua no store.
- Prova de banco novo, isolamento de duas contas, upgrade repetido e teste web deve ser registrada somente após execução autorizada.
- [Relatório de prova](prova-fundacao-engenharia.md): campos pendentes são preenchidos pelo agente responsável; ausência de execução não equivale a sucesso.

## Fontes oficiais consultadas para CI

Consulta em 01/12/2026: releases oficiais de `actions/checkout`, `actions/setup-go` e `actions/setup-node`. O workflow deve fixar versões publicadas, usar `permissions: contents: read`, `persist-credentials: false` e nunca `pull_request_target` para executar código de PR. As versões efetivamente adotadas e as referências ficam no [guia de desenvolvimento](../desenvolvimento.md).
