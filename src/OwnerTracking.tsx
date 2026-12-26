// Página do proprietário: aberta pelo link individual, sem conta. O banco só devolve números e datas deste imóvel.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LinkIcon, RefreshCw } from 'lucide-react'
import { SiteLogo } from './shared'
import { getOwnerTracking, type OwnerTracking } from './lib/propertyTracking'
import { OwnerTrackingView } from './components/OwnerTrackingView'

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'; meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    const title = document.title
    document.title = 'Acompanhamento do imóvel | RDS Imóveis'
    return () => { meta.remove(); document.title = title }
  }, [])
}

export default function OwnerTrackingPage() {
  const { token = '' } = useParams()
  const [data, setData] = useState<OwnerTracking | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'invalid' | 'error'>('loading')
  useNoIndex()

  function load() {
    setState('loading')
    getOwnerTracking(token).then((result) => { setData(result); setState(result ? 'ready' : 'invalid') }).catch(() => setState('error'))
  }
  useEffect(load, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const header = <header className="ot-header"><Link to="/" className="ot-brand" aria-label="RDS Imóveis, início"><SiteLogo /></Link><span>Acompanhamento do imóvel</span></header>
  if (state === 'loading') return <main className="pt-root ot-page">{header}<div className="ot-message"><span className="spinner" />Carregando o acompanhamento...</div></main>
  if (state !== 'ready' || !data) return <main className="pt-root ot-page">{header}<div className="ot-message ot-card"><LinkIcon size={26} />
    <h1>{state === 'invalid' ? 'Acompanhamento encerrado' : 'Não foi possível carregar'}</h1>
    <p>{state === 'invalid' ? 'Este imóvel não está mais cadastrado na RDS Imóveis ou o endereço está incompleto. Em caso de dúvida, fale com a equipe.' : 'Verifique sua conexão e tente de novo.'}</p>
    {state === 'error' && <button type="button" className="button button-dark" onClick={load}><RefreshCw size={15} /> Tentar de novo</button>}</div></main>

  return <main className="pt-root ot-page">
    {header}
    <OwnerTrackingView data={data} />
  </main>
}
