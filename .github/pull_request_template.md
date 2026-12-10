## O que muda

<!-- Uma ou duas frases: o problema e a solução. Cite a tarefa ou issue. -->

## Como foi verificado

<!-- Comandos rodados e o que eles provaram. Para UI, as jornadas E2E executadas. -->

## Checklist

- [ ] Testes novos ou atualizados cobrem o comportamento alterado.
- [ ] Nenhuma asserção ou teste foi removido ou afrouxado para o gate passar (se um teste estava errado, explique abaixo).
- [ ] Contrato HTTP inalterado, ou `contracts/openapi.yaml` e os testes de contrato atualizados juntos.
- [ ] `supabase/migrations/*` e `supabase/tests/*` intocados (`SHA256SUMS` confere).
- [ ] Seletores das jornadas E2E preservados (ids, classes, `data-balance*`, textos).
- [ ] `make check` verde localmente.

## Observações para revisão

<!-- Riscos, decisões, o que depende de revisão humana. -->
