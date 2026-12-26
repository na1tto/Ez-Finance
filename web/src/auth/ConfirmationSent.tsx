import { AuthNotice } from './AuthNotice'

// Tela exibida depois do pedido de cadastro: avisa para confirmar pelo e-mail sem revelar se a conta existe.
export function ConfirmationSent({ notice, email }: { notice: string; email: string }) {
  return (
    <AuthNotice
      icon="mail"
      titleId="confirmation-sent-title"
      title="Verifique seu e-mail"
      back="Voltar para entrar"
      opening
    >
      <p role="status">
        {notice || (
          <>
            Se o cadastro puder ser concluído, enviaremos instruções
            {email ? (
              <>
                {' '}
                para <span className="[overflow-wrap:anywhere]">{email}</span>
              </>
            ) : null}
            . Confirme pelo link recebido e volte para entrar.
          </>
        )}
      </p>
    </AuthNotice>
  )
}
