# Deploy e operação

O que uma pessoa precisa saber e não está nos workflows (`.github/workflows/`), no `Dockerfile` nem nos scripts. As regras para código novo estão em [SEGURANCA.md](SEGURANCA.md).

## Recursos na nuvem

| Item | Onde |
| --- | --- |
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` | Variáveis do repositório no GitHub |
| `GCP_REGION` | Variável de cada environment: `us-west1` em staging e `us-east4` em produção, na mesma costa do Supabase de cada um (uma requisição faz cerca de 5 idas ao banco) |
| `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` | Variáveis de cada environment. São públicas e entram no bundle: mudar exige novo build e, em projeto novo, incluir a URL em `hostedAuthUrls` |
| `DATABASE_URL_SECRET_VERSION` | Variável de cada environment: número da versão de `ez-database-url-<ambiente>` |
| `MIGRATIONS_DATABASE_URL` | Segredo de cada environment (usuário `postgres`, Session pooler). Nunca na API nem no CI de PR |
| `DATABASE_URL` da API | Secret Manager, `ez-database-url-<ambiente>`, legível só por `ez-api-<ambiente>`. Login dedicado `NOINHERIT`, membro só de `authenticated`; nunca `postgres` nem `service_role` |
| Serviços `ez-finance-staging` e `ez-finance-production` | Criados pelo dono do projeto, com `allUsers` como `run.invoker`. O deploy só cria revisões e move tráfego |
| Artifact Registry | Repositório `ez-finance` por região. Limpeza diária: mantém as 5 imagens mais recentes e apaga as demais após 7 dias |

O serviço roda com no máximo uma instância porque os comprovantes de PUT/DELETE e o limite de requisições ficam na memória do processo. Persista os dois antes de aumentar.

## Publicar e reverter

Staging publica sozinho depois do Check verde na `main`. Produção é manual (`Deploy production`), com o SHA já publicado em staging e aprovação no environment: uma para o deploy e outra para as migrations, quando houver. `force_migrations` roda as migrations mesmo sem mudança em `supabase/migrations/`.

```sh
gcloud run services update-traffic ez-finance-<ambiente> --region <região> --to-revisions <revisão anterior>=100
```

Reverter a revisão não reverte migrations. Toda migration precisa funcionar com a versão anterior do app: expandir, mudar o app, contrair em outro release. Se uma migration falhar no meio, compare histórico e schema antes de repetir; não use `migration repair` nem `db reset` por tentativa.

## CA do banco

[`api/certs/supabase-ca.crt`](../../api/certs/supabase-ca.crt) é o certificado **público** da raiz do Supabase; não há chave privada no repositório.

| Campo | Valor |
| --- | --- |
| Nome | `CN=Supabase Root 2021 CA` (autoassinado) |
| Validade | 28/04/2021 a 26/04/2031 |
| SHA-256 do arquivo (LF) | `700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7` |
| SHA-256 do certificado | `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA` |

Origem, conferida em 21/12/2026 com arquivos idênticos: o [download oficial do Supabase](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) e `apps/cli-go/internal/gen/types/templates/prod-ca-2021.crt` na tag `v2.120.0` de [supabase/cli](https://github.com/supabase/cli). A cadeia dos poolers em `us-west-2` e `us-east-1` valida com ela, inclusive o nome do host. Ao trocar a CA (antes de 2031, ou se o Supabase mudar a raiz), atualize o arquivo, esta tabela e `scripts/repo-guards.test.mjs`, e publique antes que o banco passe a usar a nova.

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

## Adotar uma base que já tem dados

O “Como rodar” do README vale só para banco novo. Tabelas com o mesmo nome não provam compatibilidade.

1. Confirme projeto, instância e portas, e que nenhum comando atinge um banco remoto.
2. Tenha um backup que inclua Auth e demonstre a restauração em ambiente isolado.
3. Na cópia, compare com `supabase/migrations/`: tipos, defaults, checks, FKs, triggers, grants, papéis, RLS e vínculo com `auth.users`.
4. Divergiu: escreva uma migration incremental e prove que os dados se preservam. Nunca edite uma migration aplicada.
5. É idêntica: decida com o responsável como registrar a versão. `migration repair` muda o histórico, não prova equivalência.
6. Rode `make test-sql` e `make integration` com duas contas fictícias na cópia. Só então marque a janela.

## Diagnóstico local

Abra `http://127.0.0.1:5173/diagnostico` ou consulte:

```sh
curl -i http://127.0.0.1:5173/v1/health
curl -i http://127.0.0.1:5173/v1/ready
```

`health` diz se o processo responde; `ready`, se o banco aceita a conexão com o papel exigido. Com `unsafe_database_role` ou `database_role_permission_denied` no log, reinicie a API pelo `make api`, que cria o login dedicado. Depois, repita a gravação no formulário ainda aberto, para manter o UUID original.

Não publique a saída completa do CLI do Supabase: ela pode trazer credenciais administrativas locais. E não rode `make integration`, `make smoke` nem `make test-web` contra uma base com dados sem revisão.

## Manutenção manual

- **Ferramentas Go:** o Dependabot não lê `api/tools.mod`. Rode `go -C api get -tool -modfile=tools.mod <pacote>@<versão>`, depois `make ci-go ci-security-go`, e versione `tools.mod` com `tools.sum`.
- **CLI do Supabase:** a versão é fixada em `package.json` e conferida em `scripts/local.ps1`; atualize os dois juntos.
- **Provas interrompidas:** `pwsh -NoProfile -File scripts/integration/run.ps1 -CleanupRun <run-id>`, com o mesmo modo da execução original.
- **Scanner da imagem (Grype):** o digest fica em `scripts/scan-image.mjs`; o Dependabot não o atualiza.
