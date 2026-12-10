import { createRoot } from 'react-dom/client'
import './styles/index.css'
import { DiagnosticsPage } from './diagnostics/DiagnosticsPage'
import { isDiagnosticsPath } from './routes'

const container = document.getElementById('root')
if (!container) throw new Error('Elemento #root ausente em index.html.')
const root = createRoot(container)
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
