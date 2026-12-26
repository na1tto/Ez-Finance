# Proposta — Categorização por regras

> **Status:** proposta **ainda não implementada**. Nada daqui existe em `web/src/` ou em `web/src/styles/theme.css`.

Referência no Figma: [Categorização por regras](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=139-4418) (peças na seção 17 do catálogo).

## Pergunta da prévia

- O que ainda preciso corrigir antes de importar?

Linhas para revisar vêm primeiro; em cada grupo, ordenadas por data.

## Peças

| Peça | Base no código | Uso |
|---|---|---|
| Linha da prévia | `ImportPreviewRow` | Acrescenta a origem da categoria em `type-micro`: “Por regra: MERCADO SOL”, “Escolhida por você” ou “Escolha uma categoria”. Importar sem revisar continua permitido. |
| Faixa de oferta de regra | Aviso azul (`--surface-info` / `--text-link`) | Aparece abaixo da linha corrigida, sem tirar o foco dela, uma por vez. O texto da regra pode ser editado antes de criar. “Só desta vez” não pergunta de novo para o mesmo texto naquela importação. |
| Linha de regra | `EntryRow` | Em Configurações: texto procurado, categoria, tipo, “Editar” e “Excluir”. Uma linha no desktop, duas no celular. |

## Regras de aplicação

- Se duas regras servirem para a mesma descrição, vale a de texto mais longo.
- Uma regra só afeta as próximas importações.
