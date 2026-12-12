import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './styles.css'
// Visual premium da área pública (para voltar: remova esta linha e o uso de ./components/Premium no App).
import './premium.css'
// Visual premium do painel administrativo — apague esta linha para voltar ao visual anterior.
import './admin-premium.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
