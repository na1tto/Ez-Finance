# Proposta — Planejamento: aba Previstos e conciliação

> **Status:** proposta **ainda não implementada**. Nada daqui existe em `web/src/` ou em `web/src/styles/theme.css`.

Referência no Figma: [Planejamento · Previstos e conciliação](https://www.figma.com/design/ZECYkXctl5BbQy3Ae5W4Je/Ez-Finance-Design-System?node-id=142-4900) (peças na seção 18 do catálogo).

## Perguntas da tela

- Como o mês deve terminar?
- O que ainda vai entrar e sair?

## Ordem de leitura

1. Saldo previsto em `type-display`.
2. A conta em texto (“R$ 1.826,70 hoje + R$ 300,00 a receber − R$ 249,80 a pagar”).
3. Previstas do mês, atrasadas primeiro e depois por data.
4. “Confirmadas e puladas”, recolhido por padrão.
5. Todas as recorrências.

## O estado previsto

É dinheiro que ainda não entrou nem saiu, e não pode parecer confirmado:

- a palavra “Previsto” ou “Prevista” aparece na linha, no título do grupo ou na faixa;
- contorno e divisória tracejados em `--border-control`, sobre `--surface-raised`, e valor em peso regular (`font-normal`); o confirmado usa linha cheia e peso forte;
- fica fora do saldo confirmado e do cartão verde;
- só vira lançamento por ação da pessoa. Atrasadas contam no saldo previsto até serem confirmadas ou puladas.

## Peças

| Peça | Base no código | Uso |
|---|---|---|
| Linha de previsto | `EntryRow` e `ledgerColumns` | Colunas do extrato mais a situação. O botão da linha abre a edição, com “Pular este mês” e “Encerrar recorrência”. “Confirmar” é um botão à parte, só em “Vence hoje” e “Atrasada”, e fica na segunda linha no celular. |
| Linha de recorrência | Linha de previsto | O modelo: dia, valor, próxima data e “Ativa” ou “Encerrada”. |
| Faixa de saldo previsto | Faixa de contexto (`#confirmed-scope`) | Na Carteira, entre os totais e o extrato, na tela e no DOM. Some no mês encerrado, com filtro de categoria, sem recorrências ou se a leitura falhar, sem virar erro. |
| Par de conciliação | `ImportPreviewRow` | A transação do extrato e a prevista que parece corresponder, com o motivo em texto. “É o mesmo” já vem marcado só com valor igual e uma candidata. Se já foi confirmada à mão, a linha vem desmarcada. |
| Escolha de alcance | `segmentOption` | “Só esta” (padrão) ou “Esta e as próximas”, com o efeito escrito abaixo. O que já foi confirmado nunca muda. |
| Opção | Caixa da prévia (`ImportPreviewRow`) | Caixa ou rádio com rótulo e alvo de 44 px. |

## Regras de estado e recuperação

- Saldo previsto negativo leva o sinal e a palavra “Negativo”, sem vermelho.
- No mês futuro não há saldo previsto, só as previstas.
- Se o resultado de uma confirmação for incerto, a repetição fica bloqueada e a única ação é “Verificar operação”.
