// Texto da confirmação de descarte quando há prévia de extrato: o que já foi
// importado está gravado e não é desfeito ao fechar.
export function discardNotice(created: number, dirty: boolean) {
  const preview =
    created === 0
      ? 'A prévia do extrato será descartada. Nenhum lançamento foi importado.'
      : `O que não foi importado da prévia será descartado. ${
          created === 1
            ? 'O lançamento já importado continua salvo.'
            : `Os ${created} lançamentos já importados continuam salvos.`
        }`
  return dirty ? `${preview} Os dados não salvos do formulário também serão descartados.` : preview
}
