# Evals do code review

Este diretório guarda o conjunto de avaliação do code review do Ez-Finance. Cada caso
aponta para um intervalo de commits real (ou uma reversão sintética de um commit corrigido)
e diz quais achados o revisor deve produzir. Serve para medir se a revisão automática
encontra regressões que já causaram problemas, sem falsos positivos em código saudável.

## Arquivos

- `config.yaml`: versão do formato, número de repetições por caso (`reps`) e o nível de
  revisão passado ao revisor (`review.level`, `review.max_findings`).
- `cases.yaml`: os casos, um por item de `cases:`.
- `.gitignore`: ignora `results/` e os pacotes `*-evals.zip` gerados pelas execuções.

## Formato de `cases.yaml`

```yaml
cases:
  - name: <slug-unico>
    base: <sha completo do commit de partida>
    head: <sha completo do commit a revisar>
    expected_findings:            # vazio em caso de controle saudável
      - file: <caminho no repositório>
        line: <linha no head>
        severity: important       # important, pre_existing ou nit
        summary: "<o defeito, em uma frase>"
        failure_scenario: "<entrada ou estado -> resultado errado>"
    source: <de onde veio o caso: commit de correção, PR, ou controle>
```

Regras:

- `base` e `head` são SHAs completos e precisam existir no repositório clonado.
- `expected_findings: []` marca um controle: o revisor não deve reportar nada relevante.
- `summary` descreve o defeito; `failure_scenario` descreve o efeito observável.
- `source` deve dizer se o caso é histórico (`fixed in <sha>`) ou sintético
  (`synthetic reversal of <sha>`), para que a origem fique auditável.

## Casos atuais

| Caso | Tipo | Regressão coberta |
| --- | --- | --- |
| `pr-7` | histórico | Senha digitada permanece no campo após falha de login (AccessScreen). |
| `pr-39` | controle | PR saudável; não deve gerar achados. |
| `rls-readiness-role` | reversão | `/v1/ready` sondando o pool sem a identidade RLS usada nas gravações. |
| `contrast-literal-colour-guard` | reversão | Remoção da guarda que recusa cores literais fora de `theme.css`. |
| `schema-validation-api-responses` | reversão | Respostas da API tipadas sem validação valibot. |
| `idempotency-mutation-tests` | reversão | Remoção dos testes da escrita idempotente (`X-Operation-Id`). |

## Como executar

As execuções são feitas pela skill `eval-builder` sobre o histórico deste repositório. Ela lê
`config.yaml`, roda a revisão em cada `base..head` `reps` vezes e compara os achados com
`expected_findings`. Não há runner neste diretório; o resultado vai para `results/`, que não é
versionado.

## Como expandir

1. Escolha um commit de correção (`git log --grep='^fix'`) ou um commit de regressão real.
2. Confirme os SHAs completos com `git rev-parse <sha>` e leia o diff antes de escrever o caso.
3. Para uma reversão sintética, use `base` = commit corrigido e `head` = o pai dele; o
   `source` deve citar o commit revertido.
4. Escreva `file` e `line` a partir do arquivo no `head` e confira a linha com `git show`.
5. Rode o eval e ajuste `summary` se o defeito descrito não for o que o diff realmente mostra.

Não remova casos existentes para fazer o conjunto passar; se um caso estiver errado, corrija-o
e explique o motivo no PR.
