import { authLink } from '../routes'
import { authTitle } from '../ui/classes'

// Tela exibida depois do pedido de cadastro: avisa para confirmar pelo e-mail sem revelar se a conta existe.
export function ConfirmationSent({ notice, email }: { notice: string; email: string }) {
  return (
    <section aria-labelledby="confirmation-sent-title">
      <h1 id="confirmation-sent-title" className={authTitle}>
        Verifique seu e-mail
      </h1>
      <p className="mt-5 text-sm text-(--body-ink)" role="status">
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
      <a className="mt-5 inline-flex min-h-11 items-center font-bold text-(--link)" href={authLink(false)}>
        Voltar para entrar
      </a>
    </section>
  )
}
