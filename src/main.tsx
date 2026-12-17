import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { setupPwa } from './lib/pwa'
import './styles.css'
// Visual premium da área pública (para voltar: remova esta linha e o uso de ./components/Premium no App).
import './premium.css'
// Visual premium do painel administrativo — apague esta linha para voltar ao visual anterior.
import './admin-premium.css'
// Ajustes de leitura e toque no celular — apague esta linha para voltar ao anterior.
import './mobile.css'
// Tamanho único de todos os campos — precisa vir depois dos anteriores.
import './fields.css'
// Celular compacto (navegação inferior, listas e cartões menores) — apague esta linha para voltar ao anterior.
import './mobile-compact.css'

// Aplicativo instalável (PWA): service worker, instalação e aviso de nova versão.
setupPwa()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
