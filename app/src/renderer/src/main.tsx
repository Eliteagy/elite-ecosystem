import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './cristal.css'
import './mac.css'
import './ia.css'
import { aplicarAparencia } from './aparencia'
import { App } from './App'
import { BarraGravador } from './BarraGravador'

const raiz = createRoot(document.getElementById('root')!)

// A barra do gravador de chamadas é uma janela própria com o mesmo index.html (?barra=gravador).
// Sem StrictMode: os efeitos a dobrar pediriam o ecrã e o microfone duas vezes.
if (new URLSearchParams(location.search).get('barra') === 'gravador') {
  raiz.render(<BarraGravador />)
} else {
  aplicarAparencia()
  raiz.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
