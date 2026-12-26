# AGENTS.md — Ez-Finance

Finanças pessoais: API Go em `api/`, SPA React em `web/`, Supabase com RLS em `supabase/`, contrato HTTP em `contracts/openapi.yaml`.
`make help` lista os comandos; `make check` é o gate do CI.
Estrutura, nomes, estilo, contraste, contrato e migrations são cobrados por lint, teste e hook: leia a mensagem de erro.

## O que nenhuma checagem cobra

- Faça só o que foi pedido; outros problemas vão numa lista no final.
- Não mude o contrato HTTP sem a tarefa pedir.
- Antes de criar ou mudar interface, leia [DESIGN.md](docs/contexto/DESIGN.md) e reaproveite as peças que já existem.
- Toda mudança em rota, banco, web, segredo, dependência ou CI segue [SEGURANCA.md](docs/contexto/SEGURANCA.md): leia a seção da área. Exceção só com aprovação do dono, registrada lá.
- Não afrouxe teste, lint ou guarda para passar. Teste errado se corrige, com o motivo no PR.
- Siga até abrir o PR, sem pedir confirmação a cada passo. O merge é do usuário.
- Commits em português, no infinitivo, um por tarefa.
- Responda curto, começando pelo resultado; explique o código em linguagem simples e diga por qual arquivo começar.
