import { authLink } from '../routes'
import { authTitle } from '../ui/classes'

// Tela exibida depois do pedido de cadastro: avisa para confirmar pelo e-mail sem revelar se a conta existe.
export function ConfirmationSent({ notice, email }: { notice: string; email: string }) {
  return (
    <section aria-labelledby="confirmation-sent-title">
      <h1 id="confirmation-sent-title" className={authTitle}>
        Verifique seu e-mail
      </h1>
      <p className="mt-4 text-center type-ui text-(--text-body)" role="status">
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
      <a className="mt-4 flex min-h-11 items-center justify-center font-bold text-(--text-link)" href={authLink(false)}>
        Voltar para entrar
      </a>
    </section>
  )
}
