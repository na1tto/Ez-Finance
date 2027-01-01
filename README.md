# Ez-Finance

[![Check](https://github.com/na1tto/Ez-Finance/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/check.yml)
[![Integração local](https://github.com/na1tto/Ez-Finance/actions/workflows/integration.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/integration.yml)
[![CodeQL](https://github.com/na1tto/Ez-Finance/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/na1tto/Ez-Finance/actions/workflows/codeql.yml)
![Go 1.26](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-web-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

Aplicação web de finanças pessoais: mostra quanto sobrou no mês, para onde o dinheiro foi e se os gastos cabem nos limites que você definiu.

![Ez-Finance em uso, com dados fictícios: a Carteira com o saldo do mês, uma despesa sendo registrada, os limites no Planejamento, os gastos por categoria em Análises e a lista de Lançamentos](assets/readme/ez-finance.gif)

**[Destaques técnicos](#destaques-técnicos) · [Feito com agentes de IA](#feito-com-agentes-de-ia) · [Como rodar](#como-rodar)**

## O que o app faz

- **Carteira:** saldo do mês, comparação com o anterior e maiores gastos.
- **Planejamento:** limite mensal por categoria e quanto ainda dá para gastar em cada uma.
- **Análises:** total gasto no mês, por categoria e por semana.
- **Lançamentos:** registro, edição e exclusão de receitas e despesas.
- **Importação de extrato OFX:** prévia antes de gravar; importar o mesmo arquivo de novo não duplica lançamentos.

## Destaques técnicos

- **Isolamento em duas camadas.** Cada consulta filtra pelo dono, e o PostgreSQL aplica RLS por baixo. Antes de qualquer operação financeira, a API [confere se o papel do banco é mesmo o restrito](api/internal/db/identity_verified.go) e recusa o trabalho se não for.
- **Repetir não duplica.** A [criação](api/internal/db/create.go) pode ser reenviada com o mesmo UUID depois de uma queda de rede. Edição e exclusão deixam um [comprovante](api/internal/receipts/registry.go) que a web consulta quando a resposta se perde.
- **Contrato que não sai do lugar.** Testes comparam o [OpenAPI](contracts/openapi.yaml) com as [rotas](api/internal/httpapi/routes_contract_test.go) e com as [regras de negócio](api/internal/finance/contract_test.go) em Go, e o CI recusa mudança incompatível com a `main`.
- **Testes contra um banco de verdade.** Toda noite, a [integração](.github/workflows/integration.yml) sobe um Supabase no CI e roda pgTAP, provas HTTP em Go e jornadas no navegador com Playwright.
- **Deploy sem chave guardada.** O GitHub se autentica no Google Cloud por identidade federada. [Staging](.github/workflows/deploy-staging.yml) publica depois do CI verde; [produção](.github/workflows/deploy-production.yml) exige aprovação e um commit que já passou por staging.

## Arquitetura

```mermaid
flowchart LR
  web["Web<br/>React + TypeScript"] -->|login| auth["Supabase Auth"]
  web -->|"/v1 + token"| api["API<br/>Go + Chi"]
  api -->|valida a sessão| auth
  api -->|papel restrito + RLS| db[("PostgreSQL")]
```

Em produção, uma única imagem Docker serve a web e a API na mesma origem, no Cloud Run.

| Pasta | O que tem |
| --- | --- |
| `api/` | API Go. `finance/` guarda as regras, sem HTTP nem SQL; `httpapi/`, as rotas; `db/`, as consultas. |
| `web/` | SPA React com Vite e Tailwind. `finance/` tem as telas; `ui/`, as peças compartilhadas. |
| `supabase/` | Migrations e testes do banco. |
| `contracts/` | Contrato HTTP em OpenAPI. |
| `scripts/` | Ambiente local, integração e guardas do repositório. |

Para ler o código, comece por [`routes.go`](api/internal/httpapi/routes.go) na API e por [`FinanceScreen.tsx`](web/src/finance/FinanceScreen.tsx) na web.

## Feito com agentes de IA

O código é escrito com agentes. Eu decido o que entra, aprovo o visual e faço cada merge.

A ideia central é **manter o comportamento determinístico**. Um agente pode interpretar a mesma instrução de um jeito hoje e de outro amanhã; um lint, um teste ou um hook responde sempre igual. Por isso, toda regra que dá para verificar sai do texto e vira checagem automática:

- **Travas durante o trabalho.** [Hooks](.claude/hooks) bloqueiam a edição de migrations, formatam cada arquivo alterado e rodam os testes da área alterada quando o agente tenta encerrar. Se algo falha, o erro volta para ele corrigir.
- **Arquitetura e visual no lint.** [Regras próprias](web/eslint.config.js) recusam cor fora do tema, espaçamento fora da escala, arquivo com mais de 200 linhas e import entre áreas erradas. A mensagem de erro já diz o que usar no lugar.
- **Estrutura conferida.** [Um script](scripts/check-structure.mjs) recusa pasta fora do combinado e link quebrado na documentação.
- **Instruções curtas.** O [AGENTS.md](AGENTS.md) fica só com o que nenhuma checagem cobra, e o mesmo script limita seu tamanho a 2 KB.
- **Mesma régua para todos.** Todo PR passa pelo mesmo [CI](.github/workflows/check.yml), seja de pessoa ou de agente, e a `main` não aceita push direto.
- **Revisão avaliada.** [Casos tirados do histórico do projeto](.claude/code-review/eval) servem para medir se o code review automático encontra bugs que já aconteceram.

Esse processo está em evolução: pretendo ampliar e refinar as checagens com o tempo.

## Como rodar

**Pré-requisitos:** Git, GNU Make, Go 1.26+, Node.js 22.18+, PowerShell 7.2+ e Docker com contêineres Linux. No Windows, use o Make pelo Git Bash. Não é preciso ter conta no Supabase.

**1. Instale e confira**, na raiz:

```sh
make doctor
make setup
make check
```

**2. Suba o banco local**, com o Docker aberto:

```sh
make db-start
make migrate-up
```

No Studio (`http://127.0.0.1:55323`), crie uma conta fictícia já confirmada em **Authentication → Users**.

> Já tem uma base com dados? Siga antes o [roteiro de adoção](docs/contexto/CI.md#adotar-uma-base-que-já-tem-dados).

**3. Inicie a API e a web**, cada uma em um terminal:

```sh
make api
make web
```

Abra `http://127.0.0.1:5173` e entre com a conta criada. Os comandos obtêm a chave pública local sozinhos, sem `.env`. Para configurar à mão, use os exemplos da [API](api/.env.example) e da [web](web/.env.example). Se algo não responder, veja o [diagnóstico](docs/contexto/CI.md#diagnóstico-local).

`make help` lista os demais comandos.

## Limitações

- O cadastro só está aberto no ambiente local. Ainda não há login com Google nem recuperação de senha.
- As categorias são fixas.
- Análises mostra um mês por vez, e o limite de uma categoria só muda do mês atual em diante.
- Um rascunho não sobrevive ao recarregar a página.
- Os comprovantes de edição e exclusão ficam na memória da API por dez minutos; por isso ela roda em uma única instância.

## Mais detalhes

- [Contrato da API](contracts/openapi.yaml)
- [Regras de segurança](docs/contexto/SEGURANCA.md)
- [Deploy e operação](docs/contexto/CI.md)
- [Identidade visual](docs/contexto/DESIGN.md) e [telas ainda não implementadas](docs/contexto/DESIGN.md#propostas-futuras-fora-do-código-atual)
