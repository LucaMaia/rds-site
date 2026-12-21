// Página do proprietário: aberta pelo link individual, sem conta. O banco só devolve números e datas deste imóvel.
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarDays, Play, Youtube, ChevronLeft, ChevronRight, Clock, Handshake, CalendarCheck, Globe, LinkIcon, MapPin, RefreshCw } from 'lucide-react'
import { SiteLogo, imageFallback, statusNames } from './shared'
import { currency, youtubeReferrerPolicy } from './lib/format'
import { daysSince, dateText, getOwnerTracking, proposalMoney, type OwnerTracking } from './lib/propertyTracking'
import { TrackingChart, TrackingKpis, TrackingPortals, TrackingTimeline } from './components/TrackingShared'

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
  const [photo, setPhoto] = useState(0)
  const touch = useRef<number | null>(null)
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

  const property = data.imovel
  const photos = property.fotos.length ? property.fotos : [imageFallback]
  const current = Math.min(photo, photos.length - 1)
  const move = (step: number) => setPhoto((current + step + photos.length) % photos.length)
  const days = daysSince(property.anunciado_desde)
  const price = property.sale_price ?? property.rent_price
  // Vídeos do imóvel no YouTube (links do cadastro e vídeos enviados pelo painel), tocados pelo modo sem cookies.
  const videos = data.numeros.youtube.filter((video) => /^[A-Za-z0-9_-]{11}$/.test(video.video_id))

  return <main className="pt-root ot-page">
    {header}
    <section className="ot-hero">
      <div className="ot-gallery" onTouchStart={(event) => { touch.current = event.touches[0].clientX }} onTouchEnd={(event) => { if (touch.current == null) return; const delta = event.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(delta) > 40) move(delta < 0 ? 1 : -1) }}>
        <img src={photos[current]} alt={`Foto ${current + 1} de ${photos.length}`} onError={(event) => { event.currentTarget.src = imageFallback }} />
        {photos.length > 1 && <><button type="button" className="ot-arrow is-prev" onClick={() => move(-1)} aria-label="Foto anterior"><ChevronLeft size={20} /></button><button type="button" className="ot-arrow is-next" onClick={() => move(1)} aria-label="Próxima foto"><ChevronRight size={20} /></button><span className="ot-count">{current + 1} / {photos.length}</span></>}
        {videos.length > 0 && <button type="button" className="ot-video-button" onClick={() => document.getElementById('video-do-imovel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Play size={13} fill="currentColor" /> Ver vídeo</button>}
      </div>
      {photos.length > 1 && <div className="ot-thumbs">{photos.slice(0, 12).map((url, index) => <button key={url + index} type="button" className={index === current ? 'is-active' : ''} onClick={() => setPhoto(index)} aria-label={`Ver foto ${index + 1}`}><img src={url} alt="" loading="lazy" /></button>)}</div>}
      <div className="ot-identity">
        <span className="eyebrow gold">CÓDIGO {property.code}</span>
        <h1>{property.title}</h1>
        <p className="ot-place"><MapPin size={15} />{property.neighborhood}, {property.city} · {property.type}</p>
        <div className="ot-badges"><span className={`pt-status pt-status-${property.status.toLowerCase()}`}>{statusNames[property.status]}</span>{price != null && <span className="ot-price">{currency(price)}{property.sale_price == null ? '/mês' : ''}</span>}</div>
        <div className="ot-dates">
          <div><CalendarDays size={18} /><span>Anunciado desde</span><strong>{property.anunciado_desde ? dateText(property.anunciado_desde) : 'Ainda não publicado'}</strong></div>
          <div><Clock size={18} /><span>Tempo de anúncio</span><strong>{days == null ? '—' : `${days} ${days === 1 ? 'dia' : 'dias'}`}</strong></div>
        </div>
      </div>
    </section>

    <section className="ot-section"><h2>Desempenho do anúncio</h2><TrackingKpis numbers={data.numeros} owner />
      <div className="ot-card"><h3>Visualizações e interações por dia</h3><TrackingChart numbers={data.numeros} /></div></section>

    <section className="ot-section ot-two">
      <div className="ot-card"><h3><Handshake size={18} /> Propostas recebidas <em>{data.propostas.length}</em></h3>
        <TrackingTimeline empty="Nenhuma proposta recebida até agora." items={data.propostas.map((item, index) => ({ key: `p${index}`, date: item.data, label: 'Proposta recebida', extra: item.valor != null ? proposalMoney(item.valor) : null }))} /></div>
      <div className="ot-card"><h3><CalendarCheck size={18} /> Visitas realizadas <em>{data.visitas.length}</em></h3>
        <TrackingTimeline empty="Nenhuma visita realizada até agora." items={data.visitas.map((item, index) => ({ key: `v${index}`, date: item.data, label: 'Visita realizada' }))} /></div>
    </section>

    <section className="ot-section"><div className="ot-card"><h3><Globe size={18} /> Portais de publicação</h3><TrackingPortals property={property} /></div></section>

    {videos.length > 0 && <section className="ot-section" id="video-do-imovel"><div className="ot-card"><h3><Youtube size={18} /> {videos.length > 1 ? 'Vídeos do imóvel' : 'Vídeo do imóvel'}</h3>
      <div className="ot-videos">{videos.map((video) => <iframe key={video.video_id} src={`https://www.youtube-nocookie.com/embed/${video.video_id}`} title={video.titulo || `Vídeo de ${property.title}`} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerPolicy={youtubeReferrerPolicy} allowFullScreen />)}</div></div></section>}

    <footer className="ot-footer"><SiteLogo /><p>Informações atualizadas em {new Date(data.gerado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}. Visualizações contadas pelo site da RDS Imóveis; números do YouTube conforme a última atualização. Dúvidas? Fale com a equipe RDS Imóveis.</p></footer>
  </main>
}
