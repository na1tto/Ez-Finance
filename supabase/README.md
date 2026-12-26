# Supabase local do Ez-Finance Go

Este diretório é a origem versionada do banco **local** deste repositório. O histórico SQL foi adotado do Expo sem alterar nomes, versões, conteúdo ou finais de linha. Não há vínculo com projeto hospedado nem credenciais copiadas.

## Proveniência e inventário

Origem confirmada: `C:/expo/ezfinance/ez-finance/supabase`, no commit Expo `9c3aeb62047ccc3dca1382039e46f757ba42269a`. Na adoção, `migrations/`, `tests/` e `config.toml` estavam sem alterações locais no Expo. A origem foi somente lida; nenhum comando de banco ou autenticação foi executado nela.

Foram lidos integralmente e copiados **2 migrations + 2 testes SQL**, com **15.716 bytes** no total:

| Arquivo relativo a `supabase/` | Bytes |
| --- | ---: |
| `migrations/20261007000100_financial_foundation.sql` | 4.164 |
| `migrations/20261008000100_transaction_intent_id.sql` | 147 |
| `tests/001_financial_foundation.test.sql` | 9.171 |
| `tests/004_transaction_intent.test.sql` | 2.234 |

Criados neste repositório depois da adoção:

| Arquivo relativo a `supabase/` | Bytes | Conteúdo |
| --- | ---: | --- |
| `migrations/20261222024504_security_hardening.sql` | 2.921 | Descrição de até 500 caracteres nas novas gravações, bloqueio da Data API em `transactions` e `categories`, e privilégios padrão fechados para objetos futuros de `postgres` em `public`. |
| `tests/005_security_hardening.test.sql` | 8.250 | Prova pgTAP dessas três regras, com fixtures em transação revertida. |
| `migrations/20261225230000_budget_limits.sql` | 2.889 | Limite mensal por categoria de despesa em `budget_limits`, com vigência por mês (valor nulo remove), gravação só no mês atual, isolamento por titular e bloqueio da Data API. |
| `tests/006_budget_limits.test.sql` | 11.187 | Prova pgTAP do isolamento entre dois usuários, das restrições, da janela de gravação e da vigência, com fixtures em transação revertida. |

[`SHA256SUMS`](SHA256SUMS) registra o SHA-256 de cada arquivo. Na adoção, os quatro pares origem/destino tiveram bytes e hashes iguais, com os mesmos nomes e conjuntos de arquivos. `.gitattributes` desabilita a conversão de finais de linha desses SQL, inclusive em clones Windows com `core.autocrlf=true`.

Verificação offline, a partir da raiz, no Git Bash:

```sh
(cd supabase && sha256sum --check SHA256SUMS)
```

Os hashes documentam esta adoção; não substituem revisão de futuras migrations. Não renomeie nem regrave as migrations adotadas para adaptar outro runner.

### Catálogo, fixtures e permissões

- A migration `20261007000100` inclui `INSERT` de **dez categorias do produto** (linhas 9–19). É catálogo obrigatório, não fixture de usuário/lançamento; permanece no histórico implantável. Ela contém tabelas, validação por trigger, RLS, políticas por titular, revogações e grants por coluna preservados integralmente.
- A migration `20261008000100` apenas concede `INSERT (id)` a `authenticated`; não amplia `UPDATE`, titularidade ou acesso entre usuários.
- **Nenhuma migration contém usuários ou lançamentos fictícios.** O seed automático está desabilitado (`enabled = false`, `sql_paths = []`); não há `seed.sql` adotado.
- Fixtures SQL estão **fora de `migrations/`**, nos próprios testes preservados. `001_financial_foundation.test.sql` cria dois usuários e lançamentos de exemplo (linhas 14–20), além de casos de criação/edição e fronteiras mensais (incluindo linhas 80–83). `004_transaction_intent.test.sql` cria dois usuários (linha 10) e exercita inserts de UUID/forja (linhas 13–18). Ambos usam `BEGIN`/`ROLLBACK`, incluindo a instalação transacional de pgTAP. Execute-os somente no banco local descartável.

