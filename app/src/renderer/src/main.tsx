import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './cristal.css'
import './mac.css'
import './ia.css'
import { aplicarAparencia } from './aparencia'
import { App } from './App'

aplicarAparencia()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
