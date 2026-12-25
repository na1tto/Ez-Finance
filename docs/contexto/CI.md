# Deploy e operação

O que uma pessoa precisa saber e não está nos workflows (`.github/workflows/`), no `Dockerfile` nem nos scripts.

## Recursos na nuvem

| Item | Onde |
| --- | --- |
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` | Variáveis do repositório no GitHub |
| `GCP_REGION` | Variável de cada environment: `us-west1` em staging e `us-east4` em produção, na mesma costa do Supabase de cada um (uma requisição faz cerca de 5 idas ao banco) |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Variáveis de cada environment. São públicas e entram no bundle: mudar exige novo build e, em projeto novo, incluir a URL em `hostedAuthUrls` |
| `MIGRATIONS_DATABASE_URL` | Segredo de cada environment (usuário `postgres`, Session pooler). Nunca na API nem no CI de PR |
| `DATABASE_URL` da API | Secret Manager, `ez-database-url-<ambiente>`, legível só por `ez-api-<ambiente>`. Login dedicado `NOINHERIT`, membro só de `authenticated`; nunca `postgres` nem `service_role` |
| Serviços `ez-finance-staging` e `ez-finance-production` | Criados pelo dono do projeto, com `allUsers` como `run.invoker`. O deploy só cria revisões e move tráfego |
| Artifact Registry | Repositório `ez-finance` por região. Limpeza diária: mantém as 5 imagens mais recentes e apaga as demais após 7 dias |

O serviço roda com no máximo uma instância porque os comprovantes de PUT/DELETE e o limite de requisições ficam na memória do processo. Persista os dois antes de aumentar.

## Publicar e reverter

Staging publica sozinho depois do Check verde na `main`. Produção é manual (`Deploy production`), com o SHA já publicado em staging e aprovação no environment.

```sh
gcloud run services update-traffic ez-finance-<ambiente> --region <região> --to-revisions <revisão anterior>=100
```

Reverter a revisão não reverte migrations. Toda migration precisa funcionar com a versão anterior do app: expandir, mudar o app, contrair em outro release. Se uma migration falhar no meio, compare histórico e schema antes de repetir; não use `migration repair` nem `db reset` por tentativa.

## Antes de guardar dados reais

Ainda não existe: backup automatizado do banco hospedado com restauração testada, `sslmode=verify-full` na `DATABASE_URL`, versão fixa do segredo (hoje `latest`), CSP e varredura da imagem. O smoke de deploy cobre roteamento e prontidão, não fluxos financeiros. O cadastro aberto só existe no Supabase local.

## Adotar uma base que já tem dados

O início rápido do README vale só para banco novo. Tabelas com o mesmo nome não provam compatibilidade.

1. Confirme projeto, instância e portas, e que nenhum comando atinge um banco remoto.
2. Tenha um backup que inclua Auth e demonstre a restauração em ambiente isolado.
3. Na cópia, compare com `supabase/migrations/`: tipos, defaults, checks, FKs, triggers, grants, papéis, RLS e vínculo com `auth.users`.
4. Divergiu: escreva uma migration incremental e prove que os dados se preservam. Nunca edite uma migration aplicada.
5. É idêntica: decida com o responsável como registrar a versão. `migration repair` muda o histórico, não prova equivalência.
6. Rode `make test-sql` e `make integration` com duas contas fictícias na cópia. Só então marque a janela.

## Manutenção manual

- **Ferramentas Go:** o Dependabot não lê `api/tools.mod`. Rode `go -C api get -tool -modfile=tools.mod <pacote>@<versão>`, depois `make ci-go ci-security-go`, e versione `tools.mod` com `tools.sum`.
- **CLI do Supabase:** a versão é fixada em `package.json` e conferida em `scripts/local.ps1`; atualize os dois juntos.
- **Provas interrompidas:** `pwsh -NoProfile -File scripts/integration/run.ps1 -CleanupRun <run-id>`, com o mesmo modo da execução original.