## Configuração isolada

`config.toml` foi adaptado, não copiado byte a byte. A identidade é `ez-finance-go`, diferente de `ez-finance` no Expo. PostgreSQL 17, schemas expostos, busca de extensões, regras de sessão/email e os contratos SQL foram mantidos.

| Serviço | Porta Go | Porta Expo configurada |
| --- | ---: | ---: |
| API/Auth | 55321 | 54321 |
| PostgreSQL | 55322 | 54322 |
| Studio | 55323 | 54323 |
| Captura local de email | 55324 | 54324 |
| SMTP local | 55325 | não exposta explicitamente |
| POP3 local | 55326 | não exposta explicitamente |
| Shadow DB | 55320 | 54320 |
| Pooler (desabilitado) | 55329 | 54329 |
| Analytics (desabilitado) | 55327 | 54327 |
| Inspector de edge functions | 8183 | 8083 |

Todas as portas configuradas neste projeto são distintas entre si e das portas configuradas no Expo; SMTP/POP3 também diferem dos exemplos comentados do Expo (54325/54326). Isso não assegura disponibilidade das portas na máquina: a validação operacional deve conferir conflitos antes de subir a stack.

Auth aponta para a aplicação web local na porta 5173, sem redirects móveis Expo. O Google OAuth foi desabilitado explicitamente: este ambiente não depende das contas, client IDs ou segredos do Expo. Não são necessários OpenAI, SMTP externo, Twilio ou S3 externos. A captura de emails é local. Analytics continua desabilitado, como na origem. Não foram adotados `.env`, `.temp`, `.branches`, links de projeto, dumps ou contas existentes.

## CLI e operação

> **Nunca use `supabase config push` no projeto hospedado.** Este `config.toml` é local: enviá-lo trocaria URLs de redirect, limites, SMTP e outras regras de Auth de staging ou produção por valores de desenvolvimento. Ajustes no hospedado são feitos no painel. O link de confirmação do template `templates/confirmation.html` usa o fragmento (`#token_hash=…&type=email`) e precisa ser copiado para o painel de cada projeto; a web ainda aceita o formato antigo em query até lá.

A versão fixada é **Supabase CLI 2.120.0**. Use sempre o pacote exato (não a CLI global nem `latest`):

```sh
npx --yes supabase@2.120.0 --version
```

A versão retornada na adoção foi `2.120.0`; a configuração foi comparada com o template dessa versão e validada como TOML. Não foi executado `start`, `db reset`, migration no banco ou teste SQL durante a cópia. A aplicação real e os testes dependem da validação posterior da stack local pelo responsável pelo ambiente.

Depois de essa stack local descartável estar aprovada, o runner de testes é `npx --yes supabase@2.120.0 test db` executado na raiz deste repositório. Nunca forneça `--linked`, `--db-url` remoto, credenciais de produção ou uma conta real. Não execute `link`, `db push` nem comandos contra o Expo para validar esta adoção.

## Referência estrutural Go-Social

Foram consultados `C:/Go/go-social/cmd/migrate/migrations/` e o `Makefile` local. A referência do projeto no commit `86481b9d9e86d25186263f4ff013363d793fe107` foi conferida em modo somente leitura na origem pública, pois esse objeto não estava disponível no clone local. Os equivalentes são `cmd/migrate/migrations/000001_create_users_table.up.sql`, seu `.down.sql` e os alvos de migrations/seed do `Makefile`.

O princípio adotado é o mesmo: migrations SQL versionadas, com fixtures/seed separados. O desvio é deliberado: este projeto mantém o runner Supabase e as versões timestamp originais, em vez de converter para pares sequenciais `.up.sql`/`.down.sql` do `golang-migrate`. Converter ou duplicar o histórico criaria duas fontes de verdade e exigiria reinterpretar `auth.users`, `auth.uid()`, RLS e grants Supabase. Nenhuma migration do Go-Social foi copiada; não foi criado um mecanismo de rollback destrutivo novo.
