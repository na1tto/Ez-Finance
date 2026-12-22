## O que muda

<!-- Uma ou duas frases: o problema e a solução. Cite a tarefa ou issue. -->

## Riscos e o que revisar

<!-- Curto, para ler no celular: o que pode quebrar, decisões, o que depende de revisão humana. "Nenhum" se for o caso. -->

## Como entender o código

<!-- Em linguagem simples: por que essa abordagem e por qual arquivo começar. -->

## Antes e depois

<!-- Só em mudança visual: prints das telas alteradas. Apague a seção se não houver. -->

## Como foi verificado

<!-- Comandos rodados e o que eles provaram. Para UI, as jornadas E2E executadas. -->

## Checklist

- [ ] Testes novos ou atualizados cobrem o comportamento alterado.
- [ ] Nenhuma asserção ou teste foi removido ou afrouxado para o gate passar (se um teste estava errado, explique em "Riscos e o que revisar").
- [ ] Contrato HTTP inalterado, ou `contracts/openapi.yaml` e os testes de contrato atualizados juntos.
- [ ] `supabase/migrations/*` e `supabase/tests/*`: existentes intocados; novos autorizados pelo dono e no `SHA256SUMS`.
- [ ] Seletores das jornadas E2E preservados (ids, classes, `data-balance*`, textos).
- [ ] `make check` verde localmente (só documentação: `scripts/check-repo.ps1`).

## Segurança

<!-- Regras e exemplos em docs/contexto/SEGURANCA.md. Marque também o que não se aplica. -->

- [ ] Rota, tabela ou consulta nova: sessão, dono vindo da sessão e isolamento entre dois usuários testados.
- [ ] Campo, lista ou recurso compartilhado novo: com limite, barrado na gravação.
- [ ] Nenhum segredo, token ou dado pessoal em log, erro, URL, bundle ou comando.
- [ ] Origem, dependência, permissão ou exceção nova está em "Riscos e o que revisar".
