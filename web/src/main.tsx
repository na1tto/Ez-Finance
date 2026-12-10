import { createRoot } from 'react-dom/client'
import './styles/index.css'
import { DiagnosticsPage } from './diagnostics/DiagnosticsPage'
import { isDiagnosticsPath } from './routes'

const root = createRoot(document.getElementById('root')!)
if (isDiagnosticsPath()) {
  root.render(<DiagnosticsPage />)
} else {
  void import('./App')
    .then(({ App }) => root.render(<App />))
    .catch(() => {
      root.render(
        <main role="alert">Não foi possível abrir o Ez Finance. Recarregue a página para tentar novamente.</main>,
      )
    })
}
