# Proposta — Conta, acesso e demonstração

> **Status:** proposta **ainda não implementada**. Nada daqui existe em `web/src/` ou em `web/src/styles/theme.css`.

Referência no Figma: [Conta, acesso e demonstração](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=144-7115) (peça na seção 19 do catálogo).

## Fluxos e peças

- **Recuperar a senha:** usa o cartão (`AuthFrame`) e o fundo (`AuthBackdrop`) atuais. A resposta é a mesma, exista a conta ou não. A nova senha reaproveita os requisitos do cadastro (`PasswordChecklist` + `passwordPolicy.ts`).
- **Entrada:** “Explorar demonstração” ocupa o lugar de “Continuar com Google”. Senha alterada e conta excluída avisam na própria entrada.
- **Faixa de demonstração:** azul (`--surface-info`), logo depois do cabeçalho em todas as telas, e não fecha. Traz “Criar conta” e “Sair da demonstração”, que substitui o “Sair” do cabeçalho. Na demonstração não há senha para alterar nem conta para excluir.
- **Configurações:** ordem das seções: Minha conta → Regras de categoria → Seus dados → Suporte → Excluir conta (separado dos demais).
- **Excluir conta:** usa diálogo destrutivo (`ConfirmDialog`), com foco inicial em “Cancelar”, e confirmação com senha. Durante a exclusão, Escape não fecha.

## Pares para `test:contrast`

Incluir em `web/tests/e2e/visual-contrast.mjs` quando as peças entrarem:

- `text-accent` e `text-body` sobre `surface-info` (mínimo 4,5:1);
- `border-control`, `border-accent` e `focus` sobre `surface-info` (mínimo 3:1).

Os demais pares já são testados.
